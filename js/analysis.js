'use strict';
/* KineLab — kinematik analiz: veri serileri, grafik, tablo, dışa aktarma */

function kinSources(pl) {
  const out = [];
  for (const d of pl.drawings) {
    if (!pl.hasTrack(d)) continue;
    const nm = d.name || TYPE_NAMES[d.type];
    if (d.type === 'angle') out.push({ id: d.id + ':a', label: `${nm} (açı)`, kind: 'angle', d, idx: [0, 1, 2] });
    else if (d.type === 'hangle' || d.type === 'vangle') out.push({ id: d.id + ':a', label: `${nm} (açı)`, kind: d.type === 'hangle' ? 'hangle' : 'vangle', d, idx: [0, 1] });
    else if (d.type === 'skeleton') {
      const S = skModel(d);
      for (const [an, a, o, b] of S.angles) out.push({ id: `${d.id}:sa:${an}`, label: `${nm} · ${an} açısı`, kind: 'angle', d, idx: [o, a, b] });
      for (const [an, a, b] of S.refs) out.push({ id: `${d.id}:sr:${an}`, label: `${nm} · ${an}`, kind: 'incl', d, idx: [a, b] });
      S.joints.forEach(([jn], i) => out.push({ id: `${d.id}:p${i}`, label: `${nm} · ${jn}`, kind: 'point', d, i }));
      continue;
    }
    if (d.type === 'line') out.push({ id: d.id + ':len', label: `${nm} (uzunluk)`, kind: 'length', d, idx: [0, 1] });
    if (['angle', 'hangle', 'vangle'].includes(d.type)) {
      d.pts.forEach((_, i) => out.push({ id: `${d.id}:p${i}`, label: `${nm} · nokta ${i + 1}${i === 0 ? ' (tepe)' : ''}`, kind: 'point', d, i }));
      continue;
    }
    if (d.pts.length === 1) out.push({ id: d.id + ':p0', label: nm, kind: 'point', d, i: 0 });
    else d.pts.forEach((_, i) => out.push({ id: `${d.id}:p${i}`, label: `${nm} · nokta ${i + 1}`, kind: 'point', d, i }));
  }
  return out;
}

function kinSeries(pl, src, filt) {
  const r = pl.trackRange(src.d);
  if (!r) return null;
  const frames = [], t = [];
  for (let f = r[0]; f <= r[1]; f++) { frames.push(f); t.push(pl.realTime(f)); }
  const fs = pl.captureFps;
  const F = arr => (filt && filt.on ? butterworth(arr, fs, filt.fc) : arr);
  const u = pl.unit();
  const cols = [{ key: 'f', name: 'Kare', unit: '' }, { key: 't', name: 'Zaman', unit: 's' }];
  const data = { f: frames, t };
  if (src.kind === 'point') {
    const P = frames.map(f => pl.world(pl.getPt(src.d, src.i, f), f));
    const x = F(P.map(p => p[0])), y = F(P.map(p => p[1]));
    const vx = derivative(x, t), vy = derivative(y, t);
    const v = vx.map((a, i) => Math.hypot(a, vy[i]));
    const ax = derivative(vx, t), ay = derivative(vy, t);
    const a = ax.map((q, i) => Math.hypot(q, ay[i]));
    const s = [0];
    for (let i = 1; i < x.length; i++) s.push(s[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    Object.assign(data, { x, y, s, v, vx, vy, a, ax, ay });
    cols.push(
      { key: 'x', name: 'X', unit: u }, { key: 'y', name: 'Y', unit: u }, { key: 's', name: 'Toplam yol', unit: u },
      { key: 'v', name: 'Hız', unit: `${u}/s` }, { key: 'vx', name: 'Yatay hız', unit: `${u}/s` }, { key: 'vy', name: 'Dikey hız', unit: `${u}/s` },
      { key: 'a', name: 'İvme', unit: `${u}/s²` }, { key: 'ax', name: 'Yatay ivme', unit: `${u}/s²` }, { key: 'ay', name: 'Dikey ivme', unit: `${u}/s²` },
    );
  } else if (src.kind === 'length') {
    const L = F(frames.map(f => pl.distance(pl.getPt(src.d, 0, f), pl.getPt(src.d, 1, f), f)));
    const dL = derivative(L, t);
    Object.assign(data, { L, dL });
    cols.push({ key: 'L', name: 'Uzunluk', unit: u }, { key: 'dL', name: 'Uzunluk değişim hızı', unit: `${u}/s` });
  } else {
    const mode = src.d.type === 'skeleton' ? 'acute' : (src.d.angleMode || 'acute');
    let ang = frames.map(f => {
      const W = src.idx.map(i => pl.world(pl.getPt(src.d, i, f), f));
      if (src.kind === 'angle') return angleBetween(W[0], W[1], W[2], mode);
      if (src.kind === 'incl') return swimIncl(W[0], W[1]);
      return refAngle(W[0], W[1], src.kind === 'hangle' ? 'h' : 'v', mode);
    });
    // açı sarmalarını aç (türev için)
    for (let i = 1; i < ang.length; i++) { while (ang[i] - ang[i - 1] > 180) ang[i] -= 360; while (ang[i] - ang[i - 1] < -180) ang[i] += 360; }
    ang = F(ang);
    const w = derivative(ang, t), al = derivative(w, t);
    Object.assign(data, { ang, w, al });
    cols.push({ key: 'ang', name: 'Açı', unit: '°' }, { key: 'w', name: 'Açısal hız', unit: '°/s' }, { key: 'al', name: 'Açısal ivme', unit: '°/s²' });
  }
  return { cols, data, frames, t };
}

/* ---------- Basit çizgi grafiği ---------- */
function niceTicks(min, max, n = 6) {
  if (!(isFinite(min) && isFinite(max))) return [];
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) out.push(Math.round(v / step) * step);
  return out;
}
function drawChart(canvas, opt) {
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  canvas.width = r.width * dpr; canvas.height = r.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = r.width, H = r.height;
  const css = getComputedStyle(document.documentElement);
  const fg = css.getPropertyValue('--fg').trim() || '#eee', mut = css.getPropertyValue('--muted').trim() || '#888', bg = css.getPropertyValue('--panel').trim() || '#1c1c1e';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const L = 62, R = 16, T = 16, B = 36;
  const X = opt.x.filter(isFinite), Ys = opt.series.flatMap(s => s.y.filter(isFinite));
  if (!X.length || !Ys.length) { ctx.fillStyle = mut; ctx.font = '13px system-ui'; ctx.fillText('Veri yok', W / 2 - 25, H / 2); return null; }
  let x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Ys), y1 = Math.max(...Ys);
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const py = (y1 - y0) * 0.08; y0 -= py; y1 += py;
  if (opt.equal) {
    const sx = (W - L - R) / (x1 - x0), sy = (H - T - B) / (y1 - y0), s = Math.min(sx, sy);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    x0 = cx - (W - L - R) / s / 2; x1 = cx + (W - L - R) / s / 2; y0 = cy - (H - T - B) / s / 2; y1 = cy + (H - T - B) / s / 2;
  }
  const mx = v => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const my = v => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  ctx.font = '11px -apple-system, system-ui'; ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(128,128,128,.18)'; ctx.fillStyle = mut;
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of niceTicks(y0, y1, 6)) { const y = my(v); ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke(); ctx.fillText(fmtNum(v, Math.abs(v) < 10 ? 2 : 1), L - 6, y); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const v of niceTicks(x0, x1, 8)) { const x = mx(v); ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, H - B); ctx.stroke(); ctx.fillText(fmtNum(v, Math.abs(v) < 10 ? 2 : 1), x, H - B + 5); }
  if (y0 < 0 && y1 > 0) { ctx.strokeStyle = 'rgba(128,128,128,.5)'; ctx.beginPath(); ctx.moveTo(L, my(0)); ctx.lineTo(W - R, my(0)); ctx.stroke(); }
  ctx.fillStyle = fg; ctx.textAlign = 'center';
  ctx.fillText(opt.xLabel || '', L + (W - L - R) / 2, H - 15);
  ctx.save(); ctx.translate(13, T + (H - T - B) / 2); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'middle'; ctx.fillText(opt.yLabel || '', 0, 0); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(L, T, W - L - R, H - T - B); ctx.clip();
  for (const v of opt.vlines || []) {
    ctx.strokeStyle = v.color; ctx.globalAlpha = v.alpha ?? 0.7; ctx.lineWidth = v.w || 1;
    ctx.beginPath(); ctx.moveTo(mx(v.x), T); ctx.lineTo(mx(v.x), H - B); ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const s of opt.series) {
    ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.beginPath();
    let pen = false;
    s.y.forEach((v, i) => {
      const xv = opt.x[i];
      if (!isFinite(v) || !isFinite(xv)) { pen = false; return; }
      const X2 = mx(xv), Y2 = my(v);
      if (pen) ctx.lineTo(X2, Y2); else { ctx.moveTo(X2, Y2); pen = true; }
    });
    ctx.stroke();
  }
  if (opt.markIndex != null && opt.markIndex >= 0) {
    const i = opt.markIndex;
    if (opt.equal) {
      const s = opt.series[0];
      if (isFinite(s.y[i])) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx(opt.x[i]), my(s.y[i]), 4.5, 0, 7); ctx.fill(); }
    } else {
      ctx.strokeStyle = 'rgba(255,214,10,.9)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(mx(opt.x[i]), T); ctx.lineTo(mx(opt.x[i]), H - B); ctx.stroke(); ctx.setLineDash([]);
      for (const s of opt.series) if (isFinite(s.y[i])) { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(mx(opt.x[i]), my(s.y[i]), 4, 0, 7); ctx.fill(); }
    }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(128,128,128,.5)'; ctx.strokeRect(L, T, W - L - R, H - T - B);
  return { mx, my, L, R, T, B, W, H, x0, x1, inv: px => x0 + ((px - L) / (W - L - R)) * (x1 - x0) };
}

const SERIES_COLORS = ['#ff9f0a', '#0a84ff', '#30d158', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a'];

/* ---------- Kinematik penceresi ---------- */
function openAnalysis(app, pl, preselect) {
  const srcs = kinSources(pl);
  if (!srcs.length) {
    app.alert('Kinematik analiz', `<p>Henüz takip edilmiş veri yok.</p><ol><li>Soldaki <b>Yörünge takibi</b> aracını seç ve izlemek istediğin noktaya (top, eklem, işaret) tıkla.</li><li><b>▶</b> veya <b>→</b> tuşu ile ilerleyerek noktayı takip ettir.</li><li>Açı, insan modeli ve diğer çizimlerde ise Özellikler panelinden <b>“Noktaları takip et”</b> seçeneğini aç.</li></ol><p>Mesafe ve hız değerlerinin gerçek birimde olması için önce <b>Ölçüm</b> sekmesinden kalibrasyon yap.</p>`);
    return;
  }
  const body = el('div', 'kin');
  body.innerHTML = `
    <div class="kin-side">
      <label>Veri kaynağı<select class="k-src">${srcs.map(s => `<option value="${s.id}">${escapeHtml(s.label)}</option>`).join('')}</select></label>
      <label>Grafik<select class="k-q"></select></label>
      <label>Karşılaştır (aynı büyüklük)<select class="k-cmp" multiple size="4">${srcs.map(s => `<option value="${s.id}">${escapeHtml(s.label)}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" class="k-filt" ${app.settings.filterOn ? 'checked' : ''}> Butterworth filtresi</label>
      <label class="row">Kesim frekansı <input type="number" class="k-fc" min="0.5" step="0.5" value="${app.settings.filterFc || 6}" style="width:70px"> Hz</label>
      <div class="kin-stats"></div>
      <div class="kin-btns">
        <button class="btn" data-k="png">Grafiği PNG kaydet</button>
        <button class="btn" data-k="xlsx">Excel'e aktar (.xlsx)</button>
        <button class="btn" data-k="csv">CSV olarak aktar</button>
        <button class="btn" data-k="all">Tüm kaynakları Excel'e aktar</button>
      </div>
      <p class="muted small">Grafiğe tıklayarak videoda o kareye gidebilirsin. Birim: <b>${escapeHtml(pl.unit())}</b>${pl.calib.mode === 'none' ? ' (kalibrasyon yok)' : ''}. Zaman: çekim hızı ${fmtNum(pl.captureFps, 2)} fps.</p>
    </div>
    <div class="kin-main">
      <canvas class="kin-chart"></canvas>
      <div class="kin-hover muted small">&nbsp;</div>
      <div class="kin-table"></div>
    </div>`;
  const m = app.modal('Kinematik analiz', body, [{ label: 'Kapat', value: null }], { wide: true });
  const $s = c => $(c, body);
  const srcSel = $s('.k-src'), qSel = $s('.k-q'), cmpSel = $s('.k-cmp'), fl = $s('.k-filt'), fc = $s('.k-fc');
  if (preselect) { const s = srcs.find(s => s.d === preselect); if (s) srcSel.value = s.id; }
  let cur = null, geo = null;
  const series = () => kinSeries(pl, srcs.find(s => s.id === srcSel.value), { on: fl.checked, fc: +fc.value || 6 });
  const fillQ = () => {
    cur = series();
    const prev = qSel.value;
    const opts = cur.cols.slice(2).map(c => `<option value="${c.key}">${c.name}${c.unit ? ` (${c.unit})` : ''}</option>`);
    if (cur.data.x) opts.unshift('<option value="xy">Yörünge (X–Y)</option>');
    qSel.innerHTML = opts.join('');
    if ([...qSel.options].some(o => o.value === prev)) qSel.value = prev;
    else qSel.value = cur.data.v ? 'v' : cur.data.ang ? 'ang' : qSel.options[0].value;
    draw();
    table();
  };
  const draw = () => {
    const cv = $s('.kin-chart');
    const q = qSel.value;
    const mi = cur.frames.indexOf(pl.frame);
    if (q === 'xy') {
      geo = drawChart(cv, { x: cur.data.x, series: [{ y: cur.data.y, color: SERIES_COLORS[0] }], xLabel: `X (${pl.unit()})`, yLabel: `Y (${pl.unit()})`, equal: true, markIndex: mi });
    } else {
      const col = cur.cols.find(c => c.key === q);
      const ser = [{ y: cur.data[q], color: SERIES_COLORS[0] }];
      [...cmpSel.selectedOptions].forEach((o, k) => {
        if (o.value === srcSel.value) return;
        const s2 = kinSeries(pl, srcs.find(s => s.id === o.value), { on: fl.checked, fc: +fc.value || 6 });
        if (!s2 || !s2.data[q]) return;
        // ortak zaman eksenine hizala
        const y = cur.frames.map(f => { const i = s2.frames.indexOf(f); return i >= 0 ? s2.data[q][i] : NaN; });
        ser.push({ y, color: SERIES_COLORS[(k + 1) % SERIES_COLORS.length] });
      });
      geo = drawChart(cv, { x: cur.t, series: ser, xLabel: 'Zaman (s)', yLabel: `${col.name}${col.unit ? ` (${col.unit})` : ''}`, markIndex: mi });
    }
    stats();
  };
  const stats = () => {
    const q = qSel.value === 'xy' ? 'v' : qSel.value;
    const arr = cur.data[q];
    const col = cur.cols.find(c => c.key === q);
    if (!arr || !col) { $s('.kin-stats').innerHTML = ''; return; }
    let mi = -1, ma = -1;
    arr.forEach((v, i) => { if (!isFinite(v)) return; if (mi < 0 || v < arr[mi]) mi = i; if (ma < 0 || v > arr[ma]) ma = i; });
    const fin = arr.filter(isFinite);
    const avg = fin.reduce((a, b) => a + b, 0) / (fin.length || 1);
    const dc = pl.decimals() || 2;
    $s('.kin-stats').innerHTML = `<div class="stat"><span>Min</span><b>${fmtNum(arr[mi], dc)}</b><a data-f="${cur.frames[mi]}">#${cur.frames[mi]}</a></div>
      <div class="stat"><span>Maks</span><b>${fmtNum(arr[ma], dc)}</b><a data-f="${cur.frames[ma]}">#${cur.frames[ma]}</a></div>
      <div class="stat"><span>Ortalama</span><b>${fmtNum(avg, dc)}</b><span>${escapeHtml(col.unit)}</span></div>
      <div class="stat"><span>Süre</span><b>${fmtNum(cur.t[cur.t.length - 1] - cur.t[0], 3)}</b><span>s</span></div>`;
  };
  const table = () => {
    const dc = Math.max(2, pl.decimals());
    const head = cur.cols.map(c => `<th>${c.name}${c.unit ? `<br><span class="muted">${c.unit}</span>` : ''}</th>`).join('');
    const rows = cur.frames.map((f, i) => `<tr data-f="${f}"${f === pl.frame ? ' class="cur"' : ''}>${cur.cols.map(c => {
      const v = cur.data[c.key][i];
      return `<td>${c.key === 'f' ? v : c.key === 't' ? fmtNum(v, 3) : fmtNum(v, dc)}</td>`;
    }).join('')}</tr>`).join('');
    $s('.kin-table').innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
  };
  const rowsFor = (s) => [
    s.cols.map(c => c.name + (c.unit ? ` (${c.unit})` : '')),
    ...s.frames.map((_, i) => s.cols.map(c => { const v = s.data[c.key][i]; return isFinite(v) ? +v.toFixed(6) : null; })),
  ];
  const title = () => srcs.find(s => s.id === srcSel.value).label;
  body.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]');
    if (f) { pl.pause(); pl.seek(+f.dataset.f); setTimeout(draw, 60); return; }
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    const base = baseName(pl.file?.name);
    if (k === 'png') download(await canvasBlob($s('.kin-chart')), `${base}_grafik.png`);
    if (k === 'csv') download(csvBlob(rowsFor(cur)), `${base}_${title().replace(/[^\wçğıöşüÇĞİÖŞÜ]+/g, '_')}.csv`);
    if (k === 'xlsx') download(xlsxBlob([{ name: title(), rows: rowsFor(cur) }, infoSheet(pl, fl.checked, +fc.value)]), `${base}_kinematik.xlsx`);
    if (k === 'all') {
      const sheets = srcs.map(s => ({ name: s.label, rows: rowsFor(kinSeries(pl, s, { on: fl.checked, fc: +fc.value || 6 })) }));
      download(xlsxBlob([infoSheet(pl, fl.checked, +fc.value), ...sheets]), `${base}_kinematik_tum.xlsx`);
    }
  });
  const cv = $s('.kin-chart');
  cv.addEventListener('mousemove', e => {
    if (!geo || qSel.value === 'xy') return;
    const r = cv.getBoundingClientRect();
    const tx = geo.inv(e.clientX - r.left);
    let bi = 0, bd = Infinity;
    cur.t.forEach((t, i) => { const d = Math.abs(t - tx); if (d < bd) { bd = d; bi = i; } });
    const col = cur.cols.find(c => c.key === qSel.value);
    $s('.kin-hover').textContent = `t = ${fmtNum(cur.t[bi], 3)} s · kare ${cur.frames[bi]} · ${col.name}: ${fmtNum(cur.data[qSel.value][bi], 3)} ${col.unit}`;
  });
  cv.addEventListener('click', e => {
    if (!geo) return;
    const r = cv.getBoundingClientRect();
    let bi = 0;
    if (qSel.value === 'xy') {
      let bd = Infinity;
      cur.data.x.forEach((x, i) => { const d = Math.hypot(geo.mx(x) - (e.clientX - r.left), geo.my(cur.data.y[i]) - (e.clientY - r.top)); if (d < bd) { bd = d; bi = i; } });
    } else {
      const tx = geo.inv(e.clientX - r.left);
      let bd = Infinity;
      cur.t.forEach((t, i) => { const d = Math.abs(t - tx); if (d < bd) { bd = d; bi = i; } });
    }
    pl.pause(); pl.seek(cur.frames[bi]);
    setTimeout(() => { draw(); $$('.kin-table tr.cur', body).forEach(r => r.classList.remove('cur')); const tr = $(`.kin-table tr[data-f="${cur.frames[bi]}"]`, body); if (tr) { tr.classList.add('cur'); tr.scrollIntoView({ block: 'nearest' }); } }, 50);
  });
  srcSel.addEventListener('change', fillQ);
  qSel.addEventListener('change', draw);
  cmpSel.addEventListener('change', draw);
  const refilt = () => { app.settings.filterOn = fl.checked; app.settings.filterFc = +fc.value || 6; app.saveSettings(); fillQ(); };
  fl.addEventListener('change', refilt);
  fc.addEventListener('change', refilt);
  const ro = new ResizeObserver(() => cur && draw());
  ro.observe(cv);
  m.then(() => ro.disconnect());
  fillQ();
}

function infoSheet(pl, filtOn, fc) {
  const c = pl.calib;
  return {
    name: 'Bilgi', rows: [
      ['KineLab analiz verisi'],
      ['Video', pl.file?.name || ''],
      ['Çözünürlük', `${pl.vw}x${pl.vh}`],
      ['Dosya kare hızı (fps)', pl.fileFps],
      ['Çekim kare hızı (fps)', pl.captureFps],
      ['Toplam kare', pl.frameCount],
      ['Zaman sıfırı (kare)', pl.timeOrigin],
      ['Kalibrasyon', c.mode === 'none' ? 'yok (piksel)' : c.mode === 'line' ? `çizgi: ${c.length} ${c.unit}` : `düzlem: ${c.planeW} x ${c.planeH} ${c.unit}`],
      ['Birim', pl.unit()],
      ['Filtre', filtOn ? `Butterworth 2. derece, çift geçiş, ${fc} Hz` : 'yok'],
      ['Oluşturma', new Date().toLocaleString('tr-TR')],
    ],
  };
}

/* Tüm ölçümler için çalışma kitabı */
function measurementSheets(pl, filt) {
  const dc = 4;
  const r = v => (isFinite(v) ? +v.toFixed(dc) : null);
  const u = pl.unit();
  const sheets = [infoSheet(pl, filt?.on, filt?.fc)];
  // her çizimin oluşturulduğu karedeki (veya mevcut karedeki) ölçümü
  const meas = [['Çizim', 'Tür', 'Kare', 'Zaman (s)', 'Değer', 'Birim', 'Açıklama']];
  for (const d of pl.drawings) {
    const f = pl.hasTrack(d) ? pl.frame : (d.frame ?? pl.frame);
    const P = d.pts.map((_, i) => pl.getPt(d, i, f));
    const W = P.map(p => pl.world(p, f));
    const nm = d.name || TYPE_NAMES[d.type];
    const row = (val, unit, note = '') => meas.push([nm, TYPE_NAMES[d.type], f, r(pl.realTime(f)), r(val), unit, note]);
    switch (d.type) {
      case 'line': row(dist(W[0], W[1]), u, d.arrowEnd ? 'ok' : 'uzunluk'); break;
      case 'poly': { let L = 0; for (let i = 1; i < W.length; i++) L += dist(W[i - 1], W[i]); row(L, u, 'toplam uzunluk'); break; }
      case 'circle': row(dist(W[0], W[1]), u, 'yarıçap'); break;
      case 'rect': row(Math.abs(W[1][0] - W[0][0]), u, 'genişlik'); row(Math.abs(W[1][1] - W[0][1]), u, 'yükseklik'); break;
      case 'marker': row(W[0][0], u, 'x'); row(W[0][1], u, 'y'); break;
      case 'angle': row(angleBetween(W[0], W[1], W[2], d.angleMode), '°'); break;
      case 'hangle': row(refAngle(W[0], W[1], 'h', d.angleMode), '°', 'yataya göre'); break;
      case 'vangle': row(refAngle(W[0], W[1], 'v', d.angleMode), '°', 'dikeye göre'); break;
      case 'chrono': meas.push([nm, 'Kronometre', d.start, r(d.start != null ? pl.realTime(d.start) : NaN), r(d.stop != null ? pl.chronoValue(d, d.stop) : pl.chronoValue(d, pl.frame)), 's', d.stop != null ? `başlangıç #${d.start} – bitiş #${d.stop}` : `başlangıç #${d.start}, durdurulmadı`]); break;
      case 'skeleton': for (const [an, a, o, b] of skModel(d).angles) row(angleBetween(W[o], W[a], W[b], 'acute'), '°', an); for (const [an, a, b] of skModel(d).refs) row(swimIncl(W[a], W[b]), '°', an); break;
      case 'text': meas.push([nm, 'Metin', f, r(pl.realTime(f)), null, '', d.text]); break;
      default: break;
    }
  }
  sheets.push({ name: 'Ölçümler', rows: meas });
  if (pl.keyframes.length) sheets.push({ name: 'Anahtar kareler', rows: [['Kare', 'Zaman (s)', 'Başlık', 'Yorum'], ...pl.keyframes.map(k => [k.f, r(pl.realTime(k.f)), k.title || '', k.comment || ''])] });
  for (const s of kinSources(pl)) {
    const ser = kinSeries(pl, s, filt);
    if (!ser) continue;
    sheets.push({ name: s.label, rows: [ser.cols.map(c => c.name + (c.unit ? ` (${c.unit})` : '')), ...ser.frames.map((_, i) => ser.cols.map(c => r(ser.data[c.key][i])))] });
  }
  return sheets;
}

/* ---------------- Yüzme analizi ---------------- */
const meanOf = a => { const f = a.filter(isFinite); return f.length ? f.reduce((x, y) => x + y, 0) / f.length : NaN; };
const sdOf = a => { const f = a.filter(isFinite); if (f.length < 2) return NaN; const m = meanOf(f); return Math.sqrt(f.reduce((s, v) => s + (v - m) ** 2, 0) / (f.length - 1)); };

function swimAnalysis(pl, d, src, filt) {
  const fps = pl.captureFps;
  const ev = [...(d.events || [])].sort((a, b) => a.f - b.f);
  const S = strokeSummary(d, Infinity, fps);
  const ser = src ? kinSeries(pl, src, filt) : null;
  const sk = pl.drawings.find(x => x.type === 'skeleton' && x.model === 'side' && pl.hasTrack(x));
  const SG = swimSegs(d);
  const at = (key, f) => { if (!ser) return NaN; const i = ser.frames.indexOf(f); return i >= 0 ? ser.data[key][i] : NaN; };
  // Mesafe işaretleri (hareketli kamera): işaretler arasında doğrusal konum
  const marks = ev.filter(e => e.k === 'dist' && isFinite(e.m)).sort((a, b) => a.f - b.f);
  const useMarks = !ser && marks.length >= 2;
  const posAt = f => {
    if (f < marks[0].f || f > marks[marks.length - 1].f) return NaN;
    let i = 1; while (i < marks.length - 1 && marks[i].f < f) i++;
    const a = marks[i - 1], b = marks[i];
    return b.f === a.f ? a.m : a.m + ((b.m - a.m) * (f - a.f)) / (b.f - a.f);
  };
  const cyc = S.cycles.map((c, n) => {
    const o = { n: n + 1, s: c.s, f0: c.f0, f1: c.f1, dur: c.dur, rate: 60 / c.dur };
    if (ser) {
      const x0 = at('x', c.f0), x1 = at('x', c.f1), y0 = at('y', c.f0), y1 = at('y', c.f1);
      if (isFinite(x0) && isFinite(x1)) {
        o.sl = Math.abs(x1 - x0);
        o.v = o.sl / c.dur;
        o.si = o.v * o.sl;
        const vs = ser.frames.map((f, i) => (f >= c.f0 && f <= c.f1 ? Math.abs(ser.data.vx[i]) : NaN)).filter(isFinite);
        o.vmin = Math.min(...vs); o.vmax = Math.max(...vs);
        o.ivv = (sdOf(vs) / meanOf(vs)) * 100;
        o.dy = isFinite(y0) && isFinite(y1) ? y1 - y0 : NaN;
      }
    } else if (useMarks) {
      const a = posAt(c.f0), b = posAt(c.f1);
      if (isFinite(a) && isFinite(b)) { o.sl = Math.abs(b - a); o.v = o.sl / c.dur; o.si = o.v * o.sl; }
    }
    o.phases = SG.map(([nm, a, b]) => {
      const st = ev.find(e => e.k === a && (e.s === c.s || SWIM_SINGLE.has(e.k)) && e.f >= c.f0 && e.f < c.f1);
      if (!st) return NaN;
      const en = b === 'entry' ? { f: c.f1 } : ev.find(e => e.k === b && (e.s === c.s || SWIM_SINGLE.has(e.k)) && e.f >= st.f && e.f <= c.f1);
      return en ? (en.f - st.f) / fps : NaN;
    });
    if (sk) {
      o.ang = {};
      const fs = []; for (let f = c.f0; f <= c.f1; f++) fs.push(f);
      const W = f => sk.pts.map((_, i) => pl.world(pl.getPt(sk, i, f), f));
      const val = (def, w) => def.length === 5 ? angleBetween(w[def[2]], w[def[1]], w[def[3]], 'acute') : swimIncl(w[def[1]], w[def[2]]);
      for (const def of [...SW_ANGLES, ...SW_REFS]) {
        const vals = fs.map(f => val(def, W(f)));
        const atEv = k => { const e = ev.find(x => x.k === k && x.s === c.s && x.f >= c.f0 && x.f < c.f1); return e ? val(def, W(e.f)) : NaN; };
        o.ang[def[0]] = { mean: meanOf(vals), min: Math.min(...vals), max: Math.max(...vals), catch: atEv('catch'), pull: atEv('pull'), push: atEv('push') };
      }
    }
    o.kicks = ev.filter(e => e.k === 'kick' && e.f >= c.f0 && e.f < c.f1).length;
    o.breaths = ev.filter(e => e.k === 'breath' && e.f >= c.f0 && e.f < c.f1).length;
    return o;
  });
  // Dönüş/start gibi kulaçsız uzun aralıkları içeren döngüler ortalamalara katılmaz
  const durs = cyc.map(c => c.dur).sort((a, b) => a - b);
  const med = durs.length ? durs[Math.floor(durs.length / 2)] : NaN;
  cyc.forEach(c => { c.skip = isFinite(med) && c.dur > med * 1.7; });
  const use = cyc.filter(c => !c.skip);
  // Ara zamanlar (mesafe işaretleri arasında)
  const alt = !(d.style === 'fly' || d.style === 'breast');
  const splits = [];
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1], b = marks[i];
    const t = (b.f - a.f) / fps, dm = b.m - a.m;
    const ent = ev.filter(e => e.k === 'entry' && e.f >= a.f && e.f < b.f);
    const en = ent.length;
    const cycles = alt ? en / 2 : en;
    // Frekans işaretli girişlerin kendi aralığından: bölümdeki döngülerin yalnızca bir kısmı işaretlense de doğru kalır
    const span = en >= 2 ? (ent[en - 1].f - ent[0].f) / fps : NaN;
    const rate = span > 0 ? (((alt ? (en - 1) / 2 : en - 1)) / span) * 60 : NaN;
    const v = dm / t;
    splits.push({ m0: a.m, m1: b.m, f0: a.f, f1: b.f, t, v, strokes: en, cycles, rate, sl: rate > 0 ? v / (rate / 60) : NaN, cum: (b.f - marks[0].f) / fps });
  }
  const kicks = ev.filter(e => e.k === 'kick');
  const kickRate = kicks.length > 1 ? ((kicks.length - 1) / ((kicks[kicks.length - 1].f - kicks[0].f) / fps)) * 60 : NaN;
  const entries = ev.filter(e => e.k === 'entry');
  let vAvg = NaN;
  if (ser && entries.length > 1) {
    const a = entries[0].f, b = entries[entries.length - 1].f;
    const xa = at('x', a), xb = at('x', b);
    if (isFinite(xa) && isFinite(xb)) vAvg = Math.abs(xb - xa) / ((b - a) / fps);
  } else if (useMarks) vAvg = (marks[marks.length - 1].m - marks[0].m) / ((marks[marks.length - 1].f - marks[0].f) / fps);
  const sum = {
    strokes: entries.length, cycles: use.length,
    rate: meanOf(use.map(c => c.rate)), rateSd: sdOf(use.map(c => c.rate)),
    dur: meanOf(use.map(c => c.dur)),
    v: isFinite(vAvg) ? vAvg : meanOf(use.map(c => c.v)), sl: meanOf(use.map(c => c.sl)), si: meanOf(use.map(c => c.si)), ivv: meanOf(use.map(c => c.ivv)),
    phasePct: SG.map((_, i) => meanOf(use.map(c => (c.phases[i] / c.dur) * 100))),
    phaseDur: SG.map((_, i) => meanOf(use.map(c => c.phases[i]))),
    kicks: kicks.length, kickRate, kicksPerCycle: meanOf(use.map(c => c.kicks)), breaths: ev.filter(e => e.k === 'breath').length,
  };
  return { ev, cyc, sum, ser, splits, useMarks, segs: SG, unit: useMarks ? 'm' : pl.unit() };
}

function swimSheets(pl, d, src, filt) {
  const A = swimAnalysis(pl, d, src, filt);
  const r = v => (isFinite(v) ? +(+v).toFixed(4) : null);
  const u = A.unit, s = A.sum;
  const styleName = { free: 'Serbest', back: 'Sırtüstü', fly: 'Kelebek', breast: 'Kurbağalama' }[d.style || 'free'];
  const sheets = [...raceSheets(pl, d)];
  sheets.push({
    name: 'Yüzme özeti', rows: [
      ['Yüzme analizi', styleName], ['Video', pl.file?.name || ''], ['Hız kaynağı', src ? src.label : 'yok'], ['Birim', u], [],
      ['Ölçüt', 'Değer', 'Birim'],
      ['Kulaç sayısı (el girişi)', s.strokes, ''], ['Tam döngü sayısı', s.cycles, ''],
      ['Kulaç frekansı (ort.)', r(s.rate), 'döngü/dk'], ['Kulaç frekansı (SS)', r(s.rateSd), 'döngü/dk'], ['Döngü süresi (ort.)', r(s.dur), 's'],
      ['Ortalama hız', r(s.v), `${u}/s`], ['Kulaç uzunluğu (döngü başına mesafe)', r(s.sl), u], ['Kulaç indeksi (hız × kulaç uzunluğu)', r(s.si), `${u}²/s`],
      ['Döngü içi hız değişimi (IVV, CV)', r(s.ivv), '%'],
      ['Bacak vuruşu sayısı', s.kicks, ''], ['Vuruş frekansı', r(s.kickRate), 'vuruş/dk'], ['Döngü başına vuruş', r(s.kicksPerCycle), ''], ['Nefes sayısı', s.breaths, ''], [],
      ['Faz', 'Ort. süre (s)', 'Döngünün %'], ...A.segs.map(([nm], i) => [nm, r(s.phaseDur[i]), r(s.phasePct[i])]),
    ],
  });
  sheets.push({
    name: 'Kulaç döngüleri', rows: [
      ['Döngü', 'Kol', 'Başlangıç karesi', 'Bitiş karesi', 'Süre (s)', 'Frekans (döngü/dk)', `Kulaç uzunluğu (${u})`, `Ort. hız (${u}/s)`, `Min hız (${u}/s)`, `Maks hız (${u}/s)`, 'IVV (%)', 'Kulaç indeksi', 'Vuruş', 'Nefes', ...A.segs.map(([nm]) => `${nm} (s)`)],
      ...A.cyc.map(c => [c.n + (c.skip ? ' (hariç)' : ''), c.s === 'L' ? 'Sol' : 'Sağ', c.f0, c.f1, r(c.dur), r(c.rate), r(c.sl), r(c.v), r(c.vmin), r(c.vmax), r(c.ivv), r(c.si), c.kicks, c.breaths, ...c.phases.map(r)]),
    ],
  });
  if (A.splits.length) sheets.push({ name: 'Ara zamanlar', rows: [['Başlangıç (m)', 'Bitiş (m)', 'Süre (s)', 'Toplam süre (s)', 'Hız (m/s)', 'İşaretli giriş', 'Döngü', 'Frekans (döngü/dk)', 'Kulaç uzunluğu (m)'], ...A.splits.map(x => [x.m0, x.m1, r(x.t), r(x.cum), r(x.v), x.strokes, r(x.cycles), r(x.rate), r(x.sl)])] });
  sheets.push({ name: 'Kulaç olayları', rows: [['Kare', 'Zaman (s)', 'Olay', 'Kol', 'Mesafe (m)'], ...A.ev.map(e => [e.f, r(pl.realTime(e.f)), phName(d, e.k), SWIM_SINGLE.has(e.k) ? '' : e.s === 'L' ? 'Sol' : 'Sağ', e.k === 'dist' ? e.m : null])] });
  return sheets;
}

function openSwim(app, pl) {
  const sds = pl.drawings.filter(d => d.type === 'stroke' && (d.events || []).length);
  if (!sds.length) {
    app.alert('Yüzme analizi', `<p>Henüz kulaç olayı işaretlenmemiş.</p>
      <ol><li><b>Kalibrasyon:</b> Havuz tabanındaki şerit/T çizgisi veya kulvar halatındaki bilinen bir mesafeye <b>Çizgi</b> (L) çiz → Özellikler ▸ <i>Bu çizgiyle kalibre et</i>.</li>
      <li><b>Hız için:</b> <b>Yörünge</b> aracıyla (W) yüzücünün kalçasını (ör. mayo kenarı, bant) takip et.</li>
      <li><b>Kulaçlar:</b> Videoyu kare kare ilerlet; elin suya girdiği karede <kbd>1</kbd>, kavramada <kbd>2</kbd>, çekişte <kbd>3</kbd>, itişte <kbd>4</kbd>, çıkışta <kbd>5</kbd>, bacak vuruşunda <kbd>6</kbd>, nefeste <kbd>7</kbd>. Kol değiştirmek için <kbd>0</kbd>.</li>
      <li>Tekniği incelemek için <b>Yüzücü modeli</b> (I) ile eklem açılarını ölç.</li></ol>`);
    return;
  }
  const pts = kinSources(pl).filter(s => s.kind === 'point');
  const body = el('div', 'kin');
  body.innerHTML = `
    <div class="kin-side">
      <label>Kulaç analizi<select class="s-d">${sds.map(d => `<option value="${d.id}">${escapeHtml(d.name || 'Kulaç analizi')}</option>`).join('')}</select></label>
      <label>Hız kaynağı<select class="s-src"><option value="">Mesafe işaretleri (9) / yok</option>${pts.map(s => `<option value="${s.id}">Takip: ${escapeHtml(s.label)}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" class="s-filt" checked> Butterworth filtresi</label>
      <label class="row">Kesim frekansı <input type="number" class="s-fc" min="0.5" step="0.5" value="${app.settings.filterFc || 6}" style="width:70px"> Hz</label>
      <div class="kin-stats s-stats"></div>
      <div class="kin-btns"><button class="btn" data-k="png">Grafiği PNG kaydet</button><button class="btn" data-k="xlsx">Excel'e aktar (.xlsx)</button><button class="btn" data-k="csv">CSV olarak aktar</button></div>
      <p class="muted small">Döngü = aynı kolun bir girişinden sonrakine. Kulaç uzunluğu = döngüdeki yatay yer değiştirme. IVV = döngü içindeki yatay hızın değişkenlik katsayısı. Birim: <b>${escapeHtml(pl.unit())}</b>${pl.calib.mode === 'none' ? ' (kalibrasyon yok!)' : ''}.</p>
    </div>
    <div class="kin-main">
      <canvas class="kin-chart"></canvas>
      <div class="kin-hover muted small s-legend"></div>
      <div class="kin-table"></div>
    </div>`;
  app.modal('Yüzme analizi', body, [{ label: 'Kapat', value: null }], { wide: true });
  const $s = c => $(c, body);
  const hasMarks = sds.some(d => (d.events || []).filter(e => e.k === 'dist').length >= 2);
  if (pts.length && !hasMarks) { const hip = pts.find(s => /kalça|hip/i.test(s.label)) || pts.find(s => s.d.type === 'track') || pts[0]; $s('.s-src').value = hip.id; }
  let A = null, geo = null;
  const run = () => {
    const d = sds.find(x => x.id === $s('.s-d').value);
    const src = pts.find(s => s.id === $s('.s-src').value) || null;
    const filt = { on: $s('.s-filt').checked, fc: +$s('.s-fc').value || 6 };
    A = swimAnalysis(pl, d, src, filt);
    const s = A.sum, u = A.unit;
    const st = (lbl, v, unit, dec = 2) => `<div class="stat"><span>${lbl}</span><b>${fmtNum(v, dec)}</b><span>${unit}</span></div>`;
    $s('.s-stats').innerHTML = st('Kulaç frekansı', s.rate, 'döngü/dk', 1) + st('Döngü süresi', s.dur, 's')
      + st('Ortalama hız', s.v, `${u}/s`) + st('Kulaç uzunluğu', s.sl, u)
      + st('Kulaç indeksi', s.si, `${u}²/s`) + st('IVV', s.ivv, '%', 1)
      + st('Kulaç / döngü', s.strokes, `${s.cycles} döngü`, 0) + (d.style === 'breast' ? st('Nefes', s.breaths, 'işaretli', 0) : st('Vuruş frekansı', s.kickRate, `${s.kicks} vuruş · ${s.breaths} nefes`, 1))
      + A.segs.map(([nm], i) => st(nm, s.phasePct[i], `% · ${fmtNum(s.phaseDur[i], 2)} s`, 0)).join('');
    // grafik
    const cv = $s('.kin-chart');
    const vl = A.ev.map(e => ({ x: pl.realTime(e.f), color: SWIM_PHASE[e.k].c, w: e.k === 'entry' ? 2 : 1, alpha: e.k === 'entry' ? 0.9 : 0.5 }));
    if (A.ser) {
      const mi = A.ser.frames.indexOf(pl.frame);
      geo = drawChart(cv, { x: A.ser.t, series: [{ y: A.ser.data.vx.map(Math.abs), color: SWIM_PHASE.entry.c }], xLabel: 'Zaman (s)', yLabel: `Yatay hız (${u}/s)`, markIndex: mi, vlines: vl });
    } else if (A.cyc.some(c => isFinite(c.v))) {
      const cc = A.cyc.filter(c => !c.skip && isFinite(c.v));
      geo = drawChart(cv, { x: cc.map(c => pl.realTime((c.f0 + c.f1) / 2)), series: [{ y: cc.map(c => c.v), color: SWIM_PHASE.entry.c }], xLabel: 'Zaman (s)', yLabel: `Döngü ortalama hızı (${u}/s)`, vlines: vl });
    } else {
      const t = A.ev.map(e => pl.realTime(e.f));
      geo = drawChart(cv, { x: [Math.min(...t), Math.max(...t)], series: [{ y: [0, 0], color: 'rgba(0,0,0,0)' }], xLabel: 'Zaman (s) — hız için kalça takibi veya mesafe işaretleri (9) gerekli', yLabel: '', vlines: vl });
    }
    $s('.s-legend').innerHTML = SWIM_PHASES.map(p => `<span style="color:${p.c}">■</span> ${phName(d, p.k)}`).join(' &nbsp; ');
    // tablo
    const dc = 2;
    const RS = raceSummary(pl, d);
    const raceHtml = RS ? `<h4 style="margin:4px 8px 6px">Yarış özeti — ${fmtNum(RS.total, 0)} m · ${fmtNum(RS.time, 2)} s · ${fmtNum(RS.v, 2)} m/s · SR ${fmtNum(RS.spm, 1)} kulaç/dk · DPS ${fmtNum(RS.dps, 2)} m · SI ${fmtNum(RS.si, 2)}${isFinite(RS.drop) ? ` · hız düşüşü %${fmtNum(RS.drop, 1)}` : ''}${RS.score ? ` · <b>verimlilik puanı ${fmtNum(RS.score.score, 3)}</b>` : ''}</h4><table><thead><tr><th>50 m</th><th>Süre<br><span class="muted">s</span></th><th>Toplam<br><span class="muted">s</span></th><th>Hız<br><span class="muted">m/s</span></th><th>SR<br><span class="muted">kulaç/dk</span></th><th>DPS<br><span class="muted">m</span></th><th>SI</th></tr></thead><tbody>${RS.splits50.map(x => `<tr><td>${x.m0}–${x.m1} m</td><td>${fmtNum(x.dt, 2)}</td><td>${fmtNum(x.t1, 2)}</td><td>${fmtNum(x.v, 2)}</td><td>${fmtNum(x.spm, 1)}</td><td>${fmtNum(x.dps, 2)}</td><td>${fmtNum(x.v * x.dps, 2)}</td></tr>`).join('')}</tbody></table>` : '';
    $s('.kin-table').innerHTML = raceHtml + `<table><thead><tr><th>Döngü</th><th>Kol</th><th>Kare</th><th>Süre<br><span class="muted">s</span></th><th>Frekans<br><span class="muted">döngü/dk</span></th><th>Kulaç uz.<br><span class="muted">${u}</span></th><th>Hız<br><span class="muted">${u}/s</span></th><th>IVV<br><span class="muted">%</span></th><th>Vuruş</th>${A.segs.map(([nm]) => `<th>${nm}<br><span class="muted">s</span></th>`).join('')}</tr></thead><tbody>
      ${A.cyc.map(c => `<tr data-f="${c.f0}"${c.skip ? ' class="muted" title="Dönüş/start içerdiği için ortalamaya katılmadı"' : ''}><td>${c.n}${c.skip ? '*' : ''}</td><td>${c.s === 'L' ? 'Sol' : 'Sağ'}</td><td>${c.f0}–${c.f1}</td><td>${fmtNum(c.dur, dc)}</td><td>${fmtNum(c.rate, 1)}</td><td>${fmtNum(c.sl, dc)}</td><td>${fmtNum(c.v, dc)}</td><td>${fmtNum(c.ivv, 1)}</td><td>${c.kicks}</td>${c.phases.map(v => `<td>${fmtNum(v, dc)}</td>`).join('')}</tr>`).join('')}
      </tbody></table>${A.splits.length ? `<h4 style="margin:12px 8px 6px">Ara zamanlar (mesafe işaretleri)</h4><table><thead><tr><th>Bölüm</th><th>Süre<br><span class="muted">s</span></th><th>Toplam<br><span class="muted">s</span></th><th>Hız<br><span class="muted">m/s</span></th><th>İşaretli giriş</th><th>Döngü</th><th>Frekans<br><span class="muted">döngü/dk</span></th><th>Kulaç uz.<br><span class="muted">m</span></th></tr></thead><tbody>${A.splits.map(x => `<tr data-f="${x.f0}"><td>${fmtNum(x.m0, 0)}–${fmtNum(x.m1, 0)} m</td><td>${fmtNum(x.t, 2)}</td><td>${fmtNum(x.cum, 2)}</td><td>${fmtNum(x.v, 2)}</td><td>${x.strokes}</td><td>${fmtNum(x.cycles, 1)}</td><td>${fmtNum(x.rate, 1)}</td><td>${fmtNum(x.sl, 2)}</td></tr>`).join('')}</tbody></table>` : ''}${A.cyc.length ? '' : '<div class="empty small">Döngü için aynı kolda en az iki “Giriş” (1) işareti gerekir.</div>'}`;
  };
  body.addEventListener('change', run);
  body.addEventListener('click', async e => {
    const f = e.target.closest('[data-f]');
    if (f) { pl.pause(); pl.seek(+f.dataset.f); return; }
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    const base = baseName(pl.file?.name);
    const d = sds.find(x => x.id === $s('.s-d').value);
    const src = pts.find(s => s.id === $s('.s-src').value) || null;
    const sh = swimSheets(pl, d, src, { on: $s('.s-filt').checked, fc: +$s('.s-fc').value || 6 });
    if (k === 'png') download(await canvasBlob($s('.kin-chart')), `${base}_yuzme_grafik.png`);
    if (k === 'xlsx') download(xlsxBlob(sh), `${base}_yuzme_analizi.xlsx`);
    if (k === 'csv') { const rows = []; sh.forEach(s => { rows.push([`## ${s.name}`], ...s.rows, []); }); download(csvBlob(rows), `${base}_yuzme_analizi.csv`); }
  });
  $s('.kin-chart').addEventListener('click', e => {
    if (!geo) return;
    const r = $s('.kin-chart').getBoundingClientRect();
    const t = geo.inv(e.clientX - r.left);
    pl.pause(); pl.seek(Math.round(t * pl.captureFps + pl.timeOrigin));
    setTimeout(run, 60);
  });
  const ro = new ResizeObserver(() => A && run());
  ro.observe($s('.kin-chart'));
  run();
}

/* ---------------- Yüzme karşılaştırma (bölümler / iki video) ---------------- */
function swimHipSource(pl) {
  const pts = kinSources(pl).filter(s => s.kind === 'point');
  return pts.find(s => /kalça|hip/i.test(s.label)) || pts.find(s => s.d.type === 'track') || null;
}
/* Gruplar: her biri { label, pl, cyc } */
function swimGroups(app, pl, mode, filt) {
  const groups = [];
  const mk = (p, label, filter, f0 = 0, f1 = p.frameCount) => {
    const d = p.drawings.find(x => x.type === 'stroke' && ((x.events || []).length || x.auto));
    if (!d) return null;
    const A = swimAnalysis(p, d, swimHipSource(p), filt);
    return { label, pl: p, d, A, f0, f1, cyc: A.cyc.filter(c => !c.skip).filter(filter || (() => true)) };
  };
  if (mode === 'videos') {
    app.players.filter(p => p.loaded).forEach((p, i) => { const g = mk(p, `${i + 1}. video · ${baseName(p.file.name)}`); if (g) groups.push(g); });
    return groups;
  }
  const d = pl.drawings.find(x => x.type === 'stroke' && ((x.events || []).length || x.auto));
  if (!d) return groups;
  const laps = (d.events || []).filter(e => e.k === 'lap').map(e => e.f).sort((a, b) => a - b);
  if (!laps.length) { const g = mk(pl, 'Tümü'); if (g) groups.push(g); return groups; }
  const bounds = laps[0] > 0 ? [0, ...laps] : laps;
  bounds.forEach((f0, i) => {
    const f1 = i + 1 < bounds.length ? bounds[i + 1] : Infinity;
    const kf = pl.keyframes.find(k => k.f === f0 && k.title);
    const label = kf ? kf.title : laps[0] > 0 ? (i === 0 ? 'Başlangıç' : `${i}. bölüm`) : `${i + 1}. bölüm`;
    const g = mk(pl, label, c => c.f0 >= f0 && c.f0 < f1, f0, Math.min(f1, pl.frameCount));
    // içinde ne döngü ne otomatik frekans penceresi olan bölümü (ör. starttan önceki kısım) atla
    if (g && (g.cyc.length || autoRate(g.d.auto, f0 / pl.fps, Math.min(f1, pl.frameCount) / pl.fps).n)) groups.push(g);
  });
  return groups;
}
function swimGroupMetrics(g) {
  const c = g.cyc, fps = g.pl.captureFps;
  const m = {
    v: meanOf(c.map(x => x.v)), rate: meanOf(c.map(x => x.rate)), sl: meanOf(c.map(x => x.sl)), si: meanOf(c.map(x => x.si)),
    ivv: meanOf(c.map(x => x.ivv)), dur: meanOf(c.map(x => x.dur)),
    // vuruş/nefes yalnızca fazları işaretlenmiş döngülerden (yalnızca başı işaretli döngü 0 sayılmasın)
    kicks: meanOf(c.filter(x => x.kicks > 0).map(x => x.kicks)), breaths: meanOf(c.filter(x => x.breaths > 0 || x.phases.filter(isFinite).length >= 2).map(x => x.breaths)),
    n: c.length,
  };
  g.A.segs.forEach(([nm], i) => { m['ph' + i] = meanOf(c.map(x => (x.phases[i] / x.dur) * 100)); m['pd' + i] = meanOf(c.map(x => x.phases[i])); });
  for (const [nm] of [...SW_ANGLES, ...SW_REFS]) {
    for (const k of ['mean', 'min', 'max', 'pull', 'push', 'catch']) m[`a:${nm}:${k}`] = meanOf(c.map(x => (x.ang && x.ang[nm] ? x.ang[nm][k] : NaN)));
  }
  // Mesafe işaretlerinden bölüm hızı (hareketli kamerada en güvenilir hız)
  const ev = g.d.events || [], fpsV = g.pl.fps;
  const mk = ev.filter(e => e.k === 'dist' && isFinite(e.m) && e.f >= g.f0 && e.f <= g.f1).sort((a, b) => a.f - b.f);
  if (mk.length >= 2) m.v = (mk[mk.length - 1].m - mk[0].m) / ((mk[mk.length - 1].f - mk[0].f) / fpsV);
  // Otomatik frekans: bölümde 3'ten az döngü el ile işaretliyse onu kullan
  const laps = ev.filter(e => e.k === 'lap').map(e => e.f / fpsV);
  const R = autoRate(g.d.auto, g.f0 / fpsV, g.f1 / fpsV, t => laps.some(l => l > 0.5 && Math.abs(t - l) < 4.5));
  m.rateAuto = R.rate; m.autoN = R.n; m.rateManual = m.rate;
  // İşaretli döngüler bölümün yarısından azını kapsıyorsa, bölümün tamamından ölçülen otomatik frekans daha temsilidir
  const cover = c.reduce((sum, x) => sum + x.dur, 0) / Math.max(1e-6, (g.f1 - g.f0) / fpsV);
  m.cover = cover * 100;
  if (isFinite(R.rate) && (c.length < 3 || cover < 0.5)) { m.rate = R.rate; m.dur = 60 / R.rate; m.rateSrc = 'otomatik'; }
  if (isFinite(m.v) && isFinite(m.rate) && (m.rateSrc || mk.length >= 2)) { m.sl = m.v / (m.rate / 60); m.si = m.v * m.sl; }
  void fps;
  return m;
}
function swimMetricRows(unit, segs = SWIM_SEGMENTS) {
  const rows = [
    ['v', 'Ortalama hız', `${unit}/s`, 2], ['rate', 'Kulaç frekansı', 'döngü/dk', 1], ['sl', 'Kulaç uzunluğu', unit, 2],
    ['si', 'Kulaç indeksi', `${unit}²/s`, 2], ['ivv', 'Döngü içi hız değişimi (IVV)', '%', 1], ['dur', 'Döngü süresi', 's', 2],
    ...segs.map(([nm], i) => ['ph' + i, `${nm} evresi`, '% döngü', 1]),
    ['kicks', 'Döngü başına bacak vuruşu', '', 1], ['breaths', 'Döngü başına nefes', '', 2],
    ['rateManual', 'Kulaç frekansı (işaretli döngüler)', 'döngü/dk', 1], ['cover', 'İşaretli döngülerin bölümü kapsaması', '%', 0],
    ['rateAuto', 'Kulaç frekansı (otomatik tarama)', 'döngü/dk', 1], ['autoN', 'Otomatik frekans penceresi', '', 0],
  ];
  for (const [nm] of SW_ANGLES) rows.push([`a:${nm}:catch`, `${nm} açısı – kavramada`, '°', 0], [`a:${nm}:pull`, `${nm} açısı – çekişte`, '°', 0], [`a:${nm}:push`, `${nm} açısı – itişte`, '°', 0], [`a:${nm}:min`, `${nm} açısı – en küçük`, '°', 0], [`a:${nm}:max`, `${nm} açısı – en büyük`, '°', 0]);
  for (const [nm] of SW_REFS) rows.push([`a:${nm}:mean`, `${nm} (ortalama)`, '°', 1]);
  rows.push(['n', 'Analiz edilen döngü', '', 0]);
  return rows;
}
const pctCh = (a, b) => (isFinite(a) && isFinite(b) && a ? ((b - a) / Math.abs(a)) * 100 : NaN);
const sgn = v => (v > 0 ? '+' : '') ;

/* Türkçe yorum (ilk ve son grup karşılaştırılır) */
function swimInterpret(groups, ms, unit) {
  if (groups.length < 2) return ['Karşılaştırma için en az iki bölüm (8 tuşu ile “Bölüm başı”) veya iki video gerekir.'];
  const A = ms[0], B = ms[ms.length - 1], la = groups[0].label, lb = groups[groups.length - 1].label;
  const out = [];
  const f1 = (v, d = 1) => fmtNum(v, d);
  const dv = pctCh(A.v, B.v), dsr = pctCh(A.rate, B.rate), dsl = pctCh(A.sl, B.sl);
  if (isFinite(dv)) {
    const word = dv < -2 ? 'yavaşladı' : dv > 2 ? 'hızlandı' : 'hızını büyük ölçüde korudu';
    out.push(`<b>Hız:</b> Sporcu “${escapeHtml(lb)}” bölümünde “${escapeHtml(la)}” bölümüne göre ${word}: ${f1(A.v, 2)} → ${f1(B.v, 2)} ${unit}/s (${sgn(dv)}${f1(dv)}%).`);
  }
  if (isFinite(dsr) && isFinite(dsl) && isFinite(dv) && Math.abs(dv) > 1) {
    // v = frekans × uzunluk → log katkıları
    const lsr = Math.log(B.rate / A.rate), lsl = Math.log(B.sl / A.sl), tot = lsr + lsl;
    const shSR = tot ? (lsr / tot) * 100 : NaN;
    out.push(`<b>Hızın bileşenleri</b> (hız = kulaç frekansı × kulaç uzunluğu): frekans ${sgn(dsr)}${f1(dsr)}%, kulaç uzunluğu ${sgn(dsl)}${f1(dsl)}%.${A.rateSrc || B.rateSrc ? ` Frekans otomatik taramadan (bölümün tamamı), kulaç uzunluğu bu frekans ve mesafe işaretlerinden gelen hızla hesaplandı.${isFinite(A.rateManual) && isFinite(B.rateManual) ? ` İşaretli döngülerden frekans ${f1(A.rateManual)} → ${f1(B.rateManual)}; bu döngüler bölümün yalnızca %${f1(A.cover, 0) === f1(B.cover, 0) ? f1(A.cover, 0) : `${f1(A.cover, 0)}–%${f1(B.cover, 0)}`}'ini kapsadığı için genel değerlendirmede tüm bölümün frekansı esas alındı.` : ''}` : ''}`);
    if (dv < 0) {
      if (dsl < 0 && dsr >= 0) out.push('Sporcu kulaç frekansını koruyup/artırırken her kulaçta daha az ilerlemiş. Bu, yorgunlukta sık görülen bir desen: kavrama ve itiş gücü azalınca kulaç uzunluğu kısalır, sporcu bunu daha sık kulaçla telafi etmeye çalışır.');
      else if (dsr < 0 && dsl >= 0) out.push('Yavaşlama esas olarak kulaç frekansındaki düşüşten kaynaklanıyor; kulaç uzunluğu korunmuş. Tempo düşmüş — kol toparlanmasının veya döngünün uzaması (yorgunluk ya da tempo stratejisi) olası nedenler.');
      else if (dsr < 0 && dsl < 0) out.push(`Hem frekans hem kulaç uzunluğu azalmış; düşüşün yaklaşık %${f1(Math.min(100, Math.max(0, shSR)), 0)}'i frekanstan, %${f1(Math.min(100, Math.max(0, 100 - shSR)), 0)}'i kulaç uzunluğundan geliyor. Genel bir yorgunluk tablosuyla uyumlu.`);
    }
  }
  // start (0 m) içeren bölüm: dalış/duvardan itilme hızı ve kulaç uzunluğunu şişirir
  const hasStart = g => (g.d.events || []).some(e => e.k === 'dist' && e.m === 0 && e.f >= g.f0 && e.f < g.f1);
  const startG = groups.filter(hasStart).map(g => g.label);
  if (startG.length) out.push(`<b>Dikkat:</b> “${startG.map(escapeHtml).join('”, “')}” startı (dalış veya duvardan itilme) içeriyor; bu bölümün hızı ve kulaç uzunluğu bu yüzden yüksek görünür. Bölümler arası tekniği karşılaştırırken <b>kulaç frekansını</b> esas al; hız farkının bir kısmı starttan gelir.`);
  const dsi = pctCh(A.si, B.si);
  if (isFinite(dsi) && Math.abs(dsi) > 3) out.push(`<b>Kulaç indeksi</b> ${sgn(dsi)}${f1(dsi)}% değişti (${f1(A.si, 2)} → ${f1(B.si, 2)}). Kulaç indeksi yüzme verimliliğinin göstergesidir; ${dsi < 0 ? 'azalması tekniğin/verimliliğin bozulduğunu düşündürür.' : 'artması verimliliğin iyileştiğini gösterir.'}`);
  if (isFinite(A.ivv) && isFinite(B.ivv) && Math.abs(B.ivv - A.ivv) > 1.5) out.push(`<b>Döngü içi hız dalgalanması (IVV)</b> %${f1(A.ivv)} → %${f1(B.ivv)}. ${B.ivv > A.ivv ? 'Artış, itici evreler arasında daha fazla hız kaybı olduğunu gösterir: kavrama gecikmesi, kollar arası koordinasyonun bozulması veya gövdenin daha fazla direnç oluşturması olası nedenler.' : 'Azalma daha akıcı ve sürekli bir itiş anlamına gelir.'}`);
  const WHY = {
    'Giriş–uzanma': [ 'Elin girişten sonra kavramaya geçmesi gecikmiş (daha uzun süzülme / gecikmiş kavrama).', 'Kavramaya daha hızlı geçilmiş.' ],
    'Çekiş': [ '', 'Çekiş evresi kısalmış — itici evre kısaldıysa her kulaçta üretilen itme azalmış olabilir.' ],
    'İtiş': [ 'İtiş evresi uzamış.', 'İtiş evresi kısalmış — kulacın sonu “kesilmiş” olabilir (yorgunlukta sık görülür).' ],
    'Toparlanma': [ 'Toparlanma evresi uzamış: kolun sudan çıkıp tekrar girmesi daha uzun sürüyor, tempo düşüşüyle uyumlu.', '' ],
    'Süzülme': [ 'Süzülme uzamış: tempo düşmüş. Süzülmede hız hızla azalıyorsa (yetersiz bacak itişi, kötü vücut hizası) bu yavaşlamaya katkı yapar.', 'Süzülme kısalmış: sporcu bacak itişinden gelen hızı kullanmadan bir sonraki çekişe erken geçiyor — yorgunlukta tempoyu artırarak hızı koruma çabasıyla uyumlu; kulaç uzunluğunu düşürür.' ],
    'Kol çekişi': [ 'Kol çekişi uzamış: kollar daha yavaş çekiyor (güç kaybı) ya da daha geniş/uzun bir çekiş yapılıyor.', 'Kol çekişi kısalmış: çekiş “kesilmiş” veya daha dar yapılıyor olabilir; kol itişinden gelen ilerleme azalabilir.' ],
    'Kol toparlanma': [ 'Kol toparlanması uzamış: eller göğüsten öne daha yavaş uzanıyor; bu sürede vücut önden direnç oluşturur.', '' ],
    'Bacak toparlanma': [ 'Bacak toparlanması uzamış: dizlerin/topukların öne gelmesi daha yavaş; bu evrede direnç artar ve hız düşer.', 'Bacak toparlanması hızlanmış.' ],
    'Bacak itişi': [ 'Bacak itişi evresi uzamış.', 'Bacak itişi kısalmış — itişin tamamlanmadan süzülmeye/çekişe geçiliyor olabilir.' ],
  };
  (groups[0].A.segs || SWIM_SEGMENTS).forEach(([nm], i) => {
    const a = A['ph' + i], b = B['ph' + i], da = A['pd' + i], db = B['pd' + i];
    if (!(isFinite(a) && isFinite(b))) return;
    const absCh = isFinite(da) && isFinite(db) ? db - da : NaN;
    const sameDur = isFinite(absCh) && Math.abs(absCh) < 0.03;
    if (sameDur && Math.abs(b - a) >= 3) {
      out.push(`<b>${nm} evresinin</b> süresi değişmedi (~${f1(da, 2)} s); döngünün diğer kısımları uzadığı/kısaldığı için oranı %${f1(a, 0)} → %${f1(b, 0)} oldu. Bu evre değişimin nedeni değil.`);
    } else if (Math.abs(b - a) >= 3 || (isFinite(absCh) && Math.abs(absCh) >= 0.05)) {
      const longer = isFinite(absCh) ? absCh > 0 : b > a;
      const why = (WHY[nm] || ['', ''])[longer ? 0 : 1];
      out.push(`<b>${nm} evresi</b> ${isFinite(absCh) ? `${f1(da, 2)} → ${f1(db, 2)} s, ` : ''}döngünün %${f1(a, 0)}'i → %${f1(b, 0)}'i (${longer ? 'uzadı' : 'kısaldı'}). ${why}`);
    }
  });
  if (isFinite(A.kicks) && isFinite(B.kicks) && Math.abs(B.kicks - A.kicks) >= 0.5) out.push(`<b>Bacak vuruşu:</b> döngü başına ${f1(A.kicks)} → ${f1(B.kicks)}. ${B.kicks < A.kicks ? 'Vuruş sayısının azalması bacak katkısının ve vücut pozisyonunun desteğinin azaldığını düşündürür; kalçanın düşmesi direnci artırabilir.' : 'Vuruş sayısı artmış.'}`);
  if (isFinite(A.breaths) && isFinite(B.breaths) && Math.abs(B.breaths - A.breaths) >= 0.15) out.push(`<b>Nefes:</b> döngü başına ${f1(A.breaths, 2)} → ${f1(B.breaths, 2)}. ${B.breaths > A.breaths ? 'Daha sık nefes, yorgunluk/oksijen ihtiyacı arttığını gösterir; her nefes baş hareketiyle gövde hizasını bozup hızı düşürebilir.' : ''}`);
  const ang = (nm, k) => [A[`a:${nm}:${k}`], B[`a:${nm}:${k}`]];
  const [ea, eb] = ang('Dirsek', 'pull');
  if (isFinite(ea) && isFinite(eb) && Math.abs(eb - ea) >= 5) out.push(`<b>Dirsek açısı (çekişte):</b> ${f1(ea, 0)}° → ${f1(eb, 0)}°. ${eb > ea ? 'Dirsek daha açık (kol daha düz) çekilmiş: “yüksek dirsek” pozisyonu kaybolmuş olabilir; bu, suyu geriye itme etkinliğini ve kulaç uzunluğunu azaltır.' : 'Dirsek daha bükük çekilmiş.'}`);
  const [ta, tb] = ang('Gövde eğimi', 'mean');
  if (isFinite(ta) && isFinite(tb) && Math.abs(tb - ta) >= 2) out.push(`<b>Gövde eğimi:</b> ${f1(ta)}° → ${f1(tb)}°. ${Math.abs(tb) > Math.abs(ta) ? 'Gövde yataydan daha fazla sapmış (genellikle kalçanın düşmesi); önden gelen direnç artar ve bu yavaşlamaya katkı yapabilir.' : 'Gövde daha yatay — direnç azalmış.'}`);
  const [ka, kb] = ang('Diz', 'min');
  if (isFinite(ka) && isFinite(kb) && Math.abs(kb - ka) >= 6) out.push(`<b>Diz açısı (en çok bükülme):</b> ${f1(ka, 0)}° → ${f1(kb, 0)}°. ${kb < ka ? 'Diz daha fazla bükülüyor: vuruş kalçadan değil dizden yapılmaya başlamış olabilir, bu da direnci artırır.' : 'Diz daha az bükülüyor.'}`);
  if (out.length <= 2) out.push('Diğer ölçütlerde belirgin bir değişim yok (eşikler: faz ±3 puan, açı ±5°, IVV ±1,5 puan).');
  out.push('<span class="muted">Not: Yorumlar ölçülen değişimlere dayalı olası açıklamalardır; kesin neden için sporcu, antrenör gözlemi ve tekrar testleriyle birlikte değerlendirilmelidir. Kare hızı ve kalibrasyon doğruluğu sonuçları etkiler.</span>');
  return out;
}

function openSwimCompare(app, pl) {
  const body = el('div', 'kin');
  const dual = app.players.filter(p => p.loaded && p.drawings.some(x => x.type === 'stroke' && (x.events || []).length)).length >= 2;
  body.innerHTML = `
    <div class="kin-side">
      <label>Karşılaştırma<select class="c-mode"><option value="laps">Bölümler (8 tuşu ile işaretlenen)</option><option value="videos" ${dual ? '' : 'disabled'}>İki video (çift ekran)</option></select></label>
      <label class="chk"><input type="checkbox" class="c-filt" checked> Butterworth filtresi (6 Hz)</label>
      <label class="chk"><input type="checkbox" class="c-ang" checked> Eklem açılarını göster</label>
      <div class="kin-btns"><button class="btn" data-k="xlsx">Excel'e aktar (.xlsx)</button><button class="btn" data-k="copy">Yorumu kopyala</button></div>
      <p class="muted small">Bölümler: kulaç işaretleyicide <kbd>8</kbd> ile her bölümün (ör. 2. 50 m) başladığı kareyi işaretle. Aynı karede bir anahtar karenin başlığı varsa bölüm adı olarak kullanılır.<br><br>Eklem açıları için <b>Yüzücü modeli</b> (I) eklemlere oturtulup <i>Noktaları takip et</i> ile takip edilmiş olmalı.</p>
    </div>
    <div class="kin-main" style="overflow:auto">
      <div class="cmp-table kin-table" style="flex:none;max-height:none"></div>
      <div class="cmp-text"></div>
    </div>`;
  app.modal('Yüzme karşılaştırma', body, [{ label: 'Kapat', value: null }], { wide: true });
  const $s = c => $(c, body);
  if (dual && !pl.drawings.some(x => x.type === 'stroke' && (x.events || []).some(e => e.k === 'lap'))) $s('.c-mode').value = 'videos';
  let last = null;
  const run = () => {
    const filt = { on: $s('.c-filt').checked, fc: app.settings.filterFc || 6 };
    const groups = swimGroups(app, pl, $s('.c-mode').value, filt);
    if (!groups.length) { $s('.cmp-table').innerHTML = '<div class="empty">Kulaç olayı bulunamadı. Önce kulaç işaretleyiciyle (X) en az iki “Giriş” (1) işaretle.</div>'; $s('.cmp-text').innerHTML = ''; return; }
    const unit = groups[0].A.unit;
    const ms = groups.map(swimGroupMetrics);
    let rows = swimMetricRows(unit, groups[0].A.segs).filter(([k]) => ms.some(m => isFinite(m[k])));
    if (!$s('.c-ang').checked) rows = rows.filter(([k]) => !k.startsWith('a:'));
    const two = groups.length >= 2;
    $s('.cmp-table').innerHTML = `<table><thead><tr><th style="text-align:left">Ölçüt</th>${groups.map(g => `<th>${escapeHtml(g.label)}</th>`).join('')}${two ? '<th>Değişim</th>' : ''}</tr></thead><tbody>
      ${rows.map(([k, nm, u, dc]) => {
        const a = ms[0][k], b = ms[ms.length - 1][k];
        const isAng = k.startsWith('a:') || k.startsWith('ph');
        const ch = isAng ? b - a : pctCh(a, b);
        const chTxt = two && isFinite(ch) ? `${sgn(ch)}${fmtNum(ch, 1)}${isAng ? (k.startsWith('ph') ? ' puan' : '°') : '%'}` : '';
        const bad = two && isFinite(ch) && ((k === 'v' || k === 'sl' || k === 'si') && ch < -2);
        return `<tr><td style="text-align:left">${nm}${u ? ` <span class="muted">(${u})</span>` : ''}</td>${ms.map(m => `<td>${fmtNum(m[k], dc)}</td>`).join('')}${two ? `<td style="color:${bad ? '#ff6961' : 'inherit'}">${chTxt}</td>` : ''}</tr>`;
      }).join('')}</tbody></table>`;
    const txt = swimInterpret(groups, ms, unit);
    $s('.cmp-text').innerHTML = `<h4 style="margin:14px 0 6px">Otomatik yorum</h4><ul class="cmp-list">${txt.map(t => `<li>${t}</li>`).join('')}</ul>`;
    last = { groups, ms, rows, txt, unit };
  };
  body.addEventListener('change', run);
  body.addEventListener('click', async e => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k || !last) return;
    const plain = last.txt.map(t => '• ' + t.replace(/<[^>]+>/g, '')).join('\n');
    if (k === 'copy') { try { await navigator.clipboard.writeText(plain); app.toast('Yorum panoya kopyalandı'); } catch (err) { app.toast('Kopyalanamadı'); } }
    if (k === 'xlsx') {
      const r = v => (isFinite(v) ? +(+v).toFixed(3) : null);
      const tbl = [['Ölçüt', 'Birim', ...last.groups.map(g => g.label), 'Değişim (son − ilk)'],
        ...last.rows.map(([key, nm, u]) => { const a = last.ms[0][key], b = last.ms[last.ms.length - 1][key]; const isAng = key.startsWith('a:') || key.startsWith('ph'); return [nm, u, ...last.ms.map(m => r(m[key])), last.groups.length > 1 ? r(isAng ? b - a : pctCh(a, b)) : null]; })];
      const sheets = [{ name: 'Karşılaştırma', rows: tbl }, { name: 'Yorum', rows: plain.split('\n').map(l => [l]) }];
      last.groups.forEach(g => sheets.push({ name: g.label, rows: [['Döngü', 'Kol', 'Başlangıç', 'Bitiş', 'Süre (s)', 'Frekans', 'Kulaç uz.', 'Hız', 'IVV', 'Vuruş', 'Nefes'], ...g.cyc.map(c => [c.n, c.s === 'L' ? 'Sol' : 'Sağ', c.f0, c.f1, r(c.dur), r(c.rate), r(c.sl), r(c.v), r(c.ivv), c.kicks, c.breaths])] }));
      download(xlsxBlob(sheets), `${baseName(pl.file?.name)}_yuzme_karsilastirma.xlsx`);
    }
  });
  run();
}

/* ---------------- Otomatik kulaç frekansı (hareketli kamerada da çalışır) ----------------
   Video hızlandırılmış oynatılırken her karede "su rengi olmayan" (ten, mayo) piksel sayısı ölçülür.
   Kol ve bacaklar her döngüde açılıp kapandığı için bu sayı döngü süresiyle salınır; 6 s'lik
   pencerelerde otokorelasyonun ilk belirgin tepesi döngü süresini verir. */
function swimFeature(d8) {
  let s = 0;
  for (let i = 0; i < d8.length; i += 4) { const r = d8[i], g = d8[i + 1], b = d8[i + 2]; if (r > 120 && r > b - 5 && r > g - 5 && g > 70) s++; }
  return s;
}
async function autoStrokeScan(app, pl, roi) {
  const R = roi || [0, 0, 1, 1]; // [x0, y0, x1, y1] oranları: çok kameralı/karma kadrajlarda yalnız yüzücünün göründüğü bölge
  const t0 = pl.zone[0] / pl.fps, t1 = pl.zone[1] / pl.fps;
  const prog = app.progress('Kulaç frekansı taranıyor…');
  const W = 240, H = 135;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.className = 'hidden-video'; v.src = pl.url;
  document.body.appendChild(v);
  const out = [];
  try {
    await new Promise((res, rej) => { v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', rej, { once: true }); });
    v.currentTime = t0;
    await new Promise(r => v.addEventListener('seeked', r, { once: true }));
    if ('requestVideoFrameCallback' in v) {
      await new Promise(res => {
        const cb = (now, meta) => {
          if (prog.cancelled || meta.mediaTime >= t1 || v.ended) { v.pause(); res(); return; }
          x.drawImage(v, R[0] * v.videoWidth, R[1] * v.videoHeight, (R[2] - R[0]) * v.videoWidth, (R[3] - R[1]) * v.videoHeight, 0, 0, W, H);
          out.push([meta.mediaTime, swimFeature(x.getImageData(0, 0, W, H).data)]);
          prog.set((meta.mediaTime - t0) / (t1 - t0), `${fmtNum(meta.mediaTime, 1)} / ${fmtNum(t1, 1)} s`);
          v.requestVideoFrameCallback(cb);
        };
        v.requestVideoFrameCallback(cb);
        v.addEventListener('ended', res, { once: true });
        v.playbackRate = 2;
        v.play().catch(res);
      });
    }
    // Hızlı oynatma çalışmadıysa veya boşluk kaldıysa: kare kare (yavaş ama kesin)
    const gaps = [];
    for (let i = 1; i < out.length; i++) if (out[i][0] - out[i - 1][0] > 0.3) gaps.push([out[i - 1][0], out[i][0]]);
    if (!out.length) gaps.push([t0, t1]);
    for (const [a, b] of gaps) {
      for (let t = a + 0.05; t < b && !prog.cancelled; t += 0.05) {
        v.currentTime = t;
        await new Promise(r => v.addEventListener('seeked', r, { once: true }));
        x.drawImage(v, R[0] * v.videoWidth, R[1] * v.videoHeight, (R[2] - R[0]) * v.videoWidth, (R[3] - R[1]) * v.videoHeight, 0, 0, W, H);
        out.push([t, swimFeature(x.getImageData(0, 0, W, H).data)]);
        prog.set((t - t0) / (t1 - t0), `boşluk dolduruluyor: ${fmtNum(t, 1)} s`);
      }
    }
  } finally {
    // çözücüyü hemen serbest bırak (yalnızca remove() yetmez; 4K HEVC çözücüleri sınırlıdır)
    v.pause(); v.removeAttribute('src'); v.load(); v.remove(); prog.close();
  }
  if (prog.cancelled) return null;
  out.sort((a, b) => a[0] - b[0]);
  const res = autoStrokeWindows(out, t0, t1, 6, 3, pl.strokeDrawing(false)?.style || app.settings.swimStyle);
  // ham örnekler projede saklanır: algoritma geliştiğinde video yeniden taranmadan yeniden hesaplanabilir
  res.samples = out.map(o => [Math.round(o[0] * 1000) / 1000, o[1]]);
  res.t0 = t0; res.t1 = t1; res.roi = R;
  return res;
}
function autoStrokeWindows(samples, t0, t1, winLen = 6, step = 3, style = 'breast') {
  const alt = style === 'free' || style === 'back';
  const dt = 0.05, g = [];
  let j = 0;
  for (let t = t0; t <= t1 + 1e-9; t += dt) {
    while (j < samples.length - 2 && samples[j + 1][0] < t) j++;
    const a = samples[j], b = samples[j + 1] || a;
    g.push(t <= a[0] || b[0] === a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]));
  }
  // yavaş değişimleri (kamera hareketi, kadraj) çıkarılmış sinyal: ham sinyalin başarısız olduğu pencerelerde yedek
  const k = Math.round(1.25 / dt), gd = g.map((q, i) => { let sm = 0, n = 0; for (let p = i - k; p <= i + k; p++) if (p >= 0 && p < g.length) { sm += g[p]; n++; } return q - sm / n; });
  const period = (arr, a, b) => {
    const z0 = arr.slice(a, b), m = z0.reduce((p, q) => p + q, 0) / z0.length, z = z0.map(q => q - m);
    const lo = Math.round(0.5 / dt), hi = Math.round(2.8 / dt), ac = [];
    for (let lag = lo; lag <= hi; lag++) { let A = 0, B = 0; for (let i = 0; i + lag < z.length; i++) { A += z[i] * z[i + lag]; B += z[i] * z[i]; } ac.push(B ? A / B : 0); }
    const peaks = [];
    for (let i = 1; i < ac.length - 1; i++) if (ac[i] > ac[i - 1] && ac[i] >= ac[i + 1] && ac[i] > 0.15) {
      const d = ac[i - 1] - 2 * ac[i] + ac[i + 1];
      peaks.push([(lo + i + (d < 0 ? (0.5 * (ac[i - 1] - ac[i + 1])) / d : 0)) * dt, ac[i]]);
    }
    // döngü 0,8–2,2 s aralığında aranır; serbest/sırtüstünde tek kol kulacı (yarım döngü) ilk tepe olabilir:
    // tepe < 1 s ve iki katında da tepe varsa iki katını al
    let pk = peaks.find(q => q[0] >= 0.8 && q[0] <= 2.2);
    if (pk && alt && pk[0] < 1.0) { const dbl = peaks.find(q => Math.abs(q[0] / (2 * pk[0]) - 1) < 0.15); if (dbl) pk = dbl; }
    if (!pk && alt) { const half = peaks.find(q => q[0] >= 0.5 && q[0] < 0.8); if (half) { const dbl = peaks.find(q => Math.abs(q[0] / (2 * half[0]) - 1) < 0.15); if (dbl) pk = dbl; } }
    return pk ? [pk[0], pk[1]] : [null, null];
  };
  const win = [];
  for (let ts = t0; ts + winLen <= t1 + 1e-9; ts += step) {
    const a = Math.round((ts - t0) / dt), b = Math.round((ts + winLen - t0) / dt);
    let [per, r] = period(g, a, b), note = '';
    if (!per || r < 0.35) { const [p2, r2] = period(gd, a, b); if (p2 && r2 > (r || 0)) { per = p2; r = r2; note = 'yumuşatılmış'; } }
    win.push([+(ts + winLen / 2).toFixed(2), per && +per.toFixed(3), r && +r.toFixed(2), 0, '', note]);
  }
  // eleme: zayıf sinyal, kapsam dışı, komşu pencerelerin ortancasından %15+ sapma (alt/üst harmonik)
  // güçlü pencerelerin ortancası; zayıf (0,18–0,35) pencere bununla %10 içinde uyuşuyorsa kabul (uzlaşma)
  const strong = win.filter(w => w[1] && w[2] >= 0.35).map(w => w[1]).sort((p, q) => p - q);
  const medS = strong.length ? strong[strong.length >> 1] : NaN;
  win.forEach(w => {
    if (!w[1]) w[4] = 'sinyal yok';
    else if (w[2] < 0.35) {
      const nb = win.filter(q => q !== w && q[1] && q[2] >= 0.35 && Math.abs(q[0] - w[0]) <= 12).map(q => q[1]).sort((p, q) => p - q);
      const ref = nb.length >= 2 ? nb[nb.length >> 1] : medS;
      if (w[2] >= 0.18 && isFinite(ref) && Math.abs(w[1] / ref - 1) <= 0.10) w[5] = (w[5] ? w[5] + ', ' : '') + 'uzlaşma'; else w[4] = 'zayıf sinyal';
    }
  });
  win.forEach((w, i) => {
    if (w[4]) return;
    const nb = win.slice(Math.max(0, i - 3), i + 4).filter((q, k) => q !== w && !q[4]).map(q => q[1]).sort((p, q) => p - q);
    const med = nb.length >= 2 ? nb[nb.length >> 1] : medS; // komşu azsa (start, dönüş) genel ortancaya göre
    if (isFinite(med) && Math.abs(w[1] / med - 1) > 0.15) w[4] = nb.length >= 2 ? 'komşulardan sapma' : 'genel ortancadan sapma';
  });
  win.forEach(w => { w[3] = w[4] ? 0 : 1; if (w[3] && w[5]) w[4] = w[5]; w.length = 5; });
  return { win, at: new Date().toISOString() };
}
/* [t0, t1] (s) aralığındaki kullanılabilir pencerelerin ortalama frekansı */
function autoRate(auto, t0, t1, excl) {
  if (!auto) return { rate: NaN, n: 0 };
  const ws = auto.win.filter(w => w[3] && w[0] - 3 >= t0 && w[0] + 3 <= t1 && !(excl && excl(w[0])));
  return { rate: ws.length ? meanOf(ws.map(w => 60 / w[1])) : NaN, n: ws.length };
}


/* Kadrajda bir dikdörtgen bölge seçtirir (önizlemeli). Dönüş: [x0, y0, x1, y1] (0–1 oranı) veya null (iptal). */
async function pickRegion(app, pl, title, init = [0, 0, 1, 1]) {
  const body = el('div', 'kin');
  body.innerHTML = `<div class="kin-side"><p class="muted small">Yüzücünün (ve gerekirse ipin) göründüğü bölgeyi seç. Birden çok kameralı, yan panelli veya yazı bindirmeli videolarda sadece yüzücü bölgesini seçmek taramayı düzeltir. Tüm kadraj için 0/0/100/100 bırak.</p>
    <div class="row">Sol <input type="number" class="rx0" min="0" max="95" value="${Math.round(init[0] * 100)}" style="width:60px"> % &nbsp; Sağ <input type="number" class="rx1" min="5" max="100" value="${Math.round(init[2] * 100)}" style="width:60px"> %</div>
    <div class="row">Üst <input type="number" class="ry0" min="0" max="95" value="${Math.round(init[1] * 100)}" style="width:60px"> % &nbsp; Alt <input type="number" class="ry1" min="5" max="100" value="${Math.round(init[3] * 100)}" style="width:60px"> %</div></div>
    <div class="kin-main"><canvas class="roi-prev" style="width:100%;max-width:560px;border-radius:6px"></canvas></div>`;
  const cv = $('.roi-prev', body), cx = cv.getContext('2d'), img = document.createElement('canvas');
  const val = () => { const g = c => Math.min(100, Math.max(0, +$(c, body).value || 0)) / 100; let r = [g('.rx0'), g('.ry0'), g('.rx1'), g('.ry1')]; if (r[2] - r[0] < 0.05) r[2] = Math.min(1, r[0] + 0.05); if (r[3] - r[1] < 0.05) r[3] = Math.min(1, r[1] + 0.05); return r; };
  const draw = () => {
    cv.width = img.width || 560; cv.height = img.height || 315; if (img.width) cx.drawImage(img, 0, 0);
    const r = val(); cx.fillStyle = 'rgba(255,214,10,.18)'; cx.fillRect(r[0] * cv.width, r[1] * cv.height, (r[2] - r[0]) * cv.width, (r[3] - r[1]) * cv.height);
    cx.strokeStyle = '#ffd60a'; cx.lineWidth = 2; cx.strokeRect(r[0] * cv.width, r[1] * cv.height, (r[2] - r[0]) * cv.width, (r[3] - r[1]) * cv.height);
  };
  (async () => {
    const v = document.createElement('video'); v.muted = true; v.className = 'hidden-video'; v.src = pl.url; document.body.appendChild(v);
    try {
      await new Promise((res, rej) => { v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', rej, { once: true }); });
      v.currentTime = Math.max(0, (pl.frame + 0.5) / pl.fps); await new Promise(r => v.addEventListener('seeked', r, { once: true }));
      img.width = 560; img.height = Math.round(560 * pl.vh / pl.vw); img.getContext('2d').drawImage(v, 0, 0, img.width, img.height); draw();
    } finally { v.removeAttribute('src'); v.load(); v.remove(); }
  })().catch(() => { });
  draw();
  $$('input', body).forEach(i => i.addEventListener('input', draw));
  const ok = await app.modal(title, body, [{ label: 'İptal', value: false }, { label: 'Tara', value: true, primary: true }], { wide: true });
  return ok ? val() : null;
}
function openAutoStroke(app, pl) {
  const d = pl.strokeDrawing(true);
  const show = () => {
    const A = d.auto;
    const fps = pl.fps;
    const laps = (d.events || []).filter(e => e.k === 'lap').map(e => e.f / fps).sort((a, b) => a - b);
    const bounds = laps.length ? (laps[0] > 0.5 ? [0, ...laps] : laps) : [0];
    const near = t => laps.some(l => Math.abs(t - l) < 4.5); // dönüş çevresi
    const rows = bounds.map((b0, i) => {
      const b1 = i + 1 < bounds.length ? bounds[i + 1] : pl.frameCount / fps;
      const kf = pl.keyframes.find(k => Math.abs(k.f / fps - b0) < 0.05 && k.title);
      const R = autoRate(A, b0, b1, near);
      return { label: kf ? kf.title : (laps.length ? `${i + 1}. bölüm` : 'Tüm video'), b0, b1, ...R };
    });
    const used = A.win.filter(w => w[3]);
    const body = el('div', 'kin');
    body.innerHTML = `<div class="kin-side">
        <div class="kin-stats">${rows.map(r => `<div class="stat"><span>${escapeHtml(r.label)}</span><b>${fmtNum(r.rate, 1)}</b><span>döngü/dk · ${r.n} pencere</span></div>`).join('')}</div>
        <p class="muted small">${used.length}/${A.win.length} pencere kullanıldı. Elenenler: zayıf sinyal, sinyal yok veya komşularından %15'ten fazla sapan (yarım/çift periyot hatası). Bölümler <kbd>8</kbd> (bölüm başı) işaretlerinden; dönüşün ±4,5 s çevresi hariç.</p>
        <p class="muted small">Bu değerler Yüzme karşılaştırmasında, bir bölümde 3'ten az döngü el ile işaretlendiğinde otomatik kullanılır.</p>
        <div class="kin-btns">${A.samples ? '<button class="btn" data-k="recalc" title="Kayıtlı tarama örneklerinden güncel algoritma ve stille yeniden hesapla">Yeniden hesapla (taramasız)</button>' : ''}<button class="btn" data-k="rescan">Yeniden tara</button><button class="btn" data-k="xlsx">Excel'e aktar</button></div></div>
      <div class="kin-main"><canvas class="kin-chart"></canvas><div class="kin-table"></div></div>`;
    app.modal('Otomatik kulaç frekansı', body, [{ label: 'Kapat', value: null }], { wide: true });
    const cv = $('.kin-chart', body);
    const drawIt = () => drawChart(cv, {
      x: used.map(w => w[0]), series: [{ y: used.map(w => 60 / w[1]), color: SWIM_PHASE.entry.c }],
      xLabel: 'Video zamanı (s)', yLabel: 'Kulaç frekansı (döngü/dk)',
      vlines: laps.map(t => ({ x: t, color: SWIM_PHASE.lap.c, w: 2 })),
    });
    drawIt();
    const ro = new ResizeObserver(drawIt); ro.observe(cv);
    $('.kin-table', body).innerHTML = `<table><thead><tr><th>Pencere ortası (s)</th><th>Döngü süresi (s)</th><th>Frekans (döngü/dk)</th><th>r</th><th>Durum</th></tr></thead><tbody>${A.win.map(w => `<tr data-f="${Math.round(w[0] * fps)}"${w[3] ? '' : ' class="muted"'}><td>${fmtNum(w[0], 1)}</td><td>${fmtNum(w[1], 3)}</td><td>${w[1] ? fmtNum(60 / w[1], 1) : '–'}</td><td>${fmtNum(w[2], 2)}</td><td>${w[3] ? 'kullanıldı' : escapeHtml(w[4])}</td></tr>`).join('')}</tbody></table>`;
    body.addEventListener('click', async e => {
      const f = e.target.closest('[data-f]');
      if (f) { pl.pause(); pl.seek(+f.dataset.f); return; }
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (k === 'rescan') { ro.disconnect(); $('#modal-root [data-close]')?.click(); run(); }
      if (k === 'recalc') {
        ro.disconnect(); $('#modal-root [data-close]')?.click();
        pl.pushUndo();
        d.auto = { ...autoStrokeWindows(A.samples, A.t0 ?? 0, A.t1 ?? pl.frameCount / pl.fps, 6, 3, d.style), samples: A.samples, t0: A.t0, t1: A.t1 };
        pl.changed(); show();
      }
      if (k === 'xlsx') download(xlsxBlob([
        { name: 'Bölümler', rows: [['Bölüm', 'Başlangıç (s)', 'Bitiş (s)', 'Frekans (döngü/dk)', 'Pencere'], ...rows.map(r => [r.label, +r.b0.toFixed(2), +r.b1.toFixed(2), isFinite(r.rate) ? +r.rate.toFixed(2) : null, r.n])] },
        { name: 'Pencereler', rows: [['Pencere ortası (s)', 'Döngü süresi (s)', 'Frekans (döngü/dk)', 'Otokorelasyon r', 'Kullanıldı', 'Neden'], ...A.win.map(w => [w[0], w[1], w[1] ? +(60 / w[1]).toFixed(2) : null, w[2], w[3] ? 'evet' : 'hayır', w[4]])] },
      ]), `${baseName(pl.file?.name)}_otomatik_frekans.xlsx`);
    });
  };
  const run = async () => {
    pl.pause();
    const roi = await pickRegion(app, pl, 'Kulaç taraması: bölge seçimi', d.auto?.roi || [0, 0, 1, 1]);
    if (!roi) return;
    const res = await autoStrokeScan(app, pl, roi);
    if (!res) return;
    pl.pushUndo();
    d.auto = res;
    pl.changed();
    show();
  };
  if (d.auto && d.auto.win && d.auto.win.length) show(); else run();
}

/* ---------------- Yarış özeti (müsabaka analizi formatı) ----------------
   Kulaç (stroke): serbest/sırtüstünde her kol çekişi, kurbağalama/kelebekte her döngü.
   DPS = hız ÷ (kulaç/dk ÷ 60); SI (verimlilik indeksi) = ortalama hız × DPS.
   Verimlilik puanı (5 m'lik bölümlerden): temiz yüzme ortalama hızı × hız koruma oranı;
   temiz yüzme = start ve dönüşlerden sonraki ilk 15 m hariç bölümler; koruma = son 5 m hızı ÷ (15–20 m) hızı. */
function raceSummary(pl, d) {
  const fps = pl.fps, alt = d.style === 'free' || d.style === 'back', mult = alt ? 2 : 1;
  const marks = (d.events || []).filter(e => e.k === 'dist' && isFinite(e.m)).sort((a, b) => a.f - b.f);
  if (marks.length < 2) return null;
  const t = e => e.f / fps;
  const first = marks[0], last = marks[marks.length - 1];
  const total = last.m - first.m, time = t(last) - t(first);
  const laps = (d.events || []).filter(e => e.k === 'lap').map(e => e.f / fps);
  const near = x => laps.some(l => l > 0.5 && Math.abs(x - l) < 4.5);
  const seg = (a, b) => {
    const dt = t(b) - t(a), v = (b.m - a.m) / dt;
    const R = autoRate(d.auto, t(a), t(b), near);
    const spm = R.rate * mult; // kulaç/dk
    return { m0: a.m, m1: b.m, t0: t(a) - t(first), t1: t(b) - t(first), dt, v, spm, strokes: spm * dt / 60, dps: spm > 0 ? v / (spm / 60) : NaN };
  };
  const fifty = marks.filter(e => e.m % 50 === 0);
  const splits50 = []; for (let i = 1; i < fifty.length; i++) splits50.push(seg(fifty[i - 1], fifty[i]));
  const all = seg(first, last);
  const drop = splits50.length >= 2 ? ((splits50[1].dt - splits50[0].dt) / splits50[0].dt) * 100 : NaN;
  // 5 m tablosu: ardışık işaretler 5 m arayla ise
  const five = [];
  for (let i = 1; i < marks.length; i++) if (Math.abs(marks[i].m - marks[i - 1].m - 5) < 1e-6) five.push({ m0: marks[i - 1].m, m1: marks[i].m, cum: t(marks[i]) - t(first), dt: t(marks[i]) - t(marks[i - 1]), v: 5 / (t(marks[i]) - t(marks[i - 1])) });
  let score = null;
  const v1520 = five.find(s => s.m0 === first.m + 15), vLast = five.find(s => s.m1 === last.m);
  const clean = five.filter(s => { const r = (s.m0 - first.m) % 50; return r >= 15; });
  if (v1520 && vLast && clean.length >= 4) {
    const cleanV = meanOf(clean.map(s => s.v)), keep = (vLast.v / v1520.v) * 100;
    score = { cleanV, keep, score: (cleanV * keep) / 100, n: clean.length };
  }
  return { total, time, v: all.v, spm: all.spm, strokes: all.strokes, dps: all.dps, si: all.v * all.dps, drop, splits50, five, score, mult };
}
function raceSheets(pl, d) {
  const R = raceSummary(pl, d);
  if (!R) return [];
  const r = (v, k = 3) => (isFinite(v) ? +(+v).toFixed(k) : null);
  const unit = d.style === 'breast' || d.style === 'fly' ? 'döngü' : 'kol çekişi';
  const rows = [
    [`Yarış özeti — ${fmtNum(R.total, 0)} m`], [`Kulaç = ${unit}. DPS = hız ÷ (kulaç/dk ÷ 60). SI = ortalama hız × DPS. Kulaç frekansı otomatik taramadan.`], [],
    ['Ölçüt', 'Değer', 'Birim'],
    ['Toplam mesafe', R.total, 'm'], ['Toplam süre', r(R.time, 2), 's'], ['Ortalama hız', r(R.v), 'm/s'],
    ['Kulaç frekansı (SR)', r(R.spm, 1), 'kulaç/dk'], ['Tahmini toplam kulaç', r(R.strokes, 0), ''], ['DPS', r(R.dps), 'm/kulaç'],
    ['Verimlilik indeksi (SI = hız × DPS)', r(R.si), 'm²/s'], ['Hız düşüşü (2. 50 m süresi vs 1. 50 m)', r(R.drop, 1), '%'], [],
    ['50 m ara zamanları'], ['Bölüm', 'Süre (s)', 'Toplam (s)', 'Hız (m/s)', 'SR (kulaç/dk)', 'Tahmini kulaç', 'DPS (m/kulaç)', 'SI (m²/s)'],
    ...R.splits50.map(s => [`${s.m0}–${s.m1} m`, r(s.dt, 2), r(s.t1, 2), r(s.v), r(s.spm, 1), r(s.strokes, 0), r(s.dps), r(s.v * s.dps)]),
  ];
  if (R.five.length) {
    rows.push([], ['5 m ara zamanları'], ['Bölüm', 'Geçiş (s)', 'Bölüm süresi (s)', 'Hız (m/s)'], ...R.five.map(s => [`${s.m0}–${s.m1} m`, r(s.cum, 2), r(s.dt, 2), r(s.v)]));
    if (R.score) rows.push([], ['Verimlilik puanı (5 m hızlarına göre)'], ['Temiz yüzme ortalama hızı (m/s)', r(R.score.cleanV)], ['Hız koruma oranı (%)', r(R.score.keep, 1)], ['VERİMLİLİK PUANI', r(R.score.score)]);
    else rows.push([], ['Verimlilik puanı için 15–20 m ve son 5 m dahil 5 m işaretleri gerekli.']);
  } else rows.push([], ['5 m ara zamanları yok: her 5 m geçişi 9 ile işaretlenirse 5 m tablosu ve verimlilik puanı hesaplanır.']);
  return [{ name: 'Yarış özeti', rows }];
}

/* ---------- Hareketli kamerada ip kayması → 5 m ara zamanları ----------
   Kamera yüzücüyü izliyorsa yüzücü noktası izlenemez. Bunun yerine yüzeydeki kulvar ipinin desenindeki (şamandıralar)
   kare başına yatay kayma ölçülür; bilinen iki geçiş (ör. 5 m ve 45 m: kırmızı ip bölgesinin sınırı) arasındaki
   toplam kayma bilinen mesafeye (40 m) bölünerek piksel→metre ölçeği bulunur. Doğrulandı: 854×480 su altı videosu. */
/* a, b: ardışık iki karenin ip bandı sütun profilleri (aynı uzunlukta). Dönüş: {s: piksel kayma (alt-piksel; desen sağa kayıyorsa +), r: benzerlik} */
function ropeShift(a, b, maxShift = 30, margin = 40) {
  const n = a.length, mean = p => p.reduce((x, y) => x + y, 0) / p.length;
  const ma = mean(a), mb = mean(b), A = a.map(v => v - ma), B = b.map(v => v - mb), sc = [];
  let best = -2, bs = 0;
  for (let s = -maxShift; s <= maxShift; s++) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = margin; i < n - margin; i++) { const j = i + s; if (j < 0 || j >= n) continue; ab += A[i] * B[j]; aa += A[i] * A[i]; bb += B[j] * B[j]; }
    const r = ab / Math.sqrt(aa * bb + 1e-9); sc.push(r);
    if (r > best) { best = r; bs = s; }
  }
  let sub = bs; const k = bs + maxShift;
  if (k > 0 && k < sc.length - 1) { const y0 = sc[k - 1], y1 = sc[k], y2 = sc[k + 1], d = y0 - 2 * y1 + y2; if (d < 0) sub = bs + (0.5 * (y0 - y2)) / d; }
  return { s: sub, r: best };
}
/* shifts[f] = f. kareye gelen kayma (piksel, tek yön pozitif). f0/f1: bilinen m0/m1 mesafe geçiş kareleri.
   Dönüş: { k: m/px, splits:[{m0,m1,t0,t1,dt,v}] } — zamanlar saniye (kare/fps). */
function ropeSplits(shifts, fps, f0, f1, m0, m1, step = 5) {
  let S = 0; for (let f = f0 + 1; f <= f1; f++) S += shifts[f];
  if (!(S > 0)) return null;
  const k = (m1 - m0) / S, cross = [{ m: m0, t: f0 / fps }];
  let cum = 0, next = m0 + step;
  for (let f = f0 + 1; f <= f1; f++) {
    const dm = shifts[f] * k, c0 = cum; cum += dm;
    while (m0 + cum >= next - 1e-9 && next <= m1 + 1e-9) { cross.push({ m: next, t: (f - 1 + (next - m0 - c0) / dm) / fps }); next += step; }
  }
  const splits = cross.slice(1).map((c, i) => ({ m0: cross[i].m, m1: c.m, t0: cross[i].t, t1: c.t, dt: c.t - cross[i].t, v: (c.m - cross[i].m) / (c.t - cross[i].t) }));
  return { k, splits };
}

/* ---------------- Hareketli kamera: ip kaymasından 5 m ara zamanları (arayüz) ----------------
   Gerekli: kulaç işaretleyicide en az iki mesafe işareti (9 tuşu): başın bilinen iki noktayı (ör. kırmızı ip
   bölgesinin sınırı = 5 m ve 45 m) geçtiği kareler. Aradaki mesafe ölçeği verir. */
async function ropeScan(app, pl, f0, f1, y0, y1) {
  const W = 427, H = Math.max(2, Math.round(W * pl.vh / pl.vw)), r0 = Math.max(0, Math.floor(y0 * H)), r1 = Math.min(H, Math.max(r0 + 2, Math.ceil(y1 * H)));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.className = 'hidden-video'; v.src = pl.url; document.body.appendChild(v);
  const prog = app.progress('İp kayması ölçülüyor…');
  const shifts = new Array(f1 + 1).fill(0), rr = new Array(f1 + 1).fill(NaN);
  try {
    await new Promise((res, rej) => { v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', rej, { once: true }); });
    let prev = null;
    for (let f = f0; f <= f1 && !prog.cancelled; f++) {
      v.currentTime = (f + 0.5) / pl.fps;
      await new Promise(r => v.addEventListener('seeked', r, { once: true }));
      x.drawImage(v, 0, 0, W, H);
      const d8 = x.getImageData(0, r0, W, r1 - r0).data, p = new Array(W).fill(0);
      for (let yy = 0; yy < r1 - r0; yy++) for (let xx = 0; xx < W; xx++) { const i = (yy * W + xx) * 4; p[xx] += 0.3 * d8[i] + 0.59 * d8[i + 1] + 0.11 * d8[i + 2]; }
      if (prev) { const R = ropeShift(prev, p); shifts[f] = R.s; rr[f] = R.r; }
      prev = p;
      if ((f - f0) % 10 === 0) prog.set((f - f0) / Math.max(1, f1 - f0), `kare ${f - f0} / ${f1 - f0}`);
    }
  } finally { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); prog.close(); }
  return prog.cancelled ? null : { shifts, rr };
}
async function openRopeSplits(app, pl) {
  const d = pl.strokeDrawing(false);
  const marks = d ? (d.events || []).filter(e => e.k === 'dist' && isFinite(e.m)).sort((a, b) => a.f - b.f) : [];
  if (marks.length < 2 || marks[marks.length - 1].m === marks[0].m) {
    app.toast('Önce kulaç işaretleyicide (X) başın bilinen iki noktayı geçtiği kareleri mesafe işareti (9) ile işaretle: ör. 5 m ve 45 m', 6000); return;
  }
  pl.pause();
  const first = marks[0], last = marks[marks.length - 1], fps = pl.fps;
  // 1) ip bandı seçimi (önizlemeli)
  const body = el('div', 'kin');
  body.innerHTML = `<div class="kin-side"><p class="small">Çapalar: <b>${fmtNum(first.m, 1)} m</b> (kare #${first.f}) → <b>${fmtNum(last.m, 1)} m</b> (kare #${last.f}), ${fmtNum((last.f - first.f) / fps, 2)} s.</p>
    <p class="muted small">Kulvar ipinin (şamandıra deseni) göründüğü yatay bandı seç. Bant yüzücünün kollarına girmemeli.</p>
    <div class="row">Bant başı <input type="number" class="ry0" min="0" max="95" step="1" value="1" style="width:70px"> % &nbsp; sonu <input type="number" class="ry1" min="2" max="100" step="1" value="11" style="width:70px"> %</div>
    <p class="muted small">Kamera yüzücüyü izlemeli ve ipe uzaklığı değişmemeli. Hata payı: geçiş anı ≈ ±0,15 s, bölüm hızı ≈ ±0,1–0,15 m/s.</p></div>
    <div class="kin-main"><canvas class="rope-prev" style="width:100%;max-width:560px;border-radius:6px"></canvas></div>`;
  const cv = $('.rope-prev', body), cx = cv.getContext('2d'), prevImg = document.createElement('canvas');
  const draw = () => {
    cv.width = prevImg.width || 560; cv.height = prevImg.height || 315; if (prevImg.width) cx.drawImage(prevImg, 0, 0);
    const y0 = +$('.ry0', body).value / 100, y1 = +$('.ry1', body).value / 100, h = Math.max(2, (y1 - y0) * cv.height);
    cx.fillStyle = 'rgba(255,214,10,.28)'; cx.fillRect(0, y0 * cv.height, cv.width, h); cx.strokeStyle = '#ffd60a'; cx.strokeRect(0, y0 * cv.height, cv.width, h);
  };
  (async () => {
    const v = document.createElement('video'); v.muted = true; v.className = 'hidden-video'; v.src = pl.url; document.body.appendChild(v);
    try {
      await new Promise((res, rej) => { v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', rej, { once: true }); });
      v.currentTime = (Math.round((first.f + last.f) / 2) + 0.5) / fps; await new Promise(r => v.addEventListener('seeked', r, { once: true }));
      prevImg.width = 560; prevImg.height = Math.round(560 * pl.vh / pl.vw); prevImg.getContext('2d').drawImage(v, 0, 0, prevImg.width, prevImg.height); draw();
    } finally { v.removeAttribute('src'); v.load(); v.remove(); }
  })().catch(() => { });
  draw();
  $$('.ry0,.ry1', body).forEach(i => i.addEventListener('input', draw));
  const go = await app.modal('Hareketli kamerada 5 m ara zamanları', body, [{ label: 'İptal', value: false }, { label: 'Ölç', value: true, primary: true }], { wide: true });
  if (!go) return;
  const y0 = Math.min(+$('.ry0', body).value, 98) / 100, y1 = Math.max(+$('.ry1', body).value, y0 * 100 + 2) / 100;
  const S = await ropeScan(app, pl, first.f, last.f, y0, y1);
  if (!S) return;
  // 2) hesap
  let tot = 0; for (let f = first.f + 1; f <= last.f; f++) tot += S.shifts[f];
  const sh = tot < 0 ? S.shifts.map(v => -v) : S.shifts;
  const R = ropeSplits(sh, fps, first.f, last.f, first.m, last.m, 5);
  if (!R) { app.toast('Kayma ölçülemedi (ip deseni bulunamadı). Bandı değiştirip tekrar dene.', 5000); return; }
  const rs = S.rr.slice(first.f + 1, last.f + 1).filter(isFinite).sort((a, b) => a - b), medR = rs.length ? rs[rs.length >> 1] : NaN, low = rs.filter(v => v < 0.9).length;
  // ara işaretlerin tutarlılık kontrolü
  const cum = [0]; for (let f = first.f + 1; f <= last.f; f++) cum.push(cum[cum.length - 1] + sh[f] * R.k);
  const tAt = m => { const tg = m - first.m; for (let i = 1; i < cum.length; i++) if (cum[i] >= tg) return (first.f + i - 1 + (tg - cum[i - 1]) / (cum[i] - cum[i - 1])) / fps; return NaN; };
  const inner = marks.slice(1, -1).filter(e => e.m > first.m && e.m < last.m).map(e => ({ m: e.m, dt: e.f / fps - tAt(e.m) }));
  const sp = R.splits, tm = t => fmtNum(t - first.f / fps, 2);
  const out = el('div', 'kin');
  out.innerHTML = `<div class="kin-side">
      <div class="kin-stats"><div class="stat"><span>Ortalama hız</span><b>${fmtNum((last.m - first.m) / ((last.f - first.f) / fps), 2)}</b><span>m/s</span></div>
      <div class="stat"><span>Ölçek / kadraj</span><b>${fmtNum(R.k * 1000, 2)}</b><span>mm/px · kadraj ≈ ${fmtNum(R.k * 427, 2)} m</span></div>
      <div class="stat"><span>Ölçüm kalitesi</span><b>${fmtNum(medR, 2)}</b><span>medyan benzerlik · ${low} kare &lt;0,90</span></div></div>
      ${inner.length ? `<p class="small">Ara işaret kontrolü: ${inner.map(i => `${fmtNum(i.m, 0)} m: ${i.dt >= 0 ? '+' : ''}${fmtNum(i.dt, 2)} s`).join(' · ')} (işaretlenen − ölçülen; ±0,15 s içinde olmalı)</p>` : '<p class="muted small">Ara işaret yok: ölçek kontrolü yapılamadı. Üçüncü bir bilinen nokta (ör. 25 m) işaretlersen ölçek doğrulanır.</p>'}
      <p class="muted small">Hata payı: geçiş ≈ ±0,15 s; bölüm hızı çoğunda ≈ ±0,05 m/s, çapaya en yakın ilk bölümde ±0,2 m/s'ye kadar (çapa ±5 kare kaydırılarak denendi). Bant seçimi sonucu ≤0,03 m/s etkiler. Ölçek iki çapaya ve ipe sabit uzaklığa dayanır.</p></div>
    <div class="kin-main"><canvas class="kin-chart"></canvas><div class="kin-table"><table><thead><tr><th>Bölüm</th><th>Geçiş (s)</th><th>Süre (s)</th><th>Hız (m/s)</th></tr></thead><tbody>${sp.map(s => `<tr data-f="${Math.round(s.t1 * fps)}"><td>${fmtNum(s.m0, 0)}–${fmtNum(s.m1, 0)} m</td><td>${tm(s.t1)}</td><td>${fmtNum(s.dt, 2)}</td><td>${fmtNum(s.v, 2)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const chart = $('.kin-chart', out), sm = [];
  for (let f = first.f + 1; f <= last.f; f++) { let s = 0, n = 0; for (let q = f - 7; q <= f + 7; q++) if (q > first.f && q <= last.f) { s += sh[q]; n++; } sm.push([(f - first.f) / fps, (s / n) * R.k * fps]); }
  const drawIt = () => drawChart(chart, { x: sm.map(p => p[0]), series: [{ y: sm.map(p => p[1]), color: SWIM_PHASE.entry.c }], xLabel: 'Süre (s, ilk çapadan)', yLabel: 'Hız (m/s, 0,5 s ortalama)', vlines: sp.map(s => ({ x: s.t1 - first.f / fps, color: SWIM_PHASE.lap.c, w: 1 })) });
  setTimeout(drawIt, 60); const ro = new ResizeObserver(drawIt); ro.observe(chart);
  out.addEventListener('click', e => { const f = e.target.closest('[data-f]'); if (f) { pl.pause(); pl.seek(+f.dataset.f); } });
  const act = await app.modal('5 m ara zamanları (ip kayması)', out, [{ label: 'Kapat', value: null }, { label: '5 m işaretlerini ekle', value: 'add', primary: true }], { wide: true });
  ro.disconnect();
  if (act === 'add') {
    pl.pushUndo();
    d.events = d.events || [];
    for (const s of sp) { if (s.m1 === last.m || d.events.some(e => e.k === 'dist' && Math.abs(e.m - s.m1) < 1e-6)) continue; d.events.push({ f: Math.round(s.t1 * fps), k: 'dist', s: 'R', m: s.m1 }); }
    d.events.sort((a, b) => a.f - b.f); pl.changed();
    app.toast('5 m işaretleri eklendi — Yarış özeti 5 m tablosu ve verimlilik puanı için hazır', 4500);
  }
}

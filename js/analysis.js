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
  const at = (key, f) => { if (!ser) return NaN; const i = ser.frames.indexOf(f); return i >= 0 ? ser.data[key][i] : NaN; };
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
    }
    o.phases = SWIM_SEGMENTS.map(([nm, a, b]) => {
      const st = ev.find(e => e.k === a && e.s === c.s && e.f >= c.f0 && e.f < c.f1);
      if (!st) return NaN;
      const en = b === 'entry' ? { f: c.f1 } : ev.find(e => e.k === b && e.s === c.s && e.f >= st.f && e.f <= c.f1);
      return en ? (en.f - st.f) / fps : NaN;
    });
    o.kicks = ev.filter(e => e.k === 'kick' && e.f >= c.f0 && e.f < c.f1).length;
    o.breaths = ev.filter(e => e.k === 'breath' && e.f >= c.f0 && e.f < c.f1).length;
    return o;
  });
  const kicks = ev.filter(e => e.k === 'kick');
  const kickRate = kicks.length > 1 ? ((kicks.length - 1) / ((kicks[kicks.length - 1].f - kicks[0].f) / fps)) * 60 : NaN;
  const entries = ev.filter(e => e.k === 'entry');
  let vAvg = NaN;
  if (ser && entries.length > 1) {
    const a = entries[0].f, b = entries[entries.length - 1].f;
    const xa = at('x', a), xb = at('x', b);
    if (isFinite(xa) && isFinite(xb)) vAvg = Math.abs(xb - xa) / ((b - a) / fps);
  }
  const sum = {
    strokes: entries.length, cycles: cyc.length,
    rate: meanOf(cyc.map(c => c.rate)), rateSd: sdOf(cyc.map(c => c.rate)),
    dur: meanOf(cyc.map(c => c.dur)),
    v: isFinite(vAvg) ? vAvg : meanOf(cyc.map(c => c.v)), sl: meanOf(cyc.map(c => c.sl)), si: meanOf(cyc.map(c => c.si)), ivv: meanOf(cyc.map(c => c.ivv)),
    phasePct: SWIM_SEGMENTS.map((_, i) => meanOf(cyc.map(c => (c.phases[i] / c.dur) * 100))),
    phaseDur: SWIM_SEGMENTS.map((_, i) => meanOf(cyc.map(c => c.phases[i]))),
    kicks: kicks.length, kickRate, kicksPerCycle: meanOf(cyc.map(c => c.kicks)), breaths: ev.filter(e => e.k === 'breath').length,
  };
  return { ev, cyc, sum, ser, unit: pl.unit() };
}

function swimSheets(pl, d, src, filt) {
  const A = swimAnalysis(pl, d, src, filt);
  const r = v => (isFinite(v) ? +(+v).toFixed(4) : null);
  const u = A.unit, s = A.sum;
  const styleName = { free: 'Serbest', back: 'Sırtüstü', fly: 'Kelebek', breast: 'Kurbağalama' }[d.style || 'free'];
  const sheets = [];
  sheets.push({
    name: 'Yüzme özeti', rows: [
      ['Yüzme analizi', styleName], ['Video', pl.file?.name || ''], ['Hız kaynağı', src ? src.label : 'yok'], ['Birim', u], [],
      ['Ölçüt', 'Değer', 'Birim'],
      ['Kulaç sayısı (el girişi)', s.strokes, ''], ['Tam döngü sayısı', s.cycles, ''],
      ['Kulaç frekansı (ort.)', r(s.rate), 'döngü/dk'], ['Kulaç frekansı (SS)', r(s.rateSd), 'döngü/dk'], ['Döngü süresi (ort.)', r(s.dur), 's'],
      ['Ortalama hız', r(s.v), `${u}/s`], ['Kulaç uzunluğu (döngü başına mesafe)', r(s.sl), u], ['Kulaç indeksi (hız × kulaç uzunluğu)', r(s.si), `${u}²/s`],
      ['Döngü içi hız değişimi (IVV, CV)', r(s.ivv), '%'],
      ['Bacak vuruşu sayısı', s.kicks, ''], ['Vuruş frekansı', r(s.kickRate), 'vuruş/dk'], ['Döngü başına vuruş', r(s.kicksPerCycle), ''], ['Nefes sayısı', s.breaths, ''], [],
      ['Faz', 'Ort. süre (s)', 'Döngünün %'], ...SWIM_SEGMENTS.map(([nm], i) => [nm, r(s.phaseDur[i]), r(s.phasePct[i])]),
    ],
  });
  sheets.push({
    name: 'Kulaç döngüleri', rows: [
      ['Döngü', 'Kol', 'Başlangıç karesi', 'Bitiş karesi', 'Süre (s)', 'Frekans (döngü/dk)', `Kulaç uzunluğu (${u})`, `Ort. hız (${u}/s)`, `Min hız (${u}/s)`, `Maks hız (${u}/s)`, 'IVV (%)', 'Kulaç indeksi', 'Vuruş', 'Nefes', ...SWIM_SEGMENTS.map(([nm]) => `${nm} (s)`)],
      ...A.cyc.map(c => [c.n, c.s === 'L' ? 'Sol' : 'Sağ', c.f0, c.f1, r(c.dur), r(c.rate), r(c.sl), r(c.v), r(c.vmin), r(c.vmax), r(c.ivv), r(c.si), c.kicks, c.breaths, ...c.phases.map(r)]),
    ],
  });
  sheets.push({ name: 'Kulaç olayları', rows: [['Kare', 'Zaman (s)', 'Olay', 'Kol'], ...A.ev.map(e => [e.f, r(pl.realTime(e.f)), SWIM_PHASE[e.k].n, e.k === 'kick' || e.k === 'breath' ? '' : e.s === 'L' ? 'Sol' : 'Sağ'])] });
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
      <label>Hız kaynağı (kalça takibi önerilir)<select class="s-src"><option value="">— yok —</option>${pts.map(s => `<option value="${s.id}">${escapeHtml(s.label)}</option>`).join('')}</select></label>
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
  if (pts.length) { const hip = pts.find(s => /kalça|hip/i.test(s.label)) || pts.find(s => s.d.type === 'track') || pts[0]; $s('.s-src').value = hip.id; }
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
      + st('Kulaç / döngü', s.strokes, `${s.cycles} döngü`, 0) + st('Vuruş frekansı', s.kickRate, `${s.kicks} vuruş · ${s.breaths} nefes`, 1)
      + SWIM_SEGMENTS.map(([nm], i) => st(nm, s.phasePct[i], `% · ${fmtNum(s.phaseDur[i], 2)} s`, 0)).join('');
    // grafik
    const cv = $s('.kin-chart');
    const vl = A.ev.map(e => ({ x: pl.realTime(e.f), color: SWIM_PHASE[e.k].c, w: e.k === 'entry' ? 2 : 1, alpha: e.k === 'entry' ? 0.9 : 0.5 }));
    if (A.ser) {
      const mi = A.ser.frames.indexOf(pl.frame);
      geo = drawChart(cv, { x: A.ser.t, series: [{ y: A.ser.data.vx.map(Math.abs), color: SWIM_PHASE.entry.c }], xLabel: 'Zaman (s)', yLabel: `Yatay hız (${u}/s)`, markIndex: mi, vlines: vl });
    } else {
      const t = A.ev.map(e => pl.realTime(e.f));
      geo = drawChart(cv, { x: [Math.min(...t), Math.max(...t)], series: [{ y: [0, 0], color: 'rgba(0,0,0,0)' }], xLabel: 'Zaman (s) — hız için bir kalça takibi seç', yLabel: '', vlines: vl });
    }
    $s('.s-legend').innerHTML = SWIM_PHASES.map(p => `<span style="color:${p.c}">■</span> ${p.n}`).join(' &nbsp; ');
    // tablo
    const dc = 2;
    $s('.kin-table').innerHTML = `<table><thead><tr><th>Döngü</th><th>Kol</th><th>Kare</th><th>Süre<br><span class="muted">s</span></th><th>Frekans<br><span class="muted">döngü/dk</span></th><th>Kulaç uz.<br><span class="muted">${u}</span></th><th>Hız<br><span class="muted">${u}/s</span></th><th>IVV<br><span class="muted">%</span></th><th>Vuruş</th>${SWIM_SEGMENTS.map(([nm]) => `<th>${nm}<br><span class="muted">s</span></th>`).join('')}</tr></thead><tbody>
      ${A.cyc.map(c => `<tr data-f="${c.f0}"><td>${c.n}</td><td>${c.s === 'L' ? 'Sol' : 'Sağ'}</td><td>${c.f0}–${c.f1}</td><td>${fmtNum(c.dur, dc)}</td><td>${fmtNum(c.rate, 1)}</td><td>${fmtNum(c.sl, dc)}</td><td>${fmtNum(c.v, dc)}</td><td>${fmtNum(c.ivv, 1)}</td><td>${c.kicks}</td>${c.phases.map(v => `<td>${fmtNum(v, dc)}</td>`).join('')}</tr>`).join('')}
      </tbody></table>${A.cyc.length ? '' : '<div class="empty small">Döngü için aynı kolda en az iki “Giriş” (1) işareti gerekir.</div>'}`;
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

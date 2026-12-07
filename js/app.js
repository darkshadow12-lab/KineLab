'use strict';
/* KineLab — uygulama kabuğu: menüler, araçlar, paneller, çift ekran, dışa aktarma, kısayollar */

const SETTINGS_KEY = 'klab:settings';
const DEFAULT_SETTINGS = {
  timeFmt: 'sec', defaultVis: 'always', autoKeyframe: true, stickyTools: false,
  trackTpl: 10, trackSearch: 24, trackMin: 0.7, trackCoast: 8, spotDim: 0.65, filterOn: false, filterFc: 6, colors: {},
};

class App {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch (e) { /* */ }
    if (this.settings.trackMin === 0.5) this.settings.trackMin = 0.7;
    this.players = [];
    this.tool = 'select';
    this.mode = null;
    this.linked = true;
    this.merge = false; this.mergeAlpha = 0.5;
    this.exporting = false;
    this.tab = 'props';
    this.buildMenus();
    this.buildToolbar();
    this.buildSidePanel();
    this.buildSyncBar();
    this.addPlayer();
    this.setActive(this.players[0]);
    this.bindKeys();
    $('#file-video').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) (this._openTarget || this.active).loadFile(f); });
    $('#file-project').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) this.loadProjectFile(f, this.active); });
    window.addEventListener('resize', () => this.players.forEach(p => p.resize()));
    window.addEventListener('beforeunload', () => this.players.forEach(p => this.writeAutosave(p)));
  }
  saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* */ } }
  lastColor(tool) { return this.settings.colors[tool] || DEFAULT_COLORS[tool === 'arrow' ? 'line' : tool] || '#ffd60a'; }

  /* ---------------- Oynatıcılar ---------------- */
  addPlayer() {
    const p = new Player(this, this.players.length);
    this.players.push(p);
    $('#players').appendChild(p.el);
    $('#players').classList.toggle('dual', this.players.length > 1);
    $('#syncbar').hidden = this.players.length < 2;
    requestAnimationFrame(() => this.players.forEach(x => x.resize()));
    this.updateSyncBar();
    return p;
  }
  setActive(p) {
    if (this.active === p) return;
    this.active = p;
    this.players.forEach(x => x.el.classList.toggle('active', x === p && this.players.length > 1));
    this.refreshAll();
  }
  closePlayer(p) {
    if (this.players.length > 1) {
      this.writeAutosave(p);
      p.unload();
      p.ro.disconnect();
      p.el.remove();
      this.players = this.players.filter(x => x !== p);
      this.players.forEach((x, i) => { x.idx = i; });
      $('#players').classList.remove('dual');
      $('#syncbar').hidden = true;
      this.merge = false;
      this.active = null;
      this.setActive(this.players[0]);
      requestAnimationFrame(() => this.players.forEach(x => x.resize()));
    } else {
      this.writeAutosave(p);
      p.unload();
      this.refreshAll();
    }
  }
  toggleDual() {
    if (this.players.length > 1) this.closePlayer(this.players[1]);
    else { const p = this.addPlayer(); this.setActive(p); }
  }
  openVideoDialog(p) { this._openTarget = p || this.active; $('#file-video').click(); }
  openSecond() {
    if (this.players.length < 2) this.addPlayer();
    const p = this.players[1];
    this.setActive(p);
    this.openVideoDialog(p);
  }
  onPlayerLoaded(p) {
    p.updateControls(); p.updateTime(); this.refreshAll(); this.updateSyncBar();
    document.title = `${p.file.name} — KineLab`;
  }

  /* çift ekran senkronu */
  other(p) { return this.players.find(x => x !== p); }
  mapFrame(src, dst, f) { return Math.round(dst.syncFrame + ((f - src.syncFrame) * dst.captureFps) / src.captureFps); }
  dualReady() { return this.players.length === 2 && this.players.every(p => p.loaded); }
  onFrameChanged(p) {
    if (this.tab === 'keys') this.highlightKeyframe();
    if (this.tab === 'props' && p === this.active && !p.selected && !p.playing) this.refreshProps(true);
    if (!this.linked || !this.dualReady() || this._syncing || p.playing) return;
    const o = this.other(p);
    if (o.playing || o.tracking) return;
    const t = clamp(this.mapFrame(p, o, p.frame), 0, o.frameCount - 1);
    if (o.frame !== t) { this._syncing = true; o.seek(t); this._syncing = false; }
    this.updateSyncBar();
  }
  onPlayState(p, on) {
    this.updatePlayBtn();
    if (!this.linked || !this.dualReady() || this._syncing || p.tracking) return;
    const o = this.other(p);
    this._syncing = true;
    if (on && !o.playing) {
      this.syncMaster = p;
      const realRate = (p.speed * p.fileFps) / p.captureFps;
      o.speed = clamp((realRate * o.captureFps) / o.fileFps, 0.05, 4);
      o.seek(clamp(this.mapFrame(p, o, p.frame), 0, o.frameCount - 1));
      o.loop = false;
      if (!o.drawings.some(d => d.trackOn)) o.play();
      o.updateControls();
    } else if (!on && o.playing) o.pause();
    this._syncing = false;
  }
  onPlayerTick(p) {
    if (!this.linked || !this.dualReady() || this.syncMaster !== p) return;
    const o = this.other(p);
    if (!o.playing) return;
    const exp = this.mapFrame(p, o, p.frame);
    if (exp < 0 || exp >= o.frameCount) return;
    if (Math.abs(o.frame - exp) > 2) o.video.currentTime = o.timeOfFrame(exp);
  }
  onPlayerLooped(p) {
    if (!this.linked || !this.dualReady() || this.syncMaster !== p) return;
    const o = this.other(p);
    const exp = clamp(this.mapFrame(p, o, p.zone[0]), 0, o.frameCount - 1);
    o.video.currentTime = o.timeOfFrame(exp);
    if (o.playing && o.video.paused) o.video.play().catch(() => {});
    if (!o.playing) { this._syncing = true; o.seek(exp); o.play(); this._syncing = false; }
  }
  onSpeedChanged(p) {
    if (!this.linked || !this.dualReady() || this._syncing) return;
    const o = this.other(p);
    this._syncing = true;
    const realRate = (p.speed * p.fileFps) / p.captureFps;
    o.setSpeed((realRate * o.captureFps) / o.fileFps);
    this._syncing = false;
  }
  mergeSource(p) {
    if (!this.merge || this.players.length < 2 || p !== this.players[0]) return null;
    const o = this.players[1];
    return o.loaded && o.video.readyState >= 2 ? o : null;
  }

  buildSyncBar() {
    const b = $('#syncbar');
    b.innerHTML = `
      <span class="sb-title">Çift ekran</span>
      <button class="ib" data-s="first" title="Senkron noktasına git">${ICONS.first}</button>
      <button class="ib" data-s="back" title="İkisini birlikte 1 kare geri">${ICONS.stepb}</button>
      <button class="ib play" data-s="play" title="İkisini birlikte oynat">${ICONS.play}</button>
      <button class="ib" data-s="fwd" title="İkisini birlikte 1 kare ileri">${ICONS.stepf}</button>
      <label class="chk" title="Açıkken bir videoyu ilerletmek diğerini de senkron noktasına göre ilerletir"><input type="checkbox" data-s="link" checked> Bağlı</label>
      <button class="btn sm" data-s="setsync" title="Her iki videonun şu anki karesini ortak olay (senkron noktası) olarak işaretle">Senkron noktası = şimdiki kareler</button>
      <label class="chk"><input type="checkbox" data-s="merge"> Üst üste bindir</label>
      <input type="range" data-s="alpha" min="10" max="90" value="50" title="Bindirme saydamlığı" style="width:80px">
      <span class="sp"></span>
      <span class="sb-info muted small"></span>
      <button class="btn sm" data-s="export">Yan yana dışa aktar</button>`;
    b.addEventListener('click', e => {
      const a = e.target.closest('[data-s]')?.dataset.s;
      if (!a || !this.dualReady()) return;
      const [L, R] = this.players;
      if (a === 'first') { L.pause(); R.pause(); this._syncing = true; L.seek(L.syncFrame); R.seek(R.syncFrame); this._syncing = false; }
      if (a === 'back' || a === 'fwd') {
        const n = a === 'fwd' ? 1 : -1;
        this._syncing = true; L.step(n); R.step(n); this._syncing = false;
      }
      if (a === 'play') this.togglePlayBoth();
      if (a === 'setsync') { L.syncFrame = L.frame; R.syncFrame = R.frame; L.drawTimeline(); R.drawTimeline(); L.changed(); R.changed(); this.toast('Senkron noktaları ayarlandı'); this.updateSyncBar(); }
      if (a === 'export') this.exportSideBySide();
    });
    b.addEventListener('change', e => {
      const a = e.target.dataset.s;
      if (a === 'link') this.linked = e.target.checked;
      if (a === 'merge') { this.merge = e.target.checked; this.players.forEach(p => p.requestRender()); }
    });
    $('[data-s="alpha"]', b).addEventListener('input', e => { this.mergeAlpha = e.target.value / 100; this.players[0]?.requestRender(); });
  }
  togglePlayBoth() {
    if (!this.dualReady()) return;
    const [L, R] = this.players;
    if (L.playing || R.playing) { L.pause(); R.pause(); }
    else {
      const was = this.linked; this.linked = true;
      L.play();
      this.linked = was;
    }
    this.updatePlayBtn();
  }
  updatePlayBtn() {
    const b = $('#syncbar [data-s="play"]');
    if (b) b.innerHTML = this.players.some(p => p.playing) ? ICONS.pause : ICONS.play;
  }
  updateSyncBar() {
    const info = $('#syncbar .sb-info');
    if (!info) return;
    if (this.dualReady()) {
      const [L, R] = this.players;
      info.textContent = `Senkron: sol #${L.syncFrame} ↔ sağ #${R.syncFrame} · fark ${fmtNum((L.syncFrame / L.captureFps) - (R.syncFrame / R.captureFps), 3)} s`;
    } else info.textContent = 'İkinci videoyu aç';
    this.players.forEach(p => p.drawTimeline());
  }

  /* ---------------- Menüler ---------------- */
  buildMenus() {
    const M = this.menus = [
      ['Dosya', [
        ['Video aç…', '⌘O', () => this.openVideoDialog(this.active)],
        ['İkinci videoyu yan yana aç…', '', () => this.openSecond()],
        ['Tek / çift ekran', '', () => this.toggleDual()],
        '-',
        ['Analiz projesini aç…', '', () => $('#file-project').click()],
        ['Analiz projesini kaydet', '⌘S', () => this.saveProject()],
        '-',
        ['Videoyu kapat', '', () => this.closePlayer(this.active)],
      ]],
      ['Düzen', [
        ['Geri al', '⌘Z', () => this.active.undo()],
        ['Yinele', '⇧⌘Z', () => this.active.redo()],
        '-',
        ['Seçili çizimi çoğalt', '⌘D', () => this.active.duplicate(this.active.selected)],
        ['Seçili çizimi sil', '⌫', () => this.active.deleteDrawing(this.active.selected)],
        ['Tüm çizimleri sil…', '', () => this.clearAll()],
        '-',
        ['Tercihler…', '', () => this.openPrefs()],
      ]],
      ['Görünüm', [
        ['Yakınlaştır', '+', () => this.active.zoomAt(1.25)],
        ['Uzaklaştır', '−', () => this.active.zoomAt(0.8)],
        ['Ekrana sığdır', 'F', () => this.active.resetView()],
        '-',
        ['Ayna (yatay çevir)', '', () => { this.active.view.mirror = !this.active.view.mirror; this.active.changed(); this.refreshImage(); }],
        ['90° saat yönünde döndür', '', () => this.rotate(90)],
        ['90° saat yönü tersine döndür', '', () => this.rotate(-90)],
        '-',
        ['Tam ekran', '⌃⌘F', () => this.fullscreen()],
      ]],
      ['Analiz', [
        ['Kinematik grafikler ve veri…', 'B', () => openAnalysis(this, this.active)],
        ['Yüzme analizi (kulaç, hız, fazlar)…', '', () => openSwim(this, this.active)],
        ['Yüzme karşılaştırma (bölüm / iki video)…', '', () => openSwimCompare(this, this.active)],
        ['Otomatik kulaç frekansı (tarama)…', '', () => this.needVideo() && openAutoStroke(this, this.active)],
        ['Hareketli kamerada 5 m ara zamanları (ip kayması)…', '', () => this.needVideo() && openRopeSplits(this, this.active)],
        '-',
        ['Güvenilirlik ve uyum analizi (ICC, Bland-Altman)…', '', () => openReliability(this)],
        ['Ölçüm belirsizliği hesaplayıcı…', '', () => openUncertainty(this, this.active)],
        '-',
        ['Kalibrasyon…', '', () => this.showTab('calib')],
        ['Koordinat orijinini ayarla', '', () => this.startOrigin()],
        ['Eksenleri göster / gizle', '', () => { const c = this.active.calib; c.showAxes = !c.showAxes; this.active.changed(); this.refreshCalib(); }],
        '-',
        ['Zaman sıfırını bu kareye al', '', () => this.setTimeOrigin()],
        ['Seçili çizimi takip et (çalıştır)', '', () => this.runTrackSelected()],
      ]],
      ['Dışa aktar', [
        ['Kareyi resim olarak kaydet (PNG)', '⇧⌘E', () => this.exportPNG()],
        ['Kareyi panoya kopyala', '⇧⌘C', () => this.copyFrame()],
        ['Görüntü dizisi (ZIP)…', '', () => this.exportSequence()],
        '-',
        ['Çizimli video…', '', () => this.exportVideoDialog('video')],
        ['Anahtar karelerde duraklayan video…', '', () => this.exportVideoDialog('pause')],
        ['Anahtar kare slayt gösterisi…', '', () => this.exportVideoDialog('slides')],
        ['Yan yana video (çift ekran)…', '', () => this.exportSideBySide()],
        '-',
        ['Tüm veriler → Excel (.xlsx)', '', () => this.exportData('xlsx')],
        ['Tüm veriler → CSV', '', () => this.exportData('csv')],
      ]],
      ['Yardım', [
        ['Kullanım ve kısayollar', '?', () => this.help()],
      ]],
    ];
    const nav = $('#menus');
    M.forEach(([title, items]) => {
      const m = el('div', 'menu');
      const b = el('button', 'menu-btn', title);
      const dd = el('div', 'menu-dd');
      items.forEach(it => {
        if (it === '-') { dd.appendChild(el('div', 'menu-sep')); return; }
        const [label, key, fn] = it;
        const r = el('button', 'menu-item', `<span>${label}</span><kbd>${key}</kbd>`);
        r.addEventListener('click', () => { this.closeMenus(); fn(); });
        dd.appendChild(r);
      });
      b.addEventListener('click', e => { e.stopPropagation(); const open = m.classList.contains('open'); this.closeMenus(); if (!open) m.classList.add('open'); });
      b.addEventListener('mouseenter', () => { if ($('.menu.open') && !m.classList.contains('open')) { this.closeMenus(); m.classList.add('open'); } });
      m.append(b, dd);
      nav.appendChild(m);
    });
    document.addEventListener('click', () => this.closeMenus());
  }
  closeMenus() { $$('.menu.open').forEach(m => m.classList.remove('open')); }

  buildToolbar() {
    const tb = $('#toolbar');
    for (const t of TOOLS) {
      if (t === '|') { tb.appendChild(el('div', 'tb-sep')); continue; }
      const b = el('button', 'tool', ICONS[t.id]);
      b.dataset.tool = t.id;
      b.title = `${t.name} (${t.key})`;
      b.addEventListener('click', () => this.setTool(t.id));
      tb.appendChild(b);
    }
    tb.appendChild(el('div', 'tb-sep'));
    const kin = el('button', 'tool', SVG('<path d="M4 20V4M4 20h16"/><path d="M7 15l4-5 3 3 5-7"/>'));
    kin.title = 'Kinematik grafikler (G)';
    kin.addEventListener('click', () => openAnalysis(this, this.active));
    tb.appendChild(kin);
    this.setTool('select');
  }
  setTool(t) {
    if (this.active && this.active.creating && t !== 'poly') this.active.finishPoly();
    this.tool = t;
    $$('#toolbar .tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    const def = TOOLS.find(x => x.id === t);
    if (t !== 'select' && t !== 'pan') this.setStatus(`${def.name} — videonun üzerine ${['line', 'arrow', 'circle', 'rect', 'hangle', 'vangle', 'spotlight', 'magnifier', 'pencil'].includes(t) ? 'sürükleyerek çiz' : 'tıkla'} · Esc: iptal`);
    else if (!this.mode) this.setStatus('');
  }

  /* ---------------- Yan panel ---------------- */
  buildSidePanel() {
    const sp = $('#sidepanel');
    const tabs = [['props', 'Özellikler'], ['keys', 'Kareler'], ['list', 'Çizimler'], ['image', 'Video'], ['calib', 'Ölçüm']];
    sp.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</div>${tabs.map(([k]) => `<div class="tabbody" id="tab-${k}"></div>`).join('')}`;
    $$('.tabs button', sp).forEach(b => b.addEventListener('click', () => this.showTab(b.dataset.tab)));
    this.showTab('props');
  }
  showTab(t) {
    this.tab = t;
    $$('#sidepanel .tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('#sidepanel .tabbody').forEach(b => { b.hidden = b.id !== 'tab-' + t; });
    this.refreshTab();
  }
  refreshTab() {
    ({ props: () => this.refreshProps(), keys: () => this.refreshKeyframes(), list: () => this.refreshDrawingsList(), image: () => this.refreshImage(), calib: () => this.refreshCalib() })[this.tab]();
  }
  refreshAll() { this.refreshTab(); }
  onPlayerChanged(p) {
    clearTimeout(this._asT);
    this._asT = setTimeout(() => this.writeAutosave(p), 700);
    if (p !== this.active) return;
    clearTimeout(this._rfT);
    this._rfT = setTimeout(() => {
      if (this.tab === 'props') this.refreshProps(true);
      else this.refreshTab();
    }, 30);
  }
  panelFocused(id) { const a = document.activeElement; return a && $('#' + id)?.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'range' && a.type !== 'checkbox'; }

  refreshProps(soft) {
    if (this.tab !== 'props') return;
    if (soft && this.panelFocused('tab-props')) return;
    const box = $('#tab-props');
    const p = this.active, d = p?.selected;
    if (!p || !p.loaded) { box.innerHTML = `<div class="empty">Önce bir video aç.<br><br><button class="btn primary" onclick="app.openVideoDialog()">Video aç…</button></div>`; return; }
    if (!d) {
      box.innerHTML = `<div class="empty">Bir çizim seçili değil.<br><span class="muted small">Soldaki araçlardan birini seçip videonun üzerine çiz, ya da mevcut bir çizime tıkla.</span></div>${this.quickInfoHtml(p)}`;
      return;
    }
    const T = d.type;
    const sec = (title, html) => `<div class="sec"><div class="sec-t">${title}</div>${html}</div>`;
    const row = (label, html) => `<label class="prow"><span>${label}</span>${html}</label>`;
    const chk = (k, label, on) => `<label class="chk"><input type="checkbox" data-p="${k}" ${on ? 'checked' : ''}> ${label}</label>`;
    const opt = (k, val, list) => `<select data-p="${k}">${list.map(([v, n]) => `<option value="${v}" ${String(val) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    let h = `<div class="ph"><span class="swatch" style="background:${d.color}"></span><b>${TYPE_NAMES[T]}</b><span class="sp"></span>
      <button class="btn sm" data-x="dup" title="Çoğalt (⌘D)">Çoğalt</button><button class="btn sm danger" data-x="del" title="Sil (⌫)">Sil</button></div>`;
    h += sec('Genel', row('Ad', `<input type="text" data-p="name" value="${escapeHtml(d.name || '')}" placeholder="${TYPE_NAMES[T]}">`) + chk('showName', 'Adı videoda göster', d.showName)
      + `<div class="prow"><span>Renk</span><div class="swatches">${PALETTE.map(c => `<button class="sw ${c === d.color ? 'on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}<input type="color" data-p="color" value="${d.color}"></div></div>`
      + (['text', 'number', 'chrono'].includes(T) ? row('Yazı boyutu', `<input type="range" min="9" max="48" data-p="font" value="${d.font || 16}">`)
        : row('Kalınlık', `<input type="range" min="1" max="12" step="0.5" data-p="width" value="${d.width}">`) + (['marker', 'track', 'spotlight', 'magnifier', 'number'].includes(T) ? '' : row('Çizgi stili', opt('dash', d.dash, [['solid', 'Düz'], ['dash', 'Kesikli'], ['dot', 'Noktalı']])))));
    let s = '';
    if (T === 'line') {
      s += chk('measure', 'Uzunluğu göster', d.measure) + row('Ok uçları', opt('arrows', d.arrowStart && d.arrowEnd ? 'both' : d.arrowEnd ? 'end' : d.arrowStart ? 'start' : 'none', [['none', 'Yok'], ['end', 'Sonda'], ['start', 'Başta'], ['both', 'İki uçta']]));
      s += `<button class="btn wide" data-x="calline">⚖ Bu çizgiyle kalibre et…</button>`;
      if (p.calib.lineId === d.id) s += `<div class="note">Bu çizgi kalibrasyon çizgisi: ${fmtNum(p.calib.length, 3)} ${p.calib.unit}</div>`;
    }
    if (T === 'poly') s += chk('measure', 'Toplam uzunluğu göster', d.measure) + chk('closed', 'Kapalı şekil', d.closed) + chk('arrowEnd', 'Sonda ok', d.arrowEnd);
    if (T === 'circle') s += chk('measure', 'Yarıçapı göster', d.measure) + chk('fill', 'Dolgu', d.fill);
    if (T === 'rect') s += chk('measure', 'Boyutları göster', d.measure) + chk('fill', 'Dolgu', d.fill);
    if (T === 'marker') s += chk('measure', 'Koordinatları göster', d.measure);
    if (T === 'text') s += `<textarea data-p="text" rows="3" class="wide">${escapeHtml(d.text || '')}</textarea>` + chk('noBg', 'Arka plan yok', d.noBg);
    if (T === 'number') s += row('Numara', `<input type="number" data-p="n" value="${d.n}" style="width:70px">`);
    if (T === 'angle') s += row('Açı ölçüsü', opt('angleMode', d.angleMode, [['acute', '0–180°'], ['360', '0–360° (saat yönü tersi)'], ['signed', 'İşaretli ±180°']])) + `<button class="btn wide" data-x="flipangle">Kolları değiştir (tamamlayıcı açı)</button>`;
    if (T === 'hangle' || T === 'vangle') s += row('Açı ölçüsü', opt('angleMode', d.angleMode, [['acute', 'Dar açı 0–90°'], ['360', '0–360°'], ['signed', 'İşaretli']]));
    if (T === 'skeleton' && d.model === 'side') s += row('Açıları göster', opt('showAngles', d.showAngles || 'none', [['all', 'Tümü'], ['arms', 'Kol (dirsek, el bileği, omuz)'], ['legs', 'Bacak (kalça, diz, ayak bileği)'], ['none', 'Gizle']])) + `<div class="note">Yan görünüm yüzücü modeli. Noktaları sırayla baş, omuz, dirsek, el bileği, parmak ucu, kalça, diz, ayak bileği ve ayak ucuna oturt. Gövde eğimi (kalça→omuz) ve baş–omuz eğimi yataya göre gösterilir; + değer ön taraf yukarıda demektir. Noktaları takip ettirip açıların zamana göre grafiğini alabilirsin.</div>`;
    else if (T === 'skeleton') s += row('Açıları göster', opt('showAngles', d.showAngles || 'none', [['all', 'Tümü'], ['legs', 'Bacaklar ve kalça'], ['arms', 'Kollar ve omuz'], ['none', 'Gizle']])) + chk('sideColors', 'Sağ tarafı kırmızı göster', d.sideColors) + `<div class="note">Eklem noktalarını sürükleyerek modeli sporcunun üzerine oturt. Açılar: dirsek, omuz, kalça, diz, ayak bileği.</div>`;
    if (T === 'chrono') {
      s += `<div class="note">Başlangıç: ${d.start != null ? `#${d.start} (${p.fmt(d.start)})` : '—'}<br>Bitiş: ${d.stop != null ? `#${d.stop} (${p.fmt(d.stop)})` : '—'}<br>Süre: <b>${fmtClock(p.chronoValue(d, d.stop ?? p.frame))}</b></div>
        <div class="btnrow"><button class="btn" data-x="cstart">Başlat (bu kare)</button><button class="btn" data-x="cstop">Durdur (bu kare)</button><button class="btn" data-x="creset">Sıfırla</button></div>`;
    }
    if (T === 'track') {
      s += row('Etiket', opt('labelMode', d.labelMode || 'speed', [['none', 'Yok'], ['speed', 'Hız'], ['accel', 'İvme'], ['dist', 'Toplam yol'], ['coord', 'Koordinat']]))
        + row('Yol', opt('pathMode', d.pathMode || 'full', [['full', 'Tamamı'], ['past', 'Sadece geçmiş'], ['none', 'Gizle']]))
        + chk('showDots', 'Kare noktalarını göster', d.showDots) + chk('showVector', 'Hız vektörünü göster', d.showVector);
    }
    if (T === 'stroke') {
      const S = strokeSummary(d, p.frame, p.captureFps);
      const both = d.style === 'fly' || d.style === 'breast';
      s += row('Yüzme stili', opt('style', d.style || 'free', [['free', 'Serbest'], ['back', 'Sırtüstü'], ['fly', 'Kelebek'], ['breast', 'Kurbağalama']]))
        + (both ? '<div class="note">Kelebek/kurbağalamada iki kol birlikte işaretlenir.</div>' : `<div class="prow"><span>İşaretlenen kol</span><div class="btnrow" style="margin:0"><button class="btn sm ${d.side !== 'L' ? 'on' : ''}" data-x="sideR">Sağ</button><button class="btn sm ${d.side === 'L' ? 'on' : ''}" data-x="sideL">Sol</button><span class="muted small">(0 tuşu)</span></div></div>`)
        + `<div class="phase-grid">${SWIM_PHASES.map(ph => `<button class="btn phase" data-ph="${ph.k}" title="${escapeHtml(phDesc(d, ph.k))}"><span class="swatch" style="background:${ph.c}"></span>${phName(d, ph.k)}<kbd>${ph.key}</kbd></button>`).join('')}</div>`
        + `<div class="note">Kare #${p.frame} · kulaç ${S.strokes} · ${isFinite(S.rate) ? fmtNum(S.rate, 1) + ' döngü/dk' : both ? 'frekans için en az 2 süzülme başı (1) gerekli' : 'frekans için aynı kolda 2 giriş gerekli'}${S.phase ? ' · faz: ' + S.phase : ''}</div>`
        + `<div class="ev-list">${[...(d.events || [])].sort((a, b) => b.f - a.f).slice(0, 40).map(e => `<div class="ev-row" data-ef="${e.f}" data-ek="${e.k}" data-es="${e.s}"><span class="swatch" style="background:${SWIM_PHASE[e.k].c}"></span><span>#${e.f}</span><span>${phName(d, e.k)}${e.k === 'dist' ? ' ' + fmtNum(e.m, 1) + ' m' : ''}</span><span class="muted small">${SWIM_SINGLE.has(e.k) || both ? '' : e.s === 'L' ? 'sol' : 'sağ'}</span><span class="sp"></span><button class="ib sm" data-evdel title="Sil">${ICONS.close}</button></div>`).join('')}</div>`
        + `<button class="btn wide primary" data-x="swim">🏊 Yüzme analizi…</button>`
        + `<button class="btn wide" data-x="swimcmp">⚖️ Bölümleri / videoları karşılaştır…</button>`
        + `<button class="btn wide" data-x="autosr">⚡ Otomatik kulaç frekansı${d.auto ? ' (tarandı)' : ''}…</button>`
        + `<div class="note"><kbd>D</kbd> tahmini bir sonraki döngüye atlar (<kbd>⇧D</kbd> geri): bir süzülme başı/giriş işaretle, <kbd>D</kbd> ile ilerle, birkaç kare düzelt, tekrar işaretle.</div>`
        + `<div class="note">Videoyu kare kare ilerlet (← →). Olayın olduğu karede ilgili tuşa bas: 1 giriş, 2 kavrama, 3 çekiş, 4 itiş, 5 çıkış, 6 bacak vuruşu, 7 nefes, 8 bölüm başı (ör. 2. 50 m), 9 mesafe işareti (baş bilinen bir havuz işaretini geçerken — kamera hareketliyse hız buradan hesaplanır). Aynı tuşa aynı karede tekrar basmak işareti kaldırır.</div>`;
    }
    if (T === 'grid') {
      s += row('Sütun', `<input type="number" min="1" max="50" data-p="cols" value="${d.cols || 8}" style="width:60px">`) + row('Satır', `<input type="number" min="1" max="50" data-p="rows" value="${d.rows || 8}" style="width:60px">`)
        + `<button class="btn wide" data-x="calplane">⚖ Bu ızgarayı kalibrasyon düzlemi yap…</button><div class="note">Köşeleri yerdeki bilinen bir dikdörtgene (ör. saha çizgileri) oturt. Sıra: sol-üst, sağ-üst, sağ-alt, sol-alt.</div>`;
    }
    if (T === 'magnifier') s += row('Büyütme', `<input type="range" min="1.5" max="8" step="0.5" data-p="zoom" value="${d.zoom || 2.5}">`) + row('Kutu boyutu', `<input type="range" min="80" max="400" step="10" data-p="size" value="${d.size || 170}">`);
    if (T === 'spotlight') s += row('Karartma', `<input type="range" min="0.2" max="0.95" step="0.05" data-g="spotDim" value="${this.settings.spotDim}">`);
    if (s) h += sec('Ayarlar', s);
    // görünürlük
    if (T !== 'chrono') {
      h += sec('Görünürlük', row('Görünme', opt('vis', d.vis, [['always', 'Her zaman'], ['fade', 'Solarak (anahtar kare çevresinde)'], ['frame', 'Sadece oluşturulduğu karede']]))
        + (d.vis === 'fade' ? row('Solma (kare)', `<input type="number" min="1" max="500" data-p="fade" value="${d.fade || 20}" style="width:70px">`) : '')
        + `<div class="note">Oluşturulduğu kare: #${d.frame ?? 0} <a data-go="${d.frame ?? 0}">git</a></div>`);
    }
    // takip
    if (!UNTRACKABLE.has(T)) {
      const r = p.trackRange(d);
      h += sec('Takip (otomatik izleme)', chk('trackOn', T === 'track' ? 'Takip açık' : 'Noktaları takip et', d.trackOn)
        + (r ? `<div class="note">Takip verisi: #${r[0]} – #${r[1]} (${r[1] - r[0] + 1} kare)</div>` : '')
        + `<div class="btnrow"><button class="btn" data-x="trackrun" ${d.trackOn ? '' : 'disabled'}>▶ Takibi çalıştır</button><button class="btn" data-x="trackcut" ${r ? '' : 'disabled'} title="Bu kareden sonraki takip verisini sil">Sonrasını sil</button><button class="btn" data-x="trackclear" ${d.tracks ? '' : 'disabled'}>Takibi sil</button></div>`
        + (r ? `<button class="btn wide primary" data-x="kin">📈 Grafik ve veri tablosu…</button>` : '')
        + `<div class="note">Takip açıkken ▶ veya → tuşu, noktaları kare kare görüntü eşleştirme ile izler. Sapma olursa noktayı o karede sürükleyip düzelt ve devam et.</div>`);
    }
    box.innerHTML = h;
    this.bindProps(box, p, d);
  }
  quickInfoHtml(p) {
    const c = p.calib;
    return `<div class="sec"><div class="sec-t">Hızlı bilgi</div><div class="note">
      Kare: <b>#${p.frame}</b> · ${p.fmt(p.frame)}<br>
      Kalibrasyon: ${c.mode === 'none' ? 'yok (ölçümler piksel)' : c.mode === 'line' ? `çizgi (${fmtNum(c.length, 3)} ${c.unit})` : `düzlem (${fmtNum(c.planeW, 2)}×${fmtNum(c.planeH, 2)} ${c.unit})`}<br>
      Çizim: ${p.drawings.length} · Anahtar kare: ${p.keyframes.length}</div>
      <div class="btnrow"><button class="btn" onclick="openAnalysis(app, app.active)">📈 Kinematik</button><button class="btn" onclick="app.showTab('calib')">⚖ Kalibrasyon</button></div></div>`;
  }
  bindProps(box, p, d) {
    let pushed = false;
    const begin = () => { if (!pushed) { p.pushUndo(); pushed = true; } };
    const end = () => { pushed = false; };
    const apply = (k, el) => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (['width', 'font', 'n', 'fade', 'rows', 'cols', 'zoom', 'size'].includes(k)) v = +v;
      if (k === 'trackOn') { p.undoStack.pop(); p.setTracking(d, v); this.refreshProps(); return; }
      if (k === 'arrows') { d.arrowStart = v === 'start' || v === 'both'; d.arrowEnd = v === 'end' || v === 'both'; }
      else d[k] = v;
      if (k === 'color') { this.settings.colors[d.type === 'line' && d.arrowEnd ? 'arrow' : d.type] = v; this.saveSettings(); }
      if (k === 'style' && d.type === 'stroke') { this.settings.swimStyle = v; this.saveSettings(); }
      p.changed();
      if (['vis', 'color', 'measure', 'style', 'model'].includes(k)) this.refreshProps();
    };
    $$('[data-p]', box).forEach(e => {
      e.addEventListener('focus', begin);
      e.addEventListener('pointerdown', begin);
      e.addEventListener('input', () => { begin(); apply(e.dataset.p, e); });
      e.addEventListener('change', () => { if (e.type !== 'range' && e.type !== 'text' && e.tagName !== 'TEXTAREA') { begin(); if (e.type === 'checkbox' || e.tagName === 'SELECT' || e.type === 'number' || e.type === 'color') { /* input olayı zaten uyguladı */ } } end(); this.refreshDrawingsList(); });
      e.addEventListener('blur', end);
    });
    $$('[data-g]', box).forEach(e => e.addEventListener('input', () => { this.settings[e.dataset.g] = +e.value; this.saveSettings(); p.requestRender(); }));
    $$('[data-color]', box).forEach(b => b.addEventListener('click', () => { p.pushUndo(); d.color = b.dataset.color; this.settings.colors[d.type === 'line' && d.arrowEnd ? 'arrow' : d.type] = d.color; this.saveSettings(); p.changed(); this.refreshProps(); }));
    $$('[data-go]', box).forEach(a => a.addEventListener('click', () => { p.pause(); p.seek(+a.dataset.go); }));
    $$('[data-ph]', box).forEach(b => b.addEventListener('click', () => { p.select(d); p.addStrokeEvent(b.dataset.ph); this.refreshProps(); }));
    $$('.ev-row', box).forEach(r => r.addEventListener('click', e => {
      const f = +r.dataset.ef;
      if (e.target.closest('[data-evdel]')) { p.pushUndo(); d.events = d.events.filter(x => !(x.f === f && x.k === r.dataset.ek && x.s === r.dataset.es)); p.changed(); this.refreshProps(); return; }
      p.pause(); p.seek(f);
    }));
    $$('[data-x]', box).forEach(b => b.addEventListener('click', () => {
      const x = b.dataset.x;
      if (x === 'del') p.deleteDrawing(d);
      if (x === 'dup') p.duplicate(d);
      if (x === 'calline') this.calibrateLine(d);
      if (x === 'calplane') this.calibratePlane(d);
      if (x === 'flipangle') { p.pushUndo(); [d.pts[1], d.pts[2]] = [d.pts[2], d.pts[1]]; if (d.tracks) [d.tracks[1], d.tracks[2]] = [d.tracks[2], d.tracks[1]]; p.changed(); }
      if (x === 'cstart') { p.pushUndo(); d.start = p.frame; if (d.stop != null && d.stop < d.start) d.stop = null; p.changed(); this.refreshProps(); }
      if (x === 'cstop') { p.pushUndo(); if (d.start == null) d.start = 0; d.stop = Math.max(p.frame, d.start); p.changed(); this.refreshProps(); }
      if (x === 'creset') { p.pushUndo(); d.start = null; d.stop = null; p.changed(); this.refreshProps(); }
      if (x === 'trackrun') { if (!d.trackOn) p.setTracking(d, true); p.runTracking(); }
      if (x === 'trackcut') { p.pushUndo(); d.tracks.forEach(t => t && t.clearAfter(p.frame)); p.changed(); this.refreshProps(); }
      if (x === 'trackclear') { p.clearTracking(d); this.refreshProps(); }
      if (x === 'kin') openAnalysis(this, p, d);
      if (x === 'swim') openSwim(this, p);
      if (x === 'swimcmp') openSwimCompare(this, p);
      if (x === 'autosr') openAutoStroke(this, p);
      if (x === 'sideR' || x === 'sideL') { d.side = x === 'sideL' ? 'L' : 'R'; p.changed(); this.refreshProps(); }
    }));
  }
  focusPropEdit() {
    this.showTab('props');
    setTimeout(() => { const t = $('#tab-props textarea') || $('#tab-props input[data-p="name"]'); if (t) { t.focus(); t.select?.(); } }, 30);
  }

  refreshKeyframes() {
    if (this.tab !== 'keys') return;
    if (this.panelFocused('tab-keys')) { this.highlightKeyframe(); return; }
    const box = $('#tab-keys');
    const p = this.active;
    if (!p || !p.loaded) { box.innerHTML = '<div class="empty">Video yok.</div>'; return; }
    box.innerHTML = `<div class="btnrow"><button class="btn primary" data-k="add">◆ Bu kareyi ekle (K)</button><button class="btn" data-k="slides">Slayt gösterisi…</button></div>
      ${p.keyframes.length ? '' : '<div class="empty muted small">Anahtar kareler, videodaki önemli anları (temas, en yüksek nokta, bırakış…) işaretlemeye yarar. Başlık ve yorum ekleyebilirsin.</div>'}
      <div class="kf-list">${p.keyframes.map(k => `
        <div class="kf" data-id="${k.id}">
          <div class="kf-img" data-go="${k.f}">${k.thumb ? `<img src="${k.thumb}">` : '<div class="kf-ph"></div>'}<span class="kf-t">${p.fmt(k.f)}</span></div>
          <div class="kf-body">
            <input type="text" data-kf="title" value="${escapeHtml(k.title || '')}" placeholder="Başlık (ör. Topa temas)">
            <textarea data-kf="comment" rows="2" placeholder="Yorum…">${escapeHtml(k.comment || '')}</textarea>
            <div class="kf-foot"><span class="muted small">kare #${k.f}</span><span class="sp"></span><button class="btn sm danger" data-kdel>Sil</button></div>
          </div>
        </div>`).join('')}</div>`;
    $('[data-k="add"]', box).onclick = () => p.addKeyframe(p.frame);
    $('[data-k="slides"]', box).onclick = () => this.exportVideoDialog('slides');
    $$('.kf', box).forEach(row => {
      const k = p.keyframes.find(x => x.id === row.dataset.id);
      $('[data-go]', row).onclick = () => { p.pause(); p.seek(k.f); };
      $('[data-kdel]', row).onclick = () => p.removeKeyframe(k);
      $$('[data-kf]', row).forEach(i => {
        i.addEventListener('focus', () => p.pushUndo());
        i.addEventListener('input', () => { k[i.dataset.kf] = i.value; this.writeAutosaveSoon(p); });
      });
    });
    this.highlightKeyframe();
  }
  highlightKeyframe() {
    const p = this.active;
    $$('#tab-keys .kf').forEach(r => { const k = p.keyframes.find(x => x.id === r.dataset.id); r.classList.toggle('cur', !!k && k.f === p.frame); });
  }
  writeAutosaveSoon(p) { clearTimeout(this._asT); this._asT = setTimeout(() => this.writeAutosave(p), 700); }

  refreshDrawingsList() {
    if (this.tab !== 'list') return;
    const box = $('#tab-list');
    const p = this.active;
    if (!p || !p.loaded) { box.innerHTML = '<div class="empty">Video yok.</div>'; return; }
    if (!p.drawings.length) { box.innerHTML = '<div class="empty muted small">Henüz çizim yok.</div>'; return; }
    box.innerHTML = `<div class="dl">${[...p.drawings].reverse().map(d => {
      const r = p.trackRange(d);
      return `<div class="dl-row ${d === p.selected ? 'on' : ''}" data-id="${d.id}"><span class="swatch" style="background:${d.color}"></span>
        <span class="dl-n">${escapeHtml(d.name || TYPE_NAMES[d.type])}</span>${r ? '<span class="tag">takip</span>' : ''}${p.calib.lineId === d.id || p.calib.gridId === d.id ? '<span class="tag">⚖</span>' : ''}
        <span class="sp"></span><span class="muted small">#${d.frame ?? 0}</span><button class="ib sm" data-del title="Sil">${ICONS.close}</button></div>`;
    }).join('')}</div><div class="btnrow"><button class="btn danger" onclick="app.clearAll()">Tümünü sil…</button></div>`;
    $$('.dl-row', box).forEach(r => {
      const d = p.drawings.find(x => x.id === r.dataset.id);
      r.addEventListener('click', e => {
        if (e.target.closest('[data-del]')) { p.deleteDrawing(d); return; }
        if (p.opacity(d, p.frame) <= 0 || (!p.hasTrack(d) && d.vis !== 'always')) { p.pause(); p.seek(d.frame ?? 0); }
        p.select(d);
      });
      r.addEventListener('dblclick', () => { p.select(d); this.showTab('props'); });
    });
  }

  refreshImage() {
    if (this.tab !== 'image') return;
    const box = $('#tab-image');
    const p = this.active;
    if (!p || !p.loaded) { box.innerHTML = '<div class="empty">Video yok.</div>'; return; }
    const a = p.adjust;
    const sl = (k, label) => `<label class="prow"><span>${label}</span><input type="range" min="0" max="250" value="${a[k]}" data-adj="${k}"><output>${a[k]}%</output></label>`;
    box.innerHTML = `
      <div class="sec"><div class="sec-t">Görüntü ayarları</div>${sl('b', 'Parlaklık')}${sl('c', 'Kontrast')}${sl('s', 'Doygunluk')}
        <div class="btnrow"><button class="btn" data-i="reset">Sıfırla</button><button class="btn ${p.view.mirror ? 'on' : ''}" data-i="mirror">Ayna</button><button class="btn" data-i="rotl">⟲ 90°</button><button class="btn" data-i="rotr">⟳ 90°</button></div>
        <div class="btnrow"><button class="btn" data-i="zin">Yakınlaştır</button><button class="btn" data-i="zout">Uzaklaştır</button><button class="btn" data-i="fit">Sığdır</button></div>
        <div class="note">⌘ + kaydırma veya iki parmakla kıstırma: yakınlaştır · Boş alanda sürükle: kaydır · Kaydırma: kare kare ilerle</div></div>
      <div class="sec"><div class="sec-t">Zaman</div>
        <label class="prow"><span>Dosya kare hızı</span><input type="number" step="0.001" min="1" value="${p.fps}" data-i="fps" style="width:90px"> fps</label>
        <label class="prow"><span>Çekim kare hızı</span><input type="number" step="1" min="1" value="${p.captureFps}" data-i="cfps" style="width:90px"> fps</label>
        <div class="note">Yüksek hızlı (slow-motion) kamerayla çekip yavaşlatılmış dosyalarda gerçek çekim hızını (ör. 240) gir; tüm zaman, hız ve ivme değerleri gerçek zamana göre hesaplanır.</div>
        <label class="prow"><span>Zaman biçimi</span><select data-i="tfmt">${[['sec', 'Dakika:saniye,ms'], ['both', 'Zaman + kare no'], ['frames', 'Kare numarası'], ['ms', 'Milisaniye'], ['tc', 'Zaman kodu (ss:dd:sn:kare)']].map(([v, n]) => `<option value="${v}" ${this.settings.timeFmt === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <div class="btnrow"><button class="btn" data-i="t0">Zaman sıfırı = bu kare</button><button class="btn" data-i="t0r" ${p.timeOrigin ? '' : 'disabled'}>Sıfırı kaldır</button></div>
        <div class="note">Zaman sıfırı: #${p.timeOrigin}. Örn. ayağın yerden kesildiği kareyi 0 yaparak olayları o ana göre ölçebilirsin.</div></div>
      <div class="sec"><div class="sec-t">Çalışma alanı</div>
        <div class="note">Başlangıç #${p.zone[0]} (${p.fmt(p.zone[0])}) · Bitiş #${p.zone[1]} (${p.fmt(p.zone[1])})<br>Süre: ${fmtNum((p.zone[1] - p.zone[0]) / p.captureFps, 3)} s</div>
        <div class="btnrow"><button class="btn" data-i="za">Başlangıç = bu kare</button><button class="btn" data-i="zb">Bitiş = bu kare</button><button class="btn" data-i="zr">Sıfırla</button></div></div>`;
    $$('[data-adj]', box).forEach(r => r.addEventListener('input', () => { a[r.dataset.adj] = +r.value; r.nextElementSibling.textContent = r.value + '%'; p.requestRender(); this.writeAutosaveSoon(p); }));
    $$('button[data-i]', box).forEach(b => b.addEventListener('click', () => {
      const x = b.dataset.i;
      if (x === 'reset') { p.adjust = { b: 100, c: 100, s: 100 }; p.changed(); }
      if (x === 'mirror') { p.view.mirror = !p.view.mirror; p.changed(); }
      if (x === 'rotl') this.rotate(-90);
      if (x === 'rotr') this.rotate(90);
      if (x === 'zin') p.zoomAt(1.25);
      if (x === 'zout') p.zoomAt(0.8);
      if (x === 'fit') p.resetView();
      if (x === 't0') this.setTimeOrigin();
      if (x === 't0r') { p.timeOrigin = 0; p.updateTime(); p.changed(); }
      if (x === 'za') p.setZone(p.frame, null);
      if (x === 'zb') p.setZone(null, p.frame);
      if (x === 'zr') p.setZone(0, p.frameCount - 1);
      this.refreshImage();
    }));
    $('[data-i="fps"]', box).addEventListener('change', e => {
      const v = +e.target.value; if (!(v > 0)) return;
      const same = Math.abs(p.captureFps - p.fps) < 0.01;
      p.fps = v; p.fpsManual = true; p.frameCount = Math.max(1, Math.round(p.video.duration * v));
      if (same) p.captureFps = v;
      p.zone = [0, p.frameCount - 1]; p.updateMeta(); p.seek(Math.min(p.frame, p.frameCount - 1)); p.changed(); this.refreshImage();
    });
    $('[data-i="cfps"]', box).addEventListener('change', e => { const v = +e.target.value; if (v > 0) { p.captureFps = v; p.updateMeta(); p.updateTime(); p.changed(); this.refreshImage(); } });
    $('[data-i="tfmt"]', box).addEventListener('change', e => { this.settings.timeFmt = e.target.value; this.saveSettings(); this.players.forEach(x => { x.updateTime(); x.requestRender(); }); this.refreshImage(); });
  }
  rotate(deg) { const p = this.active; p.view.rot = ((p.view.rot + deg) % 360 + 360) % 360; p.resetView(); p.changed(); }
  setTimeOrigin() { const p = this.active; p.timeOrigin = p.frame; p.updateTime(); p.changed(); this.toast(`Zaman sıfırı: kare #${p.frame}`); this.refreshImage(); }
  fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); }

  refreshCalib() {
    if (this.tab !== 'calib') return;
    const box = $('#tab-calib');
    const p = this.active;
    if (!p || !p.loaded) { box.innerHTML = '<div class="empty">Video yok.</div>'; return; }
    const c = p.calib;
    const units = [['m', 'metre (m)'], ['cm', 'santimetre (cm)'], ['mm', 'milimetre (mm)'], ['ft', 'feet (ft)'], ['in', 'inç (in)'], ['yd', 'yard (yd)']];
    const status = c.mode === 'none' ? '<span class="tag warn">Kalibrasyon yok</span> Ölçümler piksel cinsinden.'
      : c.mode === 'line' ? `<span class="tag ok">Çizgi kalibrasyonu</span> ${fmtNum(c.length, 3)} ${c.unit} · 1 ${c.unit} = ${fmtNum(p.pxPerUnit(p.frame), 2)} px`
        : `<span class="tag ok">Düzlem (perspektif)</span> ${fmtNum(c.planeW, 3)} × ${fmtNum(c.planeH, 3)} ${c.unit}`;
    box.innerHTML = `
      <div class="sec"><div class="sec-t">Durum</div><div class="note">${status}</div></div>
      <div class="sec"><div class="sec-t">1) Çizgi ile kalibrasyon</div>
        <div class="note">Uzunluğu bilinen bir nesnenin (ör. 1 m'lik çubuk, engel yüksekliği, saha çizgisi) üzerine <b>Çizgi</b> aracıyla çiz, sonra kalibre et. Kamera hareket alanına dik olmalı.</div>
        <div class="btnrow"><button class="btn primary" data-c="line">Seçili çizgiyle kalibre et…</button><button class="btn" data-c="drawline">Çizgi çiz</button></div></div>
      <div class="sec"><div class="sec-t">2) Düzlem ile (perspektif) kalibrasyon</div>
        <div class="note">Hareket bir yüzeyde (zemin, saha) ve kamera açılıysa: <b>Perspektif ızgara</b> aracıyla köşeleri bilinen dikdörtgene oturt, sonra düzlem kalibrasyonu yap.</div>
        <div class="btnrow"><button class="btn" data-c="plane">Seçili ızgarayı kullan…</button><button class="btn" data-c="drawgrid">Izgara çiz</button></div></div>
      <div class="sec"><div class="sec-t">Birim ve koordinatlar</div>
        <label class="prow"><span>Birim</span><select data-c="unit">${units.map(([v, n]) => `<option value="${v}" ${c.unit === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="prow"><span>Ondalık basamak</span><input type="number" min="0" max="5" value="${c.decimals ?? 2}" data-c="dec" style="width:60px"></label>
        <label class="chk"><input type="checkbox" data-c="axes" ${c.showAxes ? 'checked' : ''}> Koordinat eksenlerini göster</label>
        <div class="btnrow"><button class="btn" data-c="origin">Orijini tıklayarak ayarla</button><button class="btn" data-c="origr" ${c.origin ? '' : 'disabled'}>Varsayılan orijin</button></div>
        <div class="note">Varsayılan orijin görüntünün sol-alt köşesidir; y ekseni yukarı doğru pozitiftir.</div></div>
      <div class="sec"><button class="btn danger wide" data-c="reset">Kalibrasyonu sıfırla</button></div>`;
    $$('button[data-c]', box).forEach(b => b.addEventListener('click', () => {
      const x = b.dataset.c;
      const sel = p.selected;
      if (x === 'line') { if (sel && sel.type === 'line') this.calibrateLine(sel); else { const l = [...p.drawings].reverse().find(d => d.type === 'line'); if (l) { p.select(l); this.calibrateLine(l); } else this.alert('Kalibrasyon', '<p>Önce <b>Çizgi</b> aracıyla uzunluğu bilinen bir nesnenin üzerine çizgi çiz.</p>'); } }
      if (x === 'drawline') this.setTool('line');
      if (x === 'plane') { if (sel && sel.type === 'grid') this.calibratePlane(sel); else { const g = [...p.drawings].reverse().find(d => d.type === 'grid'); if (g) { p.select(g); this.calibratePlane(g); } else this.alert('Kalibrasyon', '<p>Önce <b>Perspektif ızgara</b> aracıyla bir ızgara yerleştir.</p>'); } }
      if (x === 'drawgrid') this.setTool('grid');
      if (x === 'origin') this.startOrigin();
      if (x === 'origr') { p.pushUndo(); c.origin = null; p.changed(); this.refreshCalib(); }
      if (x === 'reset') { p.pushUndo(); p.calib = p.defaultCalib(); p.changed(); this.refreshCalib(); }
    }));
    $('[data-c="unit"]', box).addEventListener('change', e => { p.pushUndo(); c.unit = e.target.value; p.changed(); this.refreshCalib(); });
    $('[data-c="dec"]', box).addEventListener('change', e => { c.decimals = clamp(+e.target.value || 0, 0, 5); p.changed(); });
    $('[data-c="axes"]', box).addEventListener('change', e => { c.showAxes = e.target.checked; p.changed(); });
  }
  startOrigin() { this.mode = 'origin'; this.setStatus('Koordinat orijini için videoda bir noktaya tıkla · Esc: iptal'); }
  async calibrateLine(d) {
    const p = this.active;
    const units = ['m', 'cm', 'mm', 'ft', 'in', 'yd'];
    const cur = p.calib.lineId === d.id ? p.calib.length : '';
    const body = el('div', '', `<p>Bu çizginin gerçek uzunluğunu gir:</p>
      <div class="row"><input type="number" step="any" min="0" class="cl-len" value="${cur}" placeholder="ör. 1" style="width:120px"> <select class="cl-unit">${units.map(u => `<option ${u === p.calib.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      <p class="muted small">Çizgi uzunluğu: ${fmtNum(dist(p.getPt(d, 0, p.frame), p.getPt(d, 1, p.frame)), 1)} piksel</p>`);
    setTimeout(() => $('.cl-len', body).focus(), 50);
    const ok = await this.modal('Çizgi ile kalibrasyon', body, [{ label: 'İptal', value: false }, { label: 'Kalibre et', value: true, primary: true }]);
    if (!ok) return;
    const L = parseFloat(String($('.cl-len', body).value).replace(',', '.'));
    if (!(L > 0)) { this.toast('Geçerli bir uzunluk gir'); return; }
    p.pushUndo();
    Object.assign(p.calib, { mode: 'line', lineId: d.id, length: L, unit: $('.cl-unit', body).value, gridId: null });
    p.calib.k = p.pxPerUnit(p.frame);
    d.measure = true;
    p.changed();
    this.refreshAll();
    this.toast(`Kalibre edildi: 1 ${p.calib.unit} = ${fmtNum(p.calib.k, 2)} px`);
  }
  async calibratePlane(g) {
    const p = this.active;
    const units = ['m', 'cm', 'mm', 'ft', 'in', 'yd'];
    const c = p.calib;
    const body = el('div', '', `<p>Izgaranın temsil ettiği dikdörtgenin gerçek boyutları:</p>
      <div class="row">Genişlik (üst kenar) <input type="number" step="any" class="cp-w" value="${c.gridId === g.id ? c.planeW : ''}" style="width:90px"></div>
      <div class="row">Derinlik (sol kenar) <input type="number" step="any" class="cp-h" value="${c.gridId === g.id ? c.planeH : ''}" style="width:90px"></div>
      <div class="row">Birim <select class="cp-u">${units.map(u => `<option ${u === c.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div>`);
    const ok = await this.modal('Düzlem kalibrasyonu', body, [{ label: 'İptal', value: false }, { label: 'Kalibre et', value: true, primary: true }]);
    if (!ok) return;
    const w = parseFloat(String($('.cp-w', body).value).replace(',', '.')), h = parseFloat(String($('.cp-h', body).value).replace(',', '.'));
    if (!(w > 0 && h > 0)) { this.toast('Geçerli boyutlar gir'); return; }
    p.pushUndo();
    Object.assign(p.calib, { mode: 'plane', gridId: g.id, planeW: w, planeH: h, unit: $('.cp-u', body).value, lineId: null });
    p.changed();
    this.refreshAll();
    this.toast('Düzlem kalibrasyonu yapıldı');
  }
  /* Mesafe işareti: başın geçtiği havuz işaretinin mesafesi */
  async askDistance(p, d) {
    const marks = (d.events || []).filter(e => e.k === 'dist').sort((a, b) => a.f - b.f);
    const last = marks.filter(e => e.f < p.frame).pop();
    const L = this.settings.poolLen || 50;
    const seq = L === 25 ? [0, 5, 10, 15, 20, 25] : [0, 5, 15, 25, 35, 45, 50];
    const all = [];
    for (let lap = 0; lap < 4; lap++) for (const v of seq) { const m = lap * L + v; if (!all.includes(m)) all.push(m); }
    const next = last ? all.find(m => m > last.m) ?? last.m + 5 : 0;
    const body = el('div', '', `<p>Başın geçtiği işaretin, startten itibaren yüzülen mesafesi (m):</p>
      <div class="row"><input type="number" step="any" class="dm" value="${next}" style="width:100px"> m
      <label class="row" style="margin-left:auto">Havuz <select class="dl"><option value="50" ${L === 50 ? 'selected' : ''}>50 m</option><option value="25" ${L === 25 ? 'selected' : ''}>25 m</option></select></label></div>
      <div class="btnrow">${all.filter(m => m <= 4 * L).slice(0, 28).map(m => `<button class="btn sm" data-m="${m}">${m}</button>`).join('')}</div>
      <p class="muted small">Dönüşten sonra mesafe artmaya devam eder (ör. 50 m havuzda dönüşten 5 m sonra = 55 m). Duvara dokunuş/dönüş = 50, 100… Tipik işaretler: 5 m sırtüstü bayrakları, 15 m ipi/şamandıra rengi, 25 m.</p>`);
    $$('[data-m]', body).forEach(b => b.onclick = () => { $('.dm', body).value = b.dataset.m; });
    setTimeout(() => $('.dm', body).select(), 30);
    const ok = await this.modal('Mesafe işareti', body, [{ label: 'İptal', value: false }, { label: 'Ekle', value: true, primary: true }]);
    if (!ok) return;
    this.settings.poolLen = +$('.dl', body).value; this.saveSettings();
    const m = parseFloat(String($('.dm', body).value).replace(',', '.'));
    if (!isFinite(m)) return;
    p.addStrokeEvent('dist', m);
    if (this.tab === 'props') this.refreshProps();
  }
  runTrackSelected() {
    const p = this.active, d = p.selected;
    if (!d || UNTRACKABLE.has(d.type)) { this.toast('Önce takip edilecek bir çizim seç'); return; }
    if (!d.trackOn) p.setTracking(d, true);
    p.runTracking();
  }
  async clearAll() {
    const p = this.active;
    if (!p.drawings.length) return;
    if (!(await this.confirm('Tüm çizimleri sil', `<p>${p.drawings.length} çizim silinecek. (Geri al ile geri getirebilirsin.)</p>`, 'Sil'))) return;
    p.pushUndo();
    p.drawings = []; p.selected = null;
    if (p.calib.lineId || p.calib.gridId) { p.calib.lineId = null; p.calib.gridId = null; }
    p.changed(); this.refreshAll();
  }
  async openPrefs() {
    const s = this.settings;
    const body = el('div', 'prefs', `
      <label class="prow"><span>Yeni çizimlerin görünürlüğü</span><select class="pf-vis"><option value="always">Her zaman</option><option value="fade">Solarak</option><option value="frame">Sadece o karede</option></select></label>
      <label class="chk"><input type="checkbox" class="pf-kf"> Çizim eklendiğinde anahtar kare oluştur</label>
      <label class="chk"><input type="checkbox" class="pf-sticky"> Araç çizimden sonra seçili kalsın</label>
      <div class="sec-t" style="margin-top:12px">Takip</div>
      <label class="prow"><span>Şablon yarıçapı (px)</span><input type="number" class="pf-tpl" min="4" max="40" style="width:70px"></label>
      <label class="prow"><span>Arama yarıçapı (px)</span><input type="number" class="pf-sr" min="6" max="120" style="width:70px"></label>
      <label class="prow"><span>Min. benzerlik (0–1)</span><input type="number" class="pf-min" min="0" max="1" step="0.05" style="width:70px"></label>
      <p class="muted small">Hızlı hareket eden nesneler için arama yarıçapını artır; küçük işaretler için şablonu küçült.</p>
      <div class="sec-t" style="margin-top:12px">Veriler</div>
      <button class="btn danger pf-clear">Tüm otomatik kayıtları temizle</button>`);
    $('.pf-vis', body).value = s.defaultVis;
    $('.pf-kf', body).checked = s.autoKeyframe;
    $('.pf-sticky', body).checked = s.stickyTools;
    $('.pf-tpl', body).value = s.trackTpl; $('.pf-sr', body).value = s.trackSearch; $('.pf-min', body).value = s.trackMin;
    $('.pf-clear', body).onclick = () => { try { Object.keys(localStorage).filter(k => k.startsWith('klab:auto:')).forEach(k => localStorage.removeItem(k)); this.toast('Otomatik kayıtlar silindi'); } catch (e) { /* */ } };
    const ok = await this.modal('Tercihler', body, [{ label: 'İptal', value: false }, { label: 'Kaydet', value: true, primary: true }]);
    if (!ok) return;
    s.defaultVis = $('.pf-vis', body).value;
    s.autoKeyframe = $('.pf-kf', body).checked;
    s.stickyTools = $('.pf-sticky', body).checked;
    s.trackTpl = clamp(+$('.pf-tpl', body).value || 10, 4, 40);
    s.trackSearch = clamp(+$('.pf-sr', body).value || 24, 6, 120);
    s.trackMin = clamp(+$('.pf-min', body).value, 0, 1);
    this.saveSettings();
  }

  /* ---------------- Proje & otomatik kayıt ---------------- */
  autosaveKey(p) { return p.file ? `klab:auto:${p.file.name}:${p.file.size}` : null; }
  writeAutosave(p) {
    const k = this.autosaveKey(p);
    if (!k || !p.loaded) return;
    try {
      if (!p.drawings.length && !p.keyframes.length && p.calib.mode === 'none') localStorage.removeItem(k);
      else localStorage.setItem(k, JSON.stringify(p.toProject()));
    } catch (e) { /* kota */ }
  }
  readAutosave(p) { try { const k = this.autosaveKey(p); return k ? JSON.parse(localStorage.getItem(k) || 'null') : null; } catch (e) { return null; } }
  saveProject() {
    const p = this.active;
    if (!p.loaded) { this.toast('Önce video aç'); return; }
    const blob = new Blob([JSON.stringify(p.toProject(), null, 1)], { type: 'application/json' });
    download(blob, `${baseName(p.file.name)}.klab.json`);
    this.toast('Proje kaydedildi (İndirilenler klasörü)');
  }
  async loadProjectFile(file, p) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { this.alert('Proje açılamadı', '<p>Dosya geçerli bir KineLab projesi değil.</p>'); return; }
    if (data.app !== 'KineLab') { this.alert('Proje açılamadı', '<p>Dosya geçerli bir KineLab projesi değil.</p>'); return; }
    p = p || this.active;
    if (!p.loaded) {
      this._pendingProject = data;
      await this.alert('Video gerekli', `<p>Bu proje <b>${escapeHtml(data.video?.name || 'bir video')}</b> için hazırlanmış. Şimdi o videoyu seç.</p>`);
      this.openVideoDialog(p);
      const wait = setInterval(() => { if (p.loaded && this._pendingProject) { clearInterval(wait); p.applyProject(this._pendingProject); this._pendingProject = null; this.refreshAll(); } }, 300);
      setTimeout(() => clearInterval(wait), 120000);
      return;
    }
    if (data.video && p.file && data.video.name !== p.file.name) {
      if (!(await this.confirm('Farklı video', `<p>Proje <b>${escapeHtml(data.video.name)}</b> için kaydedilmiş, açık video <b>${escapeHtml(p.file.name)}</b>. Yine de yüklensin mi?</p>`, 'Yükle'))) return;
    }
    p.applyProject(data);
    this.refreshAll();
  }

  /* ---------------- Dışa aktarma ---------------- */
  needVideo() { if (!this.active?.loaded) { this.toast('Önce video aç'); return false; } return true; }
  async exportPNG() {
    if (!this.needVideo()) return;
    const p = this.active;
    p.pause();
    await p.seekAsync(p.frame);
    const c = p.renderToCanvas(4096);
    download(await canvasBlob(c), `${baseName(p.file.name)}_kare${p.frame}.png`);
    this.toast('Kare kaydedildi');
  }
  async copyFrame() {
    if (!this.needVideo()) return;
    const p = this.active;
    try {
      const c = p.renderToCanvas(2560);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob(c) })]);
      this.toast('Kare panoya kopyalandı');
    } catch (e) { this.toast('Panoya kopyalanamadı — PNG olarak kaydet'); }
  }
  async exportSequence() {
    if (!this.needVideo()) return;
    const p = this.active;
    const body = el('div', '', `
      <label class="prow"><span>Aralık</span><select class="sq-r"><option value="zone">Çalışma alanı (#${p.zone[0]}–#${p.zone[1]})</option><option value="kf">Sadece anahtar kareler (${p.keyframes.length})</option></select></label>
      <label class="prow"><span>Her kaç karede bir</span><input type="number" class="sq-n" min="1" value="${Math.max(1, Math.round((p.zone[1] - p.zone[0]) / 60))}" style="width:70px"></label>
      <label class="prow"><span>Biçim</span><select class="sq-f"><option value="jpg">JPEG (küçük)</option><option value="png">PNG (kayıpsız)</option></select></label>
      <label class="prow"><span>Maks. genişlik</span><select class="sq-w"><option>1280</option><option selected>1920</option><option>3840</option></select></label>`);
    if (!(await this.modal('Görüntü dizisi dışa aktar', body, [{ label: 'İptal', value: false }, { label: 'Dışa aktar', value: true, primary: true }]))) return;
    const n = Math.max(1, +$('.sq-n', body).value || 1), fmt = $('.sq-f', body).value, maxW = +$('.sq-w', body).value;
    const frames = $('.sq-r', body).value === 'kf' ? p.keyframes.map(k => k.f) : (() => { const a = []; for (let f = p.zone[0]; f <= p.zone[1]; f += n) a.push(f); return a; })();
    if (!frames.length) { this.toast('Dışa aktarılacak kare yok'); return; }
    p.pause();
    const prog = this.progress('Görüntü dizisi hazırlanıyor…');
    const files = [];
    const c = document.createElement('canvas');
    const f0 = p.frame;
    for (let i = 0; i < frames.length && !prog.cancelled; i++) {
      await p.seekAsync(frames[i]);
      p.renderToCanvas(maxW, c);
      const b = await canvasBlob(c, fmt === 'png' ? 'image/png' : 'image/jpeg', 0.9);
      files.push({ name: `${baseName(p.file.name)}_${String(frames[i]).padStart(6, '0')}.${fmt}`, data: new Uint8Array(await b.arrayBuffer()) });
      prog.set((i + 1) / frames.length, `${i + 1} / ${frames.length}`);
    }
    prog.close();
    await p.seekAsync(f0);
    if (prog.cancelled) return;
    download(zipBlob(files), `${baseName(p.file.name)}_kareler.zip`);
    this.toast(`${files.length} kare ZIP olarak kaydedildi`);
  }
  pickMime() {
    const c = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return c.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  }
  async record(canvas, fps, run, prog) {
    const mime = this.pickMime();
    if (!window.MediaRecorder || !canvas.captureStream) { this.alert('Desteklenmiyor', '<p>Bu tarayıcı video kaydını desteklemiyor. Safari veya Chrome\'un güncel sürümünü kullan.</p>'); return null; }
    const stream = canvas.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: Math.min(40e6, canvas.width * canvas.height * fps * 0.15) });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(r => { rec.onstop = r; });
    rec.start(500);
    try { await run(); } finally { rec.stop(); }
    await stopped;
    stream.getTracks().forEach(t => t.stop());
    if (prog?.cancelled) return null;
    const type = rec.mimeType || mime || 'video/webm';
    return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
  }
  async exportVideoDialog(kind) {
    if (!this.needVideo()) return;
    const p = this.active;
    if (kind === 'slides' && !p.keyframes.length) { this.alert('Slayt gösterisi', '<p>Önce anahtar kare ekle (K tuşu veya ◆ düğmesi).</p>'); return; }
    const titles = { video: 'Çizimli video dışa aktar', pause: 'Anahtar karelerde duraklayan video', slides: 'Anahtar kare slayt gösterisi' };
    const body = el('div', '', `
      ${kind !== 'slides' ? `<label class="prow"><span>Aralık</span><span>Çalışma alanı: #${p.zone[0]} – #${p.zone[1]} (${fmtNum((p.zone[1] - p.zone[0]) / p.fps, 2)} s dosya süresi)</span></label>
      <label class="prow"><span>Oynatma hızı (%)</span><input type="number" class="ev-sp" min="5" max="200" step="5" value="${Math.round(p.speed * 100)}" style="width:80px"></label>` : ''}
      ${kind !== 'video' ? `<label class="prow"><span>Her anahtar karede bekleme (s)</span><input type="number" class="ev-hold" min="0.5" max="30" step="0.5" value="${kind === 'slides' ? 3 : 2}" style="width:80px"></label>` : ''}
      <label class="prow"><span>Maks. genişlik</span><select class="ev-w"><option>1280</option><option selected>1920</option><option>2560</option></select></label>
      <p class="muted small">Video gerçek zamanlı olarak kaydedilir (düşük hızda süre uzar). Kayıt bitene kadar bu pencereyi ön planda tut. Çıktı biçimi: ${this.pickMime().includes('mp4') ? 'MP4' : 'WEBM'}.</p>`);
    if (!(await this.modal(titles[kind], body, [{ label: 'İptal', value: false }, { label: 'Kaydı başlat', value: true, primary: true }]))) return;
    const speed = kind !== 'slides' ? clamp((+$('.ev-sp', body).value || 100) / 100, 0.05, 2) : 1;
    const hold = kind !== 'video' ? (+$('.ev-hold', body).value || 2) : 0;
    const maxW = +$('.ev-w', body).value;
    p.pause();
    const fBack = p.frame;
    const prog = this.progress('Video kaydediliyor…');
    const canvas = document.createElement('canvas');
    await p.seekAsync(kind === 'slides' ? p.keyframes[0].f : p.zone[0]);
    p.renderToCanvas(maxW, canvas);
    const fps = Math.min(60, Math.round(p.fps * speed) || 30) || 30;
    this.exporting = true;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const holdFor = async (sec) => {
      const t0 = performance.now();
      while (performance.now() - t0 < sec * 1000 && !prog.cancelled) { p.renderToCanvas(maxW, canvas); await new Promise(r => requestAnimationFrame(r)); }
    };
    const res = await this.record(canvas, Math.max(fps, 25), async () => {
      if (kind === 'slides') {
        for (let i = 0; i < p.keyframes.length && !prog.cancelled; i++) {
          await p.seekAsync(p.keyframes[i].f);
          await holdFor(hold);
          prog.set((i + 1) / p.keyframes.length, `${i + 1} / ${p.keyframes.length}`);
        }
        return;
      }
      const v = p.video;
      const kfs = kind === 'pause' ? p.keyframes.map(k => k.f).filter(f => f > p.zone[0] && f <= p.zone[1]).sort((a, b) => a - b) : [];
      if (kind === 'pause' && p.keyframes.some(k => k.f === p.zone[0])) await holdFor(hold);
      let next = 0;
      v.playbackRate = clamp(speed, 0.0625, 16);
      const playUntil = async (endF) => {
        await v.play().catch(() => {});
        while (!prog.cancelled) {
          const f = p.frameOfTime(v.currentTime);
          p.frame = f;
          p.renderToCanvas(maxW, canvas);
          prog.set((f - p.zone[0]) / Math.max(1, p.zone[1] - p.zone[0]), p.fmt(f));
          if (f >= endF || v.ended) break;
          await new Promise(r => ('requestVideoFrameCallback' in v ? v.requestVideoFrameCallback(() => r()) : requestAnimationFrame(r)));
        }
        v.pause();
      };
      while (!prog.cancelled) {
        const target = next < kfs.length ? kfs[next] : p.zone[1];
        await playUntil(target);
        if (next < kfs.length) {
          await p.seekAsync(kfs[next]);
          await holdFor(hold);
          next++;
          v.currentTime = p.timeOfFrame(kfs[next - 1]);
          await wait(30);
        } else break;
      }
    }, prog);
    this.exporting = false;
    prog.close();
    p.shownFrame = null;
    await p.seekAsync(fBack);
    p.updateTime();
    if (!res) return;
    download(res.blob, `${baseName(p.file.name)}_${kind === 'slides' ? 'slayt' : kind === 'pause' ? 'duraklamali' : 'analiz'}.${res.ext}`);
    this.toast('Video kaydedildi (İndirilenler klasörü)');
  }
  async exportSideBySide() {
    if (!this.dualReady()) { this.alert('Yan yana video', '<p>Bu özellik için iki video açık olmalı (Dosya ▸ İkinci videoyu yan yana aç).</p>'); return; }
    const [L, R] = this.players;
    const body = el('div', '', `
      <label class="prow"><span>Oynatma hızı (%)</span><input type="number" class="sb-sp" min="5" max="200" step="5" value="${Math.round(L.speed * 100)}" style="width:80px"></label>
      <label class="prow"><span>Yükseklik</span><select class="sb-h"><option>540</option><option selected>720</option><option>1080</option></select></label>
      <p class="muted small">Sol videonun çalışma alanı boyunca, senkron noktalarına göre hizalanmış iki video yan yana kaydedilir.</p>`);
    if (!(await this.modal('Yan yana video', body, [{ label: 'İptal', value: false }, { label: 'Kaydı başlat', value: true, primary: true }]))) return;
    const speed = clamp((+$('.sb-sp', body).value || 100) / 100, 0.05, 2);
    const Hh = +$('.sb-h', body).value;
    L.pause(); R.pause();
    const [lw, lh] = L.rotDims(), [rw, rh] = R.rotDims();
    const wl = Math.round(lw * Hh / lh / 2) * 2, wr = Math.round(rw * Hh / rh / 2) * 2;
    const out = document.createElement('canvas'); out.width = wl + wr; out.height = Hh;
    const ox = out.getContext('2d');
    const cl = document.createElement('canvas'), cr = document.createElement('canvas');
    const compose = () => {
      L.renderToCanvas(wl, cl); R.renderToCanvas(wr, cr);
      ox.fillStyle = '#000'; ox.fillRect(0, 0, out.width, out.height);
      ox.drawImage(cl, 0, 0, wl, Hh); ox.drawImage(cr, wl, 0, wr, Hh);
      ox.fillStyle = 'rgba(255,255,255,.6)'; ox.fillRect(wl - 1, 0, 2, Hh);
    };
    await L.seekAsync(L.zone[0]);
    await R.seekAsync(clamp(this.mapFrame(L, R, L.zone[0]), 0, R.frameCount - 1));
    compose();
    const prog = this.progress('Yan yana video kaydediliyor…');
    this.exporting = true;
    const res = await this.record(out, 30, async () => {
      const rl = clamp(speed, 0.0625, 16);
      const realRate = (speed * L.fileFps) / L.captureFps;
      L.video.playbackRate = rl;
      R.video.playbackRate = clamp((realRate * R.captureFps) / R.fileFps, 0.0625, 16);
      await Promise.all([L.video.play().catch(() => {}), R.video.play().catch(() => {})]);
      while (!prog.cancelled) {
        const f = L.frameOfTime(L.video.currentTime);
        L.frame = f;
        const exp = this.mapFrame(L, R, f);
        R.frame = R.frameOfTime(R.video.currentTime);
        if (exp >= 0 && exp < R.frameCount && Math.abs(R.frame - exp) > 2) R.video.currentTime = R.timeOfFrame(exp);
        compose();
        prog.set((f - L.zone[0]) / Math.max(1, L.zone[1] - L.zone[0]), L.fmt(f));
        if (f >= L.zone[1] || L.video.ended) break;
        await new Promise(r => requestAnimationFrame(r));
      }
      L.video.pause(); R.video.pause();
    }, prog);
    this.exporting = false;
    prog.close();
    L.shownFrame = R.shownFrame = null;
    await L.seekAsync(L.frame); await R.seekAsync(R.frame);
    if (!res) return;
    download(res.blob, `${baseName(L.file.name)}_ve_${baseName(R.file.name)}.${res.ext}`);
    this.toast('Yan yana video kaydedildi');
  }
  exportData(kind) {
    if (!this.needVideo()) return;
    const p = this.active;
    const filt = { on: this.settings.filterOn, fc: this.settings.filterFc };
    const sheets = measurementSheets(p, filt);
    for (const d of p.drawings.filter(x => x.type === 'stroke' && (x.events || []).length)) {
      const pts = kinSources(p).filter(s => s.kind === 'point');
      const src = pts.find(s => /kalça|hip/i.test(s.label)) || pts.find(s => s.d.type === 'track') || null;
      sheets.push(...swimSheets(p, d, src, filt));
    }
    const base = baseName(p.file.name);
    if (kind === 'xlsx') download(xlsxBlob(sheets), `${base}_veriler.xlsx`);
    else {
      const rows = [];
      sheets.forEach(s => { rows.push([`## ${s.name}`]); rows.push(...s.rows); rows.push([]); });
      download(csvBlob(rows), `${base}_veriler.csv`);
    }
    this.toast('Veriler dışa aktarıldı');
  }

  /* ---------------- Kısayollar ---------------- */
  bindKeys() {
    document.addEventListener('keydown', e => {
      const tag = e.target.tagName;
      const typing = /INPUT|TEXTAREA|SELECT/.test(tag) && !(e.target.type === 'range' || e.target.type === 'checkbox');
      const p = this.active;
      const meta = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        if ($('#modal-root .modal')) return;
        if (typing) { e.target.blur(); return; }
        if (p.creating) p.cancelCreate();
        else if (this.mode) { this.mode = null; this.setStatus(''); }
        else if (p.selected) p.select(null);
        this.setTool('select');
        return;
      }
      if (typing || $('#modal-root .modal')) return;
      if (meta) {
        const k = e.key.toLowerCase();
        if (k === 'z') { e.preventDefault(); e.shiftKey ? p.redo() : p.undo(); return; }
        if (k === 'y') { e.preventDefault(); p.redo(); return; }
        if (k === 's') { e.preventDefault(); this.saveProject(); return; }
        if (k === 'o') { e.preventDefault(); this.openVideoDialog(p); return; }
        if (k === 'd') { e.preventDefault(); p.duplicate(p.selected); return; }
        if (k === 'e' && e.shiftKey) { e.preventDefault(); this.exportPNG(); return; }
        if (k === 'c' && e.shiftKey) { e.preventDefault(); this.copyFrame(); return; }
        if (k === 'f' && e.ctrlKey && e.metaKey) { e.preventDefault(); this.fullscreen(); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); p.jumpKeyframe(-1); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); p.jumpKeyframe(1); return; }
        if (e.key === '=' || e.key === '+') { e.preventDefault(); p.zoomAt(1.25); return; }
        if (e.key === '-') { e.preventDefault(); p.zoomAt(0.8); return; }
        if (e.key === '0') { e.preventDefault(); p.resetView(); return; }
        return;
      }
      switch (e.key) {
        case ' ': e.preventDefault(); if (this.linked && this.dualReady()) this.togglePlayBoth(); else p.togglePlay(); return;
        case 'ArrowLeft': e.preventDefault(); p.step(e.shiftKey ? -10 : -1); return;
        case 'ArrowRight': e.preventDefault(); p.step(e.shiftKey ? 10 : 1); return;
        case 'ArrowUp': e.preventDefault(); p.setSpeed(p.speed + 0.05); return;
        case 'ArrowDown': e.preventDefault(); p.setSpeed(p.speed - 0.05); return;
        case 'Home': e.preventDefault(); p.pause(); p.seek(p.zone[0]); return;
        case 'End': e.preventDefault(); p.pause(); p.seek(p.zone[1]); return;
        case 'Delete': case 'Backspace': e.preventDefault(); p.deleteDrawing(p.selected); return;
        case 'Enter': if (p.creating) { e.preventDefault(); p.finishPoly(); } return;
        case 'Tab': if (this.players.length > 1) { e.preventDefault(); this.setActive(this.other(p)); } return;
        case '[': p.setZone(p.frame, null); return;
        case ']': p.setZone(null, p.frame); return;
        case '+': case '=': p.zoomAt(1.25); return;
        case '-': p.zoomAt(0.8); return;
        case '?': this.help(); return;
      }
      const ph = SWIM_PHASES.find(x => x.key === e.key);
      if (ph) { e.preventDefault(); p.addStrokeEvent(ph.k); if (this.tab === 'props') this.refreshProps(); return; }
      if (e.key === '0') { p.toggleStrokeSide(); if (this.tab === 'props') this.refreshProps(); return; }
      const k = e.key.toUpperCase();
      if (k === 'K') { p.addKeyframe(p.frame); return; }
      if (k === 'D') { p.jumpCycle(e.shiftKey ? -1 : 1); return; }
      if (k === 'F') { p.resetView(); return; }
      if (k === 'B') { openAnalysis(this, p); return; }
      const t = TOOLS.find(x => x !== '|' && x.key === k);
      if (t) this.setTool(t.id);
    });
  }

  /* ---------------- Arayüz yardımcıları ---------------- */
  setStatus(t) { $('#status').textContent = t || ''; }
  toast(msg, ms = 2600) {
    const old = $$('#toasts .toast');
    if (old.length >= 3) old.slice(0, old.length - 2).forEach(x => x.remove());
    const t = el('div', 'toast', escapeHtml(msg));
    $('#toasts').appendChild(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms);
  }
  modal(title, body, buttons, opt = {}) {
    return new Promise(resolve => {
      const root = $('#modal-root');
      const back = el('div', 'modal-back');
      const m = el('div', 'modal' + (opt.wide ? ' wide' : ''));
      m.innerHTML = `<div class="modal-h"><b>${escapeHtml(title)}</b><button class="ib sm" data-close>${ICONS.close}</button></div><div class="modal-b"></div><div class="modal-f"></div>`;
      const b = $('.modal-b', m);
      if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
      const done = v => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      buttons.forEach(bt => {
        const x = el('button', 'btn' + (bt.primary ? ' primary' : '') + (bt.danger ? ' danger' : ''), escapeHtml(bt.label));
        x.onclick = () => done(bt.value);
        $('.modal-f', m).appendChild(x);
      });
      $('[data-close]', m).onclick = () => done(buttons.find(x => !x.primary)?.value ?? null);
      const onKey = e => {
        if (e.key === 'Escape') { e.stopPropagation(); done(buttons.find(x => !x.primary)?.value ?? null); }
        if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && !opt.wide) { const pr = buttons.find(x => x.primary); if (pr) { e.preventDefault(); done(pr.value); } }
      };
      document.addEventListener('keydown', onKey, true);
      back.addEventListener('pointerdown', e => { if (e.target === back) done(buttons.find(x => !x.primary)?.value ?? null); });
      back.appendChild(m);
      root.appendChild(back);
    });
  }
  alert(title, html) { return this.modal(title, html, [{ label: 'Tamam', value: true, primary: true }]); }
  confirm(title, html, okLabel = 'Tamam', cancelLabel = 'İptal') { return this.modal(title, html, [{ label: cancelLabel, value: false }, { label: okLabel, value: true, primary: true }]); }
  progress(title) {
    const back = el('div', 'modal-back');
    back.innerHTML = `<div class="modal"><div class="modal-h"><b>${escapeHtml(title)}</b></div><div class="modal-b"><div class="bar"><div></div></div><div class="muted small pg-t">&nbsp;</div></div><div class="modal-f"><button class="btn">İptal</button></div></div>`;
    $('#modal-root').appendChild(back);
    const o = {
      cancelled: false,
      set(f, t) { $('.bar div', back).style.width = `${clamp(f, 0, 1) * 100}%`; if (t) $('.pg-t', back).textContent = t; },
      close() { back.remove(); },
    };
    $('.modal-f .btn', back).onclick = () => { o.cancelled = true; };
    return o;
  }
  help() {
    const k = (a, b) => `<tr><td><kbd>${a}</kbd></td><td>${b}</td></tr>`;
    this.modal('KineLab — kullanım', `
      <div class="help">
      <div>
        <h4>Başlarken</h4>
        <ol><li><b>Dosya ▸ Video aç</b> veya videoyu pencereye sürükle.</li>
        <li>Kare kare ilerlemek için <kbd>←</kbd> <kbd>→</kbd> veya fare tekerleği/izleme dörtgeni.</li>
        <li>Soldaki araçlarla çiz, ölç. Seçili çizimin ayarları sağdaki <b>Özellikler</b> sekmesinde.</li>
        <li>Gerçek birimler için <b>Ölçüm</b> sekmesinden kalibrasyon yap.</li>
        <li>Nokta takibi için <b>Yörünge</b> aracı → ▶. Grafikler: <b>Analiz ▸ Kinematik</b>.</li>
        <li>İki videoyu karşılaştırmak için <b>Dosya ▸ İkinci videoyu yan yana aç</b>; ortak olayı (ör. topa temas) her iki videoda bulup <b>Senkron noktası</b>'na bas.</li></ol>
        <p class="muted small">Analizler bu bilgisayarda otomatik kaydedilir; aynı videoyu tekrar açınca geri yüklemeyi önerir. Paylaşmak için <b>Analiz projesini kaydet</b> (.klab.json).</p>
      </div>
      <div><h4>Kısayollar</h4><table>
        ${k('Boşluk', 'Oynat / duraklat')}${k('← →', '1 kare geri / ileri')}${k('⇧ ← →', '10 kare')}${k('⌘ ← →', 'Önceki / sonraki anahtar kare')}
        ${k('↑ ↓', 'Hızı artır / azalt')}${k('Home End', 'Çalışma alanı başı / sonu')}${k('[ ]', 'Çalışma alanı başlangıç / bitiş')}
        ${k('K', 'Anahtar kare ekle')}${k('⌘ Z / ⇧⌘Z', 'Geri al / yinele')}${k('⌫', 'Seçili çizimi sil')}${k('⌘ D', 'Çoğalt')}
        ${k('⌘ kaydır / kıstır', 'Yakınlaştır')}${k('F', 'Sığdır')}${k('⌥ + sürükle', 'Kaydır')}${k('⇧ + sürükle', 'Açıyı 45°\'ye kilitle')}
        ${k('B', 'Kinematik grafikler')}${k('1 … 7', 'Yüzme: giriş, kavrama, çekiş, itiş, çıkış, vuruş, nefes')}${k('8', 'Yüzme: bölüm başı (karşılaştırma için)')}${k('9', 'Yüzme: mesafe işareti (hareketli kamera)')}${k('D / ⇧D', 'Yüzme: tahmini sonraki / önceki döngü')}${k('0', 'Yüzme: sağ/sol kol')}${k('Tab', 'Etkin ekranı değiştir')}${k('⌘ S', 'Projeyi kaydet')}${k('⇧⌘E', 'Kareyi PNG kaydet')}
        ${TOOLS.filter(t => t !== '|').map(t => k(t.key, t.name)).join('')}
      </table></div></div>`, [{ label: 'Kapat', value: true, primary: true }], { wide: true });
  }
}

window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });

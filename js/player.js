'use strict';
/* KineLab — oynatıcı: video, görünüm, çizimler, zaman çizelgesi, takip, ölçüm */

class Player {
  constructor(app, idx) {
    this.app = app;
    this.idx = idx;
    this.loaded = false;
    this.file = null;
    this.fps = 30; this.fileFps = 30; this.captureFps = 30;
    this.frameCount = 1; this.frame = 0;
    this.vw = 1; this.vh = 1;
    this.zone = [0, 0];
    this.loop = true; this.speed = 1; this.playing = false;
    this.drawings = []; this.keyframes = [];
    this.selected = null;
    this.timeOrigin = 0;
    this.syncFrame = 0;
    this.view = { zoom: 1, pan: [0, 0], mirror: false, rot: 0 };
    this.adjust = { b: 100, c: 100, s: 100 };
    this.calib = this.defaultCalib();
    this.undoStack = []; this.redoStack = [];
    this.creating = null; this.drag = null;
    this.wheelAcc = 0;
    this.tracking = false;
    this._seekWaiters = []; this._seeking = false; this._target = null;
    this.buildDom();
  }

  defaultCalib() { return { mode: 'none', unit: 'cm', k: 1, length: 1, lineId: null, gridId: null, planeW: 1, planeH: 1, quad: null, origin: null, showAxes: false, decimals: 2 }; }

  /* ---------------- DOM ---------------- */
  buildDom() {
    const root = this.el = el('div', 'player');
    root.innerHTML = `
      <div class="pl-head"><span class="pl-dot"></span><span class="pl-name">Video yok</span><span class="pl-meta"></span><span class="sp"></span>
        <button class="ib sm" data-a="openv" title="Bu ekrana video aç">${ICONS.open}</button>
        <button class="ib sm" data-a="close" title="Bu ekranı kapat">${ICONS.close}</button></div>
      <div class="pl-stage">
        <canvas class="pl-canvas"></canvas>
        <div class="pl-drop"><div class="pl-drop-in">
          <div class="pl-drop-ic">${ICONS.open}</div>
          <div>Videoyu buraya sürükleyip bırak</div>
          <button class="btn primary" data-a="openv">Video aç…</button>
          <div class="muted small">MP4 · MOV · M4V · WEBM</div></div></div>
        <div class="pl-badge"></div>
      </div>
      <canvas class="pl-timeline"></canvas>
      <div class="pl-controls">
        <button class="ib" data-a="start" title="Başa git (Home)">${ICONS.first}</button>
        <button class="ib" data-a="prevkf" title="Önceki anahtar kare (⌘←)">${ICONS.prevkf}</button>
        <button class="ib" data-a="back" title="1 kare geri (←)">${ICONS.stepb}</button>
        <button class="ib play" data-a="play" title="Oynat / Duraklat (Boşluk)">${ICONS.play}</button>
        <button class="ib" data-a="fwd" title="1 kare ileri (→)">${ICONS.stepf}</button>
        <button class="ib" data-a="nextkf" title="Sonraki anahtar kare (⌘→)">${ICONS.nextkf}</button>
        <button class="ib" data-a="end" title="Sona git (End)">${ICONS.last}</button>
        <button class="ib tog" data-a="loop" title="Döngü">${ICONS.loop}</button>
        <div class="speed" title="Oynatma hızı (yavaş çekim)"><input type="range" min="5" max="200" step="5" value="100"><span class="speed-lbl">100%</span></div>
        <div class="time"><span class="t-cur">0:00,000</span><span class="t-dur"></span></div>
        <span class="sp"></span>
        <button class="ib" data-a="kf" title="Anahtar kare ekle (K)">${ICONS.kf}</button>
        <button class="ib" data-a="zin" title="Çalışma alanı başlangıcını buraya al ( [ )">${ICONS.zin}</button>
        <button class="ib" data-a="zout" title="Çalışma alanı bitişini buraya al ( ] )">${ICONS.zout}</button>
        <button class="ib" data-a="zreset" title="Çalışma alanını sıfırla">${ICONS.zreset}</button>
        <button class="ib" data-a="sync" title="Senkron noktasını bu kareye ayarla">${ICONS.sync}</button>
        <button class="ib" data-a="mute" title="Ses aç/kapat">${ICONS.mute}</button>
      </div>`;
    this.stage = $('.pl-stage', root);
    this.canvas = $('.pl-canvas', root);
    this.ctx = this.canvas.getContext('2d');
    this.tl = $('.pl-timeline', root);
    this.tlx = this.tl.getContext('2d');
    this.drop = $('.pl-drop', root);
    this.badge = $('.pl-badge', root);

    const v = this.video = document.createElement('video');
    v.playsInline = true; v.preload = 'auto'; v.muted = true;
    v.className = 'hidden-video';
    root.appendChild(v);
    v.addEventListener('seeked', () => this.onSeeked());
    v.addEventListener('loadeddata', () => this.requestRender());
    v.addEventListener('ended', () => { if (this.playing) this.onReachEnd(); });

    root.addEventListener('pointerdown', () => this.app.setActive(this), true);
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (b) this.onAction(b.dataset.a);
    });
    const sp = $('.speed input', root);
    sp.addEventListener('input', () => this.setSpeed(sp.value / 100));

    // sürükle-bırak
    root.addEventListener('dragover', e => { e.preventDefault(); root.classList.add('dragging'); });
    root.addEventListener('dragleave', () => root.classList.remove('dragging'));
    root.addEventListener('drop', e => {
      e.preventDefault(); root.classList.remove('dragging');
      const f = e.dataTransfer.files[0];
      if (!f) return;
      if (/\.(json|klab)$/i.test(f.name)) this.app.loadProjectFile(f, this);
      else this.loadFile(f);
    });

    // tuval olayları
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this.onDown(e));
    c.addEventListener('pointermove', e => this.onMove(e));
    c.addEventListener('pointerup', e => this.onUp(e));
    c.addEventListener('pointercancel', e => this.onUp(e));
    c.addEventListener('dblclick', e => this.onDbl(e));
    c.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());

    // zaman çizelgesi
    this.tl.addEventListener('pointerdown', e => this.tlDown(e));
    this.tl.addEventListener('pointermove', e => this.tlMove(e));
    this.tl.addEventListener('pointerup', e => { this.tlDrag = null; this.tl.releasePointerCapture?.(e.pointerId); });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.stage);
    this.ro.observe(this.tl);
  }

  onAction(a) {
    switch (a) {
      case 'openv': this.app.openVideoDialog(this); break;
      case 'close': this.app.closePlayer(this); break;
      case 'start': this.pause(); this.seek(this.zone[0]); break;
      case 'end': this.pause(); this.seek(this.zone[1]); break;
      case 'back': this.step(-1); break;
      case 'fwd': this.step(1); break;
      case 'play': this.togglePlay(); break;
      case 'prevkf': this.jumpKeyframe(-1); break;
      case 'nextkf': this.jumpKeyframe(1); break;
      case 'loop': this.loop = !this.loop; this.updateControls(); this.changed(); break;
      case 'kf': this.addKeyframe(this.frame); break;
      case 'zin': this.setZone(this.frame, null); break;
      case 'zout': this.setZone(null, this.frame); break;
      case 'zreset': this.setZone(0, this.frameCount - 1); break;
      case 'sync': this.syncFrame = this.frame; this.app.toast(`Senkron noktası: kare ${this.frame}`); this.drawTimeline(); this.app.updateSyncBar(); this.changed(); break;
      case 'mute': this.video.muted = !this.video.muted; this.updateControls(); break;
    }
  }

  /* ---------------- Yükleme ---------------- */
  async loadFile(file) {
    if (!file) return;
    this.pause();
    // eski videonun arka plan oynatıcısını bırak (donanım çözücüsü sınırlı; 4K HEVC iki tane açık kalınca yeni video açılamayabilir)
    if (this.thumbVideo) { this.thumbVideo.removeAttribute('src'); this.thumbVideo.load(); this.thumbVideo.remove(); this.thumbVideo = null; }
    this.video.removeAttribute('src'); this.video.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.file = file;
    this.url = URL.createObjectURL(file);
    this.loaded = false;
    this.app.setStatus('Video yükleniyor…');
    const v = this.video;
    const ok = await new Promise(res => {
      const done = r => { v.removeEventListener('loadeddata', y); v.removeEventListener('error', n); res(r); };
      const y = () => done(true), n = () => done(false);
      v.addEventListener('loadeddata', y);
      v.addEventListener('error', n);
      v.src = this.url;
      v.load();
    });
    if (!ok || !v.videoWidth) {
      this.app.setStatus('');
      const errCode = v.error && v.error.code;
      this.unload();
      this.app.alert('Video açılamadı', `<p><b>${escapeHtml(file.name)}</b> bu tarayıcıda çözülemiyor.</p><p>Desteklenen biçimler: MP4 (H.264/HEVC), MOV, M4V, WEBM. AVI/WMV/MPG gibi dosyaları önce QuickTime Player (Dosya ▸ Dışa Aktar) veya HandBrake ile MP4'e çevir.</p><p class="muted small">Video normalde açılıyorsa ve birkaç büyük (4K) videoyu art arda açtıktan sonra açılmadıysa: sayfayı yenile (⌘R) ve tekrar dene; analizlerin otomatik kayıttan geri gelir.${errCode ? ` (hata kodu ${errCode})` : ''}</p>`);
      return;
    }
    this.vw = v.videoWidth; this.vh = v.videoHeight;
    let info = null;
    try { info = await detectMp4Info(file); } catch (e) { info = null; }
    let fps = info && info.fps > 1 && info.fps < 2000 ? info.fps : null;
    if (!fps) fps = await estimateFpsRVFC(v);
    fps = fps ? snapFps(fps) : 30;
    this.fileFps = this.fps = fps;
    this.captureFps = fps;
    this.frameCount = Math.max(1, info && info.frames ? info.frames : Math.round(v.duration * fps));
    if (Math.abs(this.frameCount / fps - v.duration) > 1) this.frameCount = Math.max(1, Math.round(v.duration * fps));
    this.resetAnalysis();
    this.loaded = true;
    this.drop.style.display = 'none';
    $('.pl-name', this.el).textContent = file.name;
    this.updateMeta();
    await this.seekAsync(0);
    this.resize();
    this.app.setStatus('');
    this.app.onPlayerLoaded(this);
    // otomatik kayıt kontrolü
    const saved = this.app.readAutosave(this);
    if (saved && (saved.drawings?.length || saved.keyframes?.length)) {
      const ok2 = await this.app.confirm('Önceki analiz bulundu', `<p>Bu video için ${saved.drawings?.length || 0} çizim ve ${saved.keyframes?.length || 0} anahtar kare içeren otomatik kayıt var. Geri yüklensin mi?</p>`, 'Geri yükle', 'Yeni başla');
      if (ok2) this.applyProject(saved, true);
    }
  }
  resetAnalysis() {
    this.drawings = []; this.keyframes = []; this.selected = null;
    this.zone = [0, this.frameCount - 1];
    this.timeOrigin = 0; this.syncFrame = 0;
    this.view = { zoom: 1, pan: [0, 0], mirror: false, rot: 0 };
    this.adjust = { b: 100, c: 100, s: 100 };
    this.calib = this.defaultCalib();
    this.undoStack = []; this.redoStack = [];
    if (this.thumbVideo) { this.thumbVideo.removeAttribute('src'); this.thumbVideo.load(); this.thumbVideo.remove(); }
    this.thumbVideo = null;
    this._thumbQ = [];
    this._thumbBusy = false;
    this._lastFrame = null;
    this.fpsManual = false;
  }
  unload() {
    this.pause();
    this.video.removeAttribute('src'); this.video.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null; this.file = null; this.loaded = false;
    this.resetAnalysis();
    this.drop.style.display = '';
    $('.pl-name', this.el).textContent = 'Video yok';
    $('.pl-meta', this.el).textContent = '';
    this.requestRender();
  }
  updateMeta() {
    const hs = Math.abs(this.captureFps - this.fileFps) > 0.01 ? ` · çekim ${fmtNum(this.captureFps, 0)} fps` : '';
    $('.pl-meta', this.el).textContent = `${this.vw}×${this.vh} · ${fmtNum(this.fileFps, this.fileFps % 1 ? 2 : 0)} fps${hs} · ${this.frameCount} kare`;
  }

  /* ---------------- Zaman ---------------- */
  realTime(f) { return (f - this.timeOrigin) / this.captureFps; }
  timeOfFrame(f) { return Math.min((f + 0.5) / this.fps, Math.max(0, this.video.duration - 0.0005)); }
  frameOfTime(t) { return clamp(Math.floor(t * this.fps + 1e-4), 0, this.frameCount - 1); }
  fmt(f) { return fmtTime(this.realTime(f), f - (this.app.settings.timeFmt === 'frames' ? 0 : 0), this.app.settings.timeFmt, this.captureFps); }

  seek(n) {
    if (!this.loaded) return;
    n = clamp(Math.round(n), 0, this.frameCount - 1);
    this.frame = n;
    this._target = n;
    if (!this._seeking) this._doSeek();
    this.requestRender();
    this.updateTime();
  }
  _doSeek() {
    this._seeking = true;
    this._seekFor = this._target;
    this.video.currentTime = this.timeOfFrame(this._target);
  }
  onSeeked() {
    if (this.playing) { this._seeking = false; return; }
    if (this._target != null && this._target !== this._seekFor) { this._doSeek(); return; }
    this._seeking = false;
    this.shownFrame = this._seekFor;
    const w = this._seekWaiters; this._seekWaiters = [];
    // karenin gerçekten çözüldüğünden emin ol
    const fire = () => { this.cacheFrame(); this.requestRender(); w.forEach(r => r()); };
    if ('requestVideoFrameCallback' in this.video && w.length) {
      let fired = false;
      this.video.requestVideoFrameCallback(() => { if (!fired) { fired = true; fire(); } });
      setTimeout(() => { if (!fired) { fired = true; fire(); } }, 120);
    } else fire();
  }
  cacheFrame() {
    if (this.video.readyState < 2) return;
    let c = this._lastFrame;
    if (!c || c.width !== this.vw || c.height !== this.vh) { c = this._lastFrame = document.createElement('canvas'); c.width = this.vw; c.height = this.vh; }
    c.getContext('2d').drawImage(this.video, 0, 0, this.vw, this.vh);
  }
  seekAsync(n) {
    return new Promise(res => {
      if (!this.loaded) return res();
      n = clamp(Math.round(n), 0, this.frameCount - 1);
      if (!this._seeking && this.shownFrame === n && !this.playing) { this.frame = n; this.requestRender(); return res(); }
      this._seekWaiters.push(res);
      this.seek(n);
    });
  }

  play() {
    if (!this.loaded || this.playing) return;
    if (this.drawings.some(d => d.trackOn)) { this.runTracking(); return; }
    if (this.frame >= this.zone[1]) this.seek(this.zone[0]);
    this.playing = true;
    this.video.playbackRate = clamp(this.speed, 0.0625, 16);
    this.video.currentTime = this.timeOfFrame(this.frame);
    this.video.play().catch(() => {});
    this.updateControls();
    this.app.onPlayState(this, true);
    const tick = () => {
      if (!this.playing) return;
      const f = this.frameOfTime(this.video.currentTime);
      if (f >= this.zone[1] || this.video.ended) { this.onReachEnd(); return; }
      if (f < this.zone[0]) { this.video.currentTime = this.timeOfFrame(this.zone[0]); }
      this.frame = f;
      this.render();
      this.updateTime();
      this.app.onPlayerTick(this);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  onReachEnd() {
    if (this.loop && !this.app.exporting) {
      this.video.currentTime = this.timeOfFrame(this.zone[0]);
      this.frame = this.zone[0];
      if (this.video.paused) this.video.play().catch(() => {});
      this._raf = requestAnimationFrame(() => { if (this.playing) { this.playing = false; this.play(); } });
      this.app.onPlayerLooped(this);
    } else {
      this.pause();
      this.seek(this.zone[1]);
    }
  }
  pause() {
    this.tracking = false;
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this._raf);
    this.video.pause();
    const f = this.frameOfTime(this.video.currentTime);
    this.shownFrame = null;
    this.seek(clamp(f, this.zone[0], this.zone[1]));
    this.updateControls();
    this.app.onPlayState(this, false);
  }
  togglePlay() { if (this.playing || this.tracking) this.pause(); else this.play(); }
  async step(n) {
    if (!this.loaded) return;
    this.pause();
    if (n === 1 && this.drawings.some(d => d.trackOn)) { await this.trackStep(); return; }
    this.seek(this.frame + n);
  }
  setSpeed(s) {
    this.speed = clamp(s, 0.05, 2);
    if (this.playing) this.video.playbackRate = clamp(this.speed, 0.0625, 16);
    this.updateControls();
    this.app.onSpeedChanged(this);
  }
  setZone(a, b) {
    if (a != null) this.zone[0] = clamp(a, 0, this.frameCount - 1);
    if (b != null) this.zone[1] = clamp(b, 0, this.frameCount - 1);
    if (this.zone[0] > this.zone[1]) this.zone = [this.zone[1], this.zone[0]];
    this.drawTimeline(); this.updateTime(); this.changed();
  }
  jumpKeyframe(dir) {
    const ks = this.keyframes.map(k => k.f).sort((a, b) => a - b);
    const t = dir > 0 ? ks.find(f => f > this.frame) : ks.reverse().find(f => f < this.frame);
    if (t != null) { this.pause(); this.seek(t); }
  }

  /* ---------------- Görünüm ---------------- */
  resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.stage.getBoundingClientRect();
    this.cw = Math.max(1, r.width); this.ch = Math.max(1, r.height);
    this.canvas.width = Math.round(this.cw * dpr); this.canvas.height = Math.round(this.ch * dpr);
    this.canvas.style.width = this.cw + 'px'; this.canvas.style.height = this.ch + 'px';
    const tr = this.tl.getBoundingClientRect();
    this.tl.width = Math.round(tr.width * dpr); this.tl.height = Math.round(tr.height * dpr);
    this.render();
    this.drawTimeline();
  }
  rotDims() { return this.view.rot % 180 ? [this.vh, this.vw] : [this.vw, this.vh]; }
  viewMatrixFor(W, H, zoom, pan) {
    const [rw, rh] = this.rotDims();
    const s = Math.min(W / rw, H / rh) * zoom;
    return {
      M: new DOMMatrix().translate(W / 2 + pan[0], H / 2 + pan[1]).rotate(this.view.rot).scale(s * (this.view.mirror ? -1 : 1), s).translate(-this.vw / 2, -this.vh / 2),
      s,
    };
  }
  get M() { return this.viewMatrixFor(this.cw, this.ch, this.view.zoom, this.view.pan); }
  toImg(m) { const p = this.M.M.inverse().transformPoint(new DOMPoint(m[0], m[1])); return [p.x, p.y]; }
  filterCSS() {
    const a = this.adjust;
    return a.b === 100 && a.c === 100 && a.s === 100 ? 'none' : `brightness(${a.b}%) contrast(${a.c}%) saturate(${a.s}%)`;
  }
  zoomAt(factor, m) {
    const z0 = this.view.zoom;
    const z = clamp(z0 * factor, 1, 20);
    if (!m) m = [this.cw / 2, this.ch / 2];
    // m noktasının altındaki görüntü noktasını sabit tut
    const c = [this.cw / 2 + this.view.pan[0], this.ch / 2 + this.view.pan[1]];
    const k = z / z0;
    this.view.pan = [m[0] - (m[0] - c[0]) * k - this.cw / 2, m[1] - (m[1] - c[1]) * k - this.ch / 2];
    this.view.zoom = z;
    if (z === 1) this.view.pan = [0, 0];
    this.render();
  }
  resetView() { this.view.zoom = 1; this.view.pan = [0, 0]; this.render(); }

  requestRender() {
    if (this._rr) return;
    this._rr = requestAnimationFrame(() => { this._rr = null; this.render(); });
  }
  render() {
    const ctx = this.ctx, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0b0e';
    ctx.fillRect(0, 0, this.cw, this.ch);
    if (!this.loaded) return;
    const { M, s } = this.M;
    this.drawScene(ctx, new DOMMatrix([dpr, 0, 0, dpr, 0, 0]), M, s, 1, this.frame, true, this.cw, this.ch);
    this.updateBadge();
  }
  /* Sahneyi çiz: video + çizimler. base: cihaz dönüşümü, M: görüntü→hedef */
  drawScene(ctx, base, M, s, u, f, ui, W, H) {
    ctx.setTransform(base.multiply(M));
    ctx.filter = this.filterCSS();
    // arama sırasında video karesi geçici olarak hazır olmaz; son kareyi göster
    const src = this.video.readyState >= 2 && !this.video.seeking ? this.video : this._lastFrame;
    if (src) ctx.drawImage(src, 0, 0, this.vw, this.vh);
    ctx.filter = 'none';
    const other = this.app.mergeSource(this);
    if (other) {
      ctx.globalAlpha = this.app.mergeAlpha;
      ctx.filter = other.filterCSS();
      ctx.drawImage(other.video, 0, 0, this.vw, this.vh);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(base);
    const toS = p => { const q = M.transformPoint(new DOMPoint(p[0], p[1])); return [q.x, q.y]; };
    const E = { pl: this, f, s, u, M, toS, ui, ctx };
    // spot ışıkları (tek karartma katmanı)
    const spots = this.drawings.filter(d => d.type === 'spotlight' && this.opacity(d, f) > 0);
    if (spots.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      for (const d of spots) {
        const c = toS(this.getPt(d, 0, f)), e = toS(this.getPt(d, 1, f));
        const r = dist(c, e);
        ctx.moveTo(c[0] + r, c[1]); ctx.arc(c[0], c[1], r, 0, Math.PI * 2, true);
      }
      ctx.globalAlpha = Math.max(...spots.map(d => this.opacity(d, f)));
      ctx.fillStyle = `rgba(0,0,0,${this.app.settings.spotDim ?? 0.65})`;
      ctx.fill('evenodd');
      ctx.restore();
    }
    if (this.calib.showAxes) this.drawAxes(ctx, E);
    for (const d of this.drawings) {
      const a = this.opacity(d, f);
      if (a <= 0) continue;
      if (d.type === 'spotlight' && !(ui && d === this.selected)) continue;
      E.ip = d.pts.map((_, i) => this.getPt(d, i, f));
      const P = E.ip.map(toS);
      ctx.save();
      ctx.globalAlpha = a;
      try { DT[d.type].render(ctx, d, P, E); } catch (err) { console.error(err); }
      ctx.restore();
      d._P = P;
      if (ui && d === this.selected) this.drawHandles(ctx, d, P);
    }
    if (ui && this.creating && this.creating.type === 'poly' && this.creating.hover) {
      const c = this.creating, last = toS(c.d.pts[c.d.pts.length - 1]);
      ctx.save(); ctx.strokeStyle = c.d.color; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
      pathLine(ctx, [last, c.hover]); ctx.restore();
    }
  }
  drawHandles(ctx, d, P) {
    ctx.save();
    ctx.setLineDash([]);
    const noH = DT[d.type].noHandles;
    if (noH) {
      const b = d._box;
      if (b) { ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.strokeRect(b[0] - 3, b[1] - 3, b[2] + 6, b[3] + 6); }
      else if (d.type === 'pencil') {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
        ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.strokeRect(x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10);
      }
    } else {
      for (const p of P) {
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.rect(p[0] - 4.5, p[1] - 4.5, 9, 9); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }
  drawAxes(ctx, E) {
    const f = E.f;
    const o = this.world([0, 0], f);
    const O = this.toScreenFromWorld([0, 0], f, E);
    const L = Math.max(this.vw, this.vh) * 2;
    ctx.save();
    ctx.lineWidth = 1.5 * E.u;
    const axis = (dirW, color, lbl) => {
      // eksen yönünü küçük bir adımla bul
      const step = this.calib.mode === 'none' ? 50 : 1 / Math.max(1e-9, this.pxPerUnit(f) || 1) * 50;
      const a = this.toScreenFromWorld([dirW[0] * step, dirW[1] * step], f, E);
      const d = [a[0] - O[0], a[1] - O[1]], l = Math.hypot(d[0], d[1]) || 1;
      const u = [d[0] / l, d[1] / l];
      ctx.strokeStyle = color; ctx.fillStyle = color;
      ctx.setLineDash([6 * E.u, 4 * E.u]);
      ctx.beginPath(); ctx.moveTo(O[0] - u[0] * L, O[1] - u[1] * L); ctx.lineTo(O[0] + u[0] * L, O[1] + u[1] * L); ctx.stroke();
      ctx.setLineDash([]);
      const tip = [O[0] + u[0] * 60 * E.u, O[1] + u[1] * 60 * E.u];
      ctx.lineWidth = 2.5 * E.u; pathLine(ctx, [O, tip]); arrowHead(ctx, O, tip, 10 * E.u); ctx.lineWidth = 1.5 * E.u;
      drawLabel(ctx, lbl, tip[0], tip[1], E, { align: 'c', size: 11, color });
    };
    axis([1, 0], '#ff453a', 'x');
    axis([0, 1], '#30d158', 'y');
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(O[0], O[1], 4 * E.u, 0, 7); ctx.fill();
    ctx.restore();
    void o;
  }
  updateBadge() {
    const parts = [];
    if (this.view.zoom > 1.001) parts.push(`${Math.round(this.view.zoom * 100)}%`);
    if (this.view.mirror) parts.push('Ayna');
    if (this.tracking) parts.push('● Takip ediliyor…');
    if (this.speed !== 1) parts.push(`Hız ${Math.round(this.speed * 100)}%`);
    const t = parts.join(' · ');
    if (this.badge.textContent !== t) { this.badge.textContent = t; this.badge.style.display = t ? '' : 'none'; }
  }

  /* Dışa aktarma için yerel çözünürlükte kare */
  renderToCanvas(maxW = 1920, canvas) {
    const [rw, rh] = this.rotDims();
    const sc = Math.min(1, maxW / rw);
    const W = Math.round(rw * sc / 2) * 2, H = Math.round(rh * sc / 2) * 2;
    const c = canvas || document.createElement('canvas');
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = c.getContext('2d');
    const { M, s } = this.viewMatrixFor(W, H, 1, [0, 0]);
    const u = Math.max(1, H / 640);
    this.drawScene(ctx, new DOMMatrix(), M, s, u, this.frame, false, W, H);
    return c;
  }

  /* ---------------- Zaman çizelgesi ---------------- */
  tlX(f) { const w = this.tl.width / (window.devicePixelRatio || 1); return 10 + (f / Math.max(1, this.frameCount - 1)) * (w - 20); }
  tlF(x) { const w = this.tl.width / (window.devicePixelRatio || 1); return Math.round(clamp((x - 10) / (w - 20), 0, 1) * (this.frameCount - 1)); }
  drawTimeline() {
    const ctx = this.tlx, dpr = window.devicePixelRatio || 1;
    const W = this.tl.width / dpr, H = this.tl.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#17171c'; ctx.fillRect(0, 0, W, H);
    if (!this.loaded) return;
    const y0 = 8, y1 = H - 6;
    ctx.fillStyle = '#26262e'; ctx.fillRect(10, y0, W - 20, y1 - y0);
    // çalışma alanı
    const za = this.tlX(this.zone[0]), zb = this.tlX(this.zone[1]);
    ctx.fillStyle = 'rgba(10,132,255,0.22)'; ctx.fillRect(za, y0, zb - za, y1 - y0);
    ctx.fillStyle = '#0a84ff';
    ctx.fillRect(za - 2, y0 - 3, 3, y1 - y0 + 6); ctx.fillRect(zb - 1, y0 - 3, 3, y1 - y0 + 6);
    // tik işaretleri
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    const dur = this.frameCount / this.fps;
    const stepS = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120, 300].find(s => (s / dur) * (W - 20) > 40) || 600;
    for (let t = 0; t < dur; t += stepS) { const x = this.tlX(t * this.fps); ctx.fillRect(x, y1 - 5, 1, 5); }
    // takip aralıkları
    let row = 0;
    for (const d of this.drawings) {
      const r = this.trackRange(d);
      if (!r) continue;
      ctx.fillStyle = d.color; ctx.globalAlpha = 0.8;
      ctx.fillRect(this.tlX(r[0]), y0 + 2 + (row % 3) * 3, Math.max(2, this.tlX(r[1]) - this.tlX(r[0])), 2);
      ctx.globalAlpha = 1; row++;
    }
    // kronometreler
    for (const d of this.drawings) if (d.type === 'chrono' && d.start != null) {
      ctx.fillStyle = 'rgba(48,209,88,.5)';
      ctx.fillRect(this.tlX(d.start), y1 - 3, Math.max(2, this.tlX(d.stop ?? this.frameCount - 1) - this.tlX(d.start)), 3);
    }
    // anahtar kareler
    for (const k of this.keyframes) {
      const x = this.tlX(k.f), y = (y0 + y1) / 2;
      ctx.fillStyle = '#ffd60a'; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill();
    }
    // kulaç olayları
    for (const d of this.drawings) if (d.type === 'stroke') {
      for (const e of d.events || []) {
        const ph = SWIM_PHASE[e.k];
        ctx.fillStyle = ph.c;
        const x = this.tlX(e.f);
        if (e.k === 'lap') { ctx.fillRect(x - 1.5, y0 - 4, 3, y1 - y0 + 8); }
        else if (e.k === 'entry') ctx.fillRect(x - 1, y0, 2, y1 - y0);
        else ctx.fillRect(x - 0.75, e.s === 'L' ? y1 - 7 : y0, 1.5, 7);
      }
    }
    // senkron
    if (this.app.players.length > 1) {
      const x = this.tlX(this.syncFrame);
      ctx.fillStyle = '#ff453a'; ctx.fillRect(x - 1, y0 - 4, 2, y1 - y0 + 8);
      ctx.beginPath(); ctx.moveTo(x - 5, 1); ctx.lineTo(x + 5, 1); ctx.lineTo(x, 7); ctx.fill();
    }
    // zaman sıfırı
    if (this.timeOrigin) {
      const x = this.tlX(this.timeOrigin);
      ctx.fillStyle = '#bf5af2'; ctx.fillRect(x - 0.5, y0, 1.5, y1 - y0);
    }
    // imleç
    const x = this.tlX(this.frame);
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, 2, 2, H - 4);
    ctx.beginPath(); ctx.arc(x, 4, 3.5, 0, 7); ctx.fill();
  }
  tlDown(e) {
    if (!this.loaded) return;
    this.tl.setPointerCapture(e.pointerId);
    const x = e.offsetX;
    const za = this.tlX(this.zone[0]), zb = this.tlX(this.zone[1]);
    if (Math.abs(x - za) < 6) this.tlDrag = 'za';
    else if (Math.abs(x - zb) < 6) this.tlDrag = 'zb';
    else { this.tlDrag = 'cur'; this.pause(); this.seek(this.tlF(x)); }
  }
  tlMove(e) {
    const x = e.offsetX;
    if (!this.loaded) return;
    const za = this.tlX(this.zone[0]), zb = this.tlX(this.zone[1]);
    this.tl.style.cursor = (Math.abs(x - za) < 6 || Math.abs(x - zb) < 6) ? 'ew-resize' : 'pointer';
    this.tl.title = this.fmt(this.tlF(x));
    if (!this.tlDrag) return;
    const f = this.tlF(x);
    if (this.tlDrag === 'cur') this.seek(f);
    else if (this.tlDrag === 'za') { this.zone[0] = Math.min(f, this.zone[1]); this.drawTimeline(); }
    else { this.zone[1] = Math.max(f, this.zone[0]); this.drawTimeline(); }
  }

  updateControls() {
    const pb = $('[data-a="play"]', this.el);
    pb.innerHTML = this.playing || this.tracking ? ICONS.pause : ICONS.play;
    $('[data-a="loop"]', this.el).classList.toggle('on', this.loop);
    $('[data-a="mute"]', this.el).innerHTML = this.video.muted ? ICONS.mute : ICONS.sound;
    const sp = $('.speed input', this.el);
    sp.value = Math.round(this.speed * 100);
    $('.speed-lbl', this.el).textContent = Math.round(this.speed * 100) + '%';
    this.updateBadge();
  }
  updateTime() {
    if (!this.loaded) return;
    $('.t-cur', this.el).textContent = this.fmt(this.frame);
    const ft = this.app.settings.timeFmt;
    $('.t-dur', this.el).textContent = ft === 'frames' ? ` / ${this.frameCount - 1}` : ` / ${this.fmt(this.zone[1])}  · #${this.frame}`;
    this.drawTimeline();
    this.app.onFrameChanged(this);
  }

  /* ---------------- Çizim verisi ---------------- */
  getPt(d, i, f) {
    const t = d.tracks && d.tracks[i];
    if (t && t.size) return t.get(f);
    return d.pts[i];
  }
  setPt(d, i, f, p) {
    const t = d.tracks && d.tracks[i];
    if (t && t.size) t.set(f, p);
    else d.pts[i] = [p[0], p[1]];
  }
  hasTrack(d) { return !!(d.tracks && d.tracks.some(t => t && t.size > 1)); }
  trackRange(d) {
    if (!d.tracks) return null;
    let a = Infinity, b = -Infinity;
    for (const t of d.tracks) { if (!t || !t.size) continue; const r = t.range(); a = Math.min(a, r[0]); b = Math.max(b, r[1]); }
    return a <= b && b > a ? [a, b] : null;
  }
  opacity(d, f) {
    if (d.vis === 'always' || d.type === 'chrono') return 1;
    const df = Math.abs(f - (d.frame ?? 0));
    if (d.vis === 'frame') return df === 0 ? 1 : 0;
    const n = Math.max(1, d.fade || 20);
    return df <= 0 ? 1 : Math.max(0, 1 - df / n);
  }
  setTracking(d, on) {
    if (UNTRACKABLE.has(d.type)) return;
    this.pushUndo();
    const f = this.frame;
    if (on) {
      if (!d.tracks) d.tracks = d.pts.map((_, i) => { const t = new Track(); t.set(f, this.getPt(d, i, f)); return t; });
      else d.tracks.forEach((t, i) => { if (t && !t.has(f)) t.set(f, t.get(f) || d.pts[i]); });
      d.trackOn = true;
    } else d.trackOn = false;
    this.changed();
  }
  clearTracking(d) {
    this.pushUndo();
    d.pts = d.pts.map((_, i) => [...this.getPt(d, i, this.frame)]);
    d.tracks = null; d.trackOn = false;
    if (d.type === 'track') { d.tracks = [new Track()]; d.tracks[0].set(this.frame, d.pts[0]); d.trackOn = true; }
    this.changed();
  }

  /* ---------------- Ölçüm / kalibrasyon ---------------- */
  unit() { return this.calib.mode === 'none' ? 'px' : this.calib.unit; }
  decimals() { return this.calib.mode === 'none' ? 0 : (this.calib.decimals ?? 2); }
  origin() { return this.calib.origin || [0, this.vh]; }
  pxPerUnit(f) {
    const c = this.calib;
    if (c.mode !== 'line') return 1;
    const ln = c.lineId && this.drawings.find(d => d.id === c.lineId);
    if (ln) { const L = dist(this.getPt(ln, 0, f), this.getPt(ln, 1, f)); if (L > 0 && c.length > 0) return L / c.length; }
    return c.k || 1;
  }
  planeH(f) {
    const c = this.calib;
    const g = c.gridId && this.drawings.find(d => d.id === c.gridId);
    const quad = g ? g.pts.map((_, i) => this.getPt(g, i, f)) : c.quad;
    if (!quad) return null;
    const key = quad.flat().map(v => v.toFixed(2)).join(',') + c.planeW + ',' + c.planeH;
    if (this._hKey === key) return this._H;
    const H = homography(quad, [[0, c.planeH], [c.planeW, c.planeH], [c.planeW, 0], [0, 0]]);
    this._hKey = key; this._H = H; this._Hinv = H ? homography([[0, c.planeH], [c.planeW, c.planeH], [c.planeW, 0], [0, 0]], quad) : null;
    return H;
  }
  world(p, f = this.frame) {
    const c = this.calib;
    if (c.mode === 'plane') {
      const H = this.planeH(f);
      if (H) {
        const w = applyH(H, p);
        if (c.origin) { const o = applyH(H, c.origin); return [w[0] - o[0], w[1] - o[1]]; }
        return w;
      }
    }
    const k = c.mode === 'line' ? this.pxPerUnit(f) : 1;
    const o = this.origin();
    return [(p[0] - o[0]) / k, (o[1] - p[1]) / k];
  }
  worldToImg(w, f = this.frame) {
    const c = this.calib;
    if (c.mode === 'plane' && this.planeH(f) && this._Hinv) {
      let ww = w;
      if (c.origin) { const o = applyH(this._H, c.origin); ww = [w[0] + o[0], w[1] + o[1]]; }
      return applyH(this._Hinv, ww);
    }
    const k = c.mode === 'line' ? this.pxPerUnit(f) : 1;
    const o = this.origin();
    return [o[0] + w[0] * k, o[1] - w[1] * k];
  }
  toScreenFromWorld(w, f, E) { return E.toS(this.worldToImg(w, f)); }
  distance(a, b, f) { return dist(this.world(a, f), this.world(b, f)); }
  chronoValue(d, f) {
    if (d.start == null || f < d.start) return 0;
    const end = d.stop != null ? Math.min(f, d.stop) : f;
    return (end - d.start) / this.captureFps;
  }
  /* Takip edilen noktanın hızı (birim/s, dünya) */
  pointVelocity(d, i, f) {
    const t = d.tracks && d.tracks[i];
    if (!t || t.size < 2) return null;
    const r = t.range();
    const a = Math.max(r[0], f - 1), b = Math.min(r[1], f + 1);
    if (b <= a) return null;
    const pa = this.world(t.get(a), a), pb = this.world(t.get(b), b);
    const dt = (b - a) / this.captureFps;
    return [(pb[0] - pa[0]) / dt, (pb[1] - pa[1]) / dt];
  }
  pointAccel(d, i, f) {
    const v1 = this.pointVelocity(d, i, f - 1), v2 = this.pointVelocity(d, i, f + 1);
    if (!v1 || !v2) return null;
    const dt = 2 / this.captureFps;
    return [(v2[0] - v1[0]) / dt, (v2[1] - v1[1]) / dt];
  }
  pathLength(d, i, f) {
    const t = d.tracks && d.tracks[i];
    if (!t || t.size < 2) return 0;
    const r = t.range();
    let L = 0, prev = null;
    for (let k = r[0]; k <= Math.min(f, r[1]); k++) {
      const w = this.world(t.get(k), k);
      if (prev) L += dist(prev, w);
      prev = w;
    }
    return L;
  }

  /* ---------------- Anahtar kareler ---------------- */
  addKeyframe(f, silent) {
    if (!this.loaded) return null;
    let k = this.keyframes.find(k => k.f === f);
    if (k) { if (!silent) this.app.showTab('keys'); return k; }
    this.pushUndo();
    k = { id: uid(), f, title: '', comment: '' };
    this.keyframes.push(k);
    this.keyframes.sort((a, b) => a.f - b.f);
    this.makeThumb(k);
    this.changed();
    if (!silent) this.app.toast('Anahtar kare eklendi');
    return k;
  }
  makeThumb(k) {
    if (this.shownFrame === k.f && !this.playing) {
      try {
        const c = document.createElement('canvas');
        const sc = 150 / this.vw; c.width = 150; c.height = Math.round(this.vh * sc);
        c.getContext('2d').drawImage(this.video, 0, 0, c.width, c.height);
        k.thumb = c.toDataURL('image/jpeg', 0.7);
        return;
      } catch (e) { /* aşağıda arka planda üret */ }
    }
    this.queueThumb(k);
  }
  queueThumb(k) {
    (this._thumbQ ||= []).push(k);
    if (this._thumbBusy) return;
    this._thumbBusy = true;
    const run = async () => {
      if (!this.thumbVideo) {
        const v = this.thumbVideo = document.createElement('video');
        v.muted = true; v.playsInline = true; v.preload = 'auto'; v.className = 'hidden-video'; v.src = this.url;
        this.el.appendChild(v);
        await new Promise(r => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); });
      }
      while (this._thumbQ.length && this.thumbVideo) {
        const kk = this._thumbQ.shift();
        const v = this.thumbVideo;
        await new Promise(r => { v.addEventListener('seeked', r, { once: true }); v.currentTime = this.timeOfFrame(kk.f); setTimeout(r, 1500); });
        // karenin çözülmesini bekle
        await new Promise(r => { if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => r()); setTimeout(r, 250); });
        try {
          const c = document.createElement('canvas');
          const sc = 150 / this.vw; c.width = 150; c.height = Math.round(this.vh * sc);
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          kk.thumb = c.toDataURL('image/jpeg', 0.7);
        } catch (e) { /* yoksay */ }
        this.app.refreshKeyframes();
      }
      this._thumbBusy = false;
    };
    run();
  }
  /* ---------------- Yüzme: kulaç olayları ---------------- */
  strokeDrawing(create) {
    let d = (this.selected && this.selected.type === 'stroke') ? this.selected : this.drawings.find(x => x.type === 'stroke');
    if (!d && create) {
      d = newDrawing('stroke', { pts: [[this.vw * 0.02, this.vh * 0.04]], name: 'Kulaç analizi', events: [], side: 'R', style: this.app.settings.swimStyle || 'free', font: 14, vis: 'always', color: DEFAULT_COLORS.stroke });
      d.frame = this.frame;
      this.drawings.push(d);
      // panelde stil ve faz düğmeleri görünsün
      this.selected = d;
      this.app.showTab('props');
      this.app.toast(`Kulaç analizi oluşturuldu (${{ free: 'serbest', back: 'sırtüstü', fly: 'kelebek', breast: 'kurbağalama' }[d.style]}) — stili sağ panelden değiştirebilirsin`, 3500);
    }
    return d;
  }
  addStrokeEvent(k, extra) {
    if (!this.loaded) return;
    this.pushUndo();
    const d = this.strokeDrawing(true);
    d.events = d.events || [];
    const s = (SWIM_SINGLE.has(k) || d.style === 'fly' || d.style === 'breast') ? 'R' : (d.side || 'R');
    const i = d.events.findIndex(e => e.f === this.frame && e.k === k && e.s === s);
    if (i >= 0) { d.events.splice(i, 1); this.app.toast(`${phName(d, k)} işareti kaldırıldı`); }
    else {
      const ev = { f: this.frame, k, s };
      if (k === 'dist') {
        const m = typeof extra === 'number' ? extra : null;
        if (m == null) { this.undoStack.pop(); this.app.askDistance(this, d); return; }
        ev.m = m;
      }
      d.events.push(ev);
      d.events.sort((a, b) => a.f - b.f);
      const sideTxt = (SWIM_SINGLE.has(k) || d.style === 'fly' || d.style === 'breast') ? '' : (s === 'L' ? ' · sol kol' : ' · sağ kol');
      this.app.toast(`${phName(d, k)}${k === 'dist' ? ' ' + fmtNum(extra, 1) + ' m' : ''}${sideTxt} — kare #${this.frame}`, 1400);
    }
    this.changed();
  }
  /* D: tahmini bir sonraki döngüye atla (el ile işaretlemeyi hızlandırır) */
  jumpCycle(dir) {
    const d = this.strokeDrawing(false);
    if (!d) { this.app.toast('Önce kulaç işaretleyiciyi (X) ekle'); return; }
    const t = this.frame / this.fps;
    let per = NaN;
    if (d.auto && d.auto.win) {
      const ws = d.auto.win.filter(w => w[3]).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t));
      if (ws.length) per = ws[0][1];
    }
    if (!isFinite(per)) {
      const cyc = strokeSummary(d, Infinity, this.fps).cycles.map(c => c.dur).sort((a, b) => a - b);
      if (cyc.length) per = cyc[cyc.length >> 1];
    }
    if (!isFinite(per)) { this.app.toast('Döngü süresi bilinmiyor: birkaç döngü işaretle veya otomatik frekans taraması yap'); return; }
    const entries = (d.events || []).filter(e => e.k === 'entry').map(e => e.f);
    const base = dir > 0 ? entries.filter(f => f <= this.frame && this.frame - f < per * 2 * this.fps).pop() : null;
    this.pause();
    this.seek((base ?? this.frame) + dir * Math.round(per * this.fps));
    this.app.toast(`${dir > 0 ? '+' : '−'}${fmtNum(per, 2)} s (tahmini döngü)`, 1200);
  }
  toggleStrokeSide() {
    const d = this.strokeDrawing(false);
    if (!d) return;
    d.side = d.side === 'L' ? 'R' : 'L';
    this.app.toast(d.side === 'L' ? 'Sol kol' : 'Sağ kol', 1000);
    this.changed();
  }
  removeKeyframe(k) {
    this.pushUndo();
    this.keyframes = this.keyframes.filter(x => x !== k);
    this.changed();
  }

  /* ---------------- Geri al ---------------- */
  snapshot() {
    return JSON.stringify({
      d: this.drawings.map(serDrawing),
      k: this.keyframes.map(k => ({ id: k.id, f: k.f, title: k.title, comment: k.comment })),
      c: this.calib,
    });
  }
  pushUndo() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 120) this.undoStack.shift();
    this.redoStack = [];
  }
  restore(s) {
    const o = JSON.parse(s);
    const thumbs = new Map(this.keyframes.map(k => [k.id, k.thumb]));
    const selId = this.selected?.id;
    this.drawings = o.d.map(deserDrawing);
    this.keyframes = o.k.map(k => ({ ...k, thumb: thumbs.get(k.id) }));
    this.calib = o.c;
    this._hKey = null;
    this.selected = this.drawings.find(d => d.id === selId) || null;
    this.changed();
  }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); }

  changed() {
    this._hKey = null;
    this.requestRender();
    this.drawTimeline();
    this.app.onPlayerChanged(this);
  }
  select(d) {
    this.selected = d;
    this.requestRender();
    this.app.refreshProps();
    this.app.refreshDrawingsList();
  }
  deleteDrawing(d) {
    if (!d) return;
    this.pushUndo();
    this.drawings = this.drawings.filter(x => x !== d);
    if (this.calib.lineId === d.id) { this.calib.k = this.pxPerUnitFromLine(d); this.calib.lineId = null; }
    if (this.calib.gridId === d.id) { this.calib.quad = d.pts.map((_, i) => this.getPt(d, i, this.frame)); this.calib.gridId = null; }
    if (this.selected === d) this.selected = null;
    this.changed();
    this.app.refreshProps();
  }
  pxPerUnitFromLine(d) { const L = dist(this.getPt(d, 0, this.frame), this.getPt(d, 1, this.frame)); return L / (this.calib.length || 1); }
  duplicate(d) {
    if (!d) return;
    this.pushUndo();
    const c = deserDrawing(serDrawing(d));
    c.id = uid();
    const off = 20 / this.M.s;
    c.pts = c.pts.map((_, i) => { const p = this.getPt(d, i, this.frame); return [p[0] + off, p[1] + off]; });
    c.tracks = null; c.trackOn = false; c.frame = this.frame;
    this.drawings.push(c);
    this.select(c);
    this.changed();
  }
  addDrawing(d) {
    d.frame = this.frame;
    if (d.vis == null) d.vis = this.app.settings.defaultVis;
    this.drawings.push(d);
    if (this.app.settings.autoKeyframe && d.type !== 'track' && d.type !== 'chrono') this.addKeyframe(this.frame, true);
  }

  /* ---------------- Fare / dokunma ---------------- */
  mpos(e) { const r = this.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  hitTest(m) {
    const f = this.frame;
    const order = [...this.drawings].reverse();
    if (this.selected && this.drawings.includes(this.selected)) order.unshift(this.selected);
    for (const d of order) {
      if (this.opacity(d, f) <= 0 || !d._P) continue;
      const P = d._P;
      if (!DT[d.type].noHandles) {
        for (let i = P.length - 1; i >= 0; i--) if (dist(m, P[i]) <= 8) return { d, h: i };
      }
    }
    for (const d of order) {
      if (this.opacity(d, f) <= 0 || !d._P) continue;
      const r = DT[d.type].hit(d, d._P, m);
      if (r === true) return { d, h: -1 };
      if (typeof r === 'number') return { d, h: r };
    }
    return null;
  }
  onDown(e) {
    if (!this.loaded) return;
    this.canvas.setPointerCapture(e.pointerId);
    const m = this.mpos(e), ip = this.toImg(m);
    const tool = this.app.tool;
    if (this.playing) this.pause();
    if (e.button === 1 || e.button === 2 || tool === 'pan' || (e.button === 0 && e.altKey)) {
      this.drag = { kind: 'pan', m0: m, pan0: [...this.view.pan] };
      return;
    }
    if (this.app.mode === 'origin') {
      this.pushUndo();
      this.calib.origin = ip; this.calib.showAxes = true;
      this.app.mode = null; this.app.setStatus('');
      this.changed(); this.app.refreshCalib();
      return;
    }
    if (tool === 'select') {
      const h = this.hitTest(m);
      if (h) {
        this.select(h.d);
        this.pushUndo();
        this.drag = { kind: 'move', d: h.d, h: h.h, last: ip, moved: false };
      } else {
        this.select(null);
        this.drag = { kind: 'pan', m0: m, pan0: [...this.view.pan], soft: true };
      }
      return;
    }
    this.startCreate(tool, ip, m, e);
  }
  onMove(e) {
    const m = this.mpos(e);
    if (!this.loaded) return;
    const dr = this.drag;
    if (this.creating && this.creating.type === 'poly' && !dr) { this.creating.hover = m; this.requestRender(); }
    if (!dr) {
      if (this.app.tool === 'select') {
        const h = this.hitTest(m);
        this.canvas.style.cursor = h ? (h.h >= 0 ? 'crosshair' : 'move') : (this.view.zoom > 1 ? 'grab' : 'default');
      } else this.canvas.style.cursor = this.app.tool === 'pan' ? 'grab' : 'crosshair';
      if (this.app.mode === 'origin') this.canvas.style.cursor = 'crosshair';
      return;
    }
    const ip = this.toImg(m), f = this.frame;
    if (dr.kind === 'pan') {
      if (dr.soft && this.view.zoom <= 1) return;
      this.view.pan = [dr.pan0[0] + m[0] - dr.m0[0], dr.pan0[1] + m[1] - dr.m0[1]];
      this.canvas.style.cursor = 'grabbing';
      this.render();
    } else if (dr.kind === 'move') {
      const d = dr.d;
      const dx = ip[0] - dr.last[0], dy = ip[1] - dr.last[1];
      dr.last = ip; dr.moved = true;
      const moveAll = DT[d.type].moveAll || [];
      if (dr.h >= 0 && !moveAll.includes(dr.h)) {
        if (e.shiftKey && d.pts.length >= 2 && ['line', 'hangle', 'vangle'].includes(d.type)) {
          // Shift: yatay/dikey/45° kilit
          const o = this.getPt(d, dr.h === 0 ? 1 : 0, f);
          const ang = Math.round(Math.atan2(ip[1] - o[1], ip[0] - o[0]) / (Math.PI / 4)) * (Math.PI / 4);
          const L = dist(o, ip);
          this.setPt(d, dr.h, f, [o[0] + Math.cos(ang) * L, o[1] + Math.sin(ang) * L]);
        } else {
          const p = this.getPt(d, dr.h, f);
          this.setPt(d, dr.h, f, [p[0] + dx, p[1] + dy]);
        }
      } else {
        for (let i = 0; i < d.pts.length; i++) {
          const p = this.getPt(d, i, f);
          this.setPt(d, i, f, [p[0] + dx, p[1] + dy]);
        }
      }
      this.requestRender();
    } else if (dr.kind === 'create') {
      const d = dr.d;
      if (d.type === 'pencil') {
        const last = d.pts[d.pts.length - 1];
        if (dist(last, ip) * this.M.s > 2) d.pts.push(ip);
      } else {
        if (e.shiftKey && d.type !== 'circle' && d.type !== 'spotlight') {
          const o = d.pts[0];
          const ang = Math.round(Math.atan2(ip[1] - o[1], ip[0] - o[0]) / (Math.PI / 4)) * (Math.PI / 4);
          const L = dist(o, ip);
          d.pts[1] = d.type === 'rect' ? [o[0] + Math.sign(ip[0] - o[0]) * L * 0.7071, o[1] + Math.sign(ip[1] - o[1]) * L * 0.7071] : [o[0] + Math.cos(ang) * L, o[1] + Math.sin(ang) * L];
        } else d.pts[1] = ip;
        dr.moved = true;
      }
      this.requestRender();
    }
  }
  onUp(e) {
    const dr = this.drag;
    this.drag = null;
    try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* */ }
    if (!dr) return;
    if (dr.kind === 'move') {
      if (!dr.moved) this.undoStack.pop();
      else this.changed();
      this.app.refreshProps(true);
    } else if (dr.kind === 'create') {
      const d = dr.d;
      if (d.type !== 'pencil' && d.pts.length >= 2 && dist(d.pts[0], d.pts[1]) * this.M.s < 5) {
        const b = this.vh * 0.1;
        const o = d.pts[0];
        const def = { line: [b * 1.6, 0], arrow: [b * 1.6, 0], circle: [b, 0], rect: [b * 1.6, b], hangle: [b * 1.5, -b], vangle: [b * 0.6, -b * 1.5], spotlight: [b, 0], magnifier: [b * 2.2, -b * 1.6] };
        const off = def[d.type] || [b, 0];
        d.pts[1] = [o[0] + off[0], o[1] + off[1]];
      }
      if (d.type === 'pencil' && d.pts.length < 2) { this.drawings = this.drawings.filter(x => x !== d); this.undoStack.pop(); }
      this.finishCreate(d);
    }
    this.canvas.style.cursor = '';
  }
  onDbl(e) {
    if (this.creating && this.creating.type === 'poly') { this.finishPoly(); return; }
    const h = this.hitTest(this.mpos(e));
    if (h) { this.select(h.d); this.app.focusPropEdit(); }
  }
  onWheel(e) {
    if (!this.loaded) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      this.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? 0.01 : 0.0025)), this.mpos(e));
      return;
    }
    this.wheelAcc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const th = e.deltaMode === 1 ? 1 : 30;
    while (Math.abs(this.wheelAcc) >= th) {
      const s = Math.sign(this.wheelAcc);
      this.wheelAcc -= s * th;
      this.step(s);
    }
  }

  startCreate(tool, ip, m) {
    const app = this.app;
    const b = this.vh * 0.1;
    const base = { color: app.lastColor(tool) };
    this.pushUndo();
    let d;
    const two = ['line', 'arrow', 'circle', 'rect', 'hangle', 'vangle', 'spotlight', 'magnifier'];
    if (two.includes(tool)) {
      const type = tool === 'arrow' ? 'line' : tool;
      d = newDrawing(type, { ...base, pts: [ip, [...ip]] });
      if (tool === 'arrow') { d.arrowEnd = true; d.color = app.lastColor('arrow') || '#ff453a'; }
      if (tool === 'line') d.measure = true;
      if (tool === 'magnifier') { d.zoom = 2.5; d.size = 170; }
      if (tool === 'hangle' || tool === 'vangle') d.angleMode = 'acute';
      this.addDrawing(d);
      this.drag = { kind: 'create', d };
      return;
    }
    if (tool === 'pencil') {
      d = newDrawing('pencil', { ...base, pts: [ip] });
      this.addDrawing(d);
      this.drag = { kind: 'create', d };
      return;
    }
    if (tool === 'poly') {
      if (!this.creating) {
        d = newDrawing('poly', { ...base, pts: [ip], measure: true });
        this.addDrawing(d);
        this.creating = { type: 'poly', d };
        this.app.setStatus('Nokta eklemek için tıkla · bitirmek için çift tıkla veya Enter · iptal: Esc');
      } else {
        this.undoStack.pop();
        const c = this.creating.d;
        const last = c.pts[c.pts.length - 1];
        if (dist(last, ip) * this.M.s > 3) c.pts.push(ip);
      }
      this.requestRender();
      return;
    }
    switch (tool) {
      case 'marker': d = newDrawing('marker', { ...base, pts: [ip], measure: true }); break;
      case 'text': d = newDrawing('text', { ...base, pts: [ip], text: 'Metin', font: 16 }); break;
      case 'number': {
        const n = Math.max(0, ...this.drawings.filter(x => x.type === 'number').map(x => x.n || 0)) + 1;
        d = newDrawing('number', { ...base, pts: [ip], n, font: 14 });
        break;
      }
      case 'chrono': {
        const n = this.drawings.filter(x => x.type === 'chrono').length + 1;
        d = newDrawing('chrono', { ...base, pts: [ip], name: `Kronometre ${n}`, start: this.frame, stop: null, font: 20 });
        break;
      }
      case 'angle': d = newDrawing('angle', { ...base, pts: [ip, [ip[0] + b * 1.6, ip[1]], [ip[0] + b * 1.1, ip[1] - b * 1.2]], angleMode: 'acute' }); break;
      case 'grid': d = newDrawing('grid', { ...base, pts: [[ip[0] - b, ip[1] - b], [ip[0] + b, ip[1] - b], [ip[0] + b, ip[1] + b], [ip[0] - b, ip[1] + b]], rows: 8, cols: 8 }); break;
      case 'skeleton': {
        const h = this.vh * 0.6;
        d = newDrawing('skeleton', { ...base, pts: SK_JOINTS.map(([, x, y]) => [ip[0] + x * h, ip[1] + (y - 0.5) * h]), showAngles: 'all', width: 2.5 });
        break;
      }
      case 'swimmer': {
        const L = this.vw * 0.42;
        d = newDrawing('skeleton', { ...base, model: 'side', name: 'Yüzücü', pts: SW_JOINTS.map(([, x, y]) => [ip[0] + x * L, ip[1] + y * L]), showAngles: 'all', width: 2.5 });
        break;
      }
      case 'stroke': {
        const ex = this.drawings.find(x => x.type === 'stroke');
        if (ex) { this.undoStack.pop(); this.select(ex); this.app.setTool('select'); this.app.toast('Bu videoda zaten bir kulaç analizi var — 1–7 tuşlarıyla olay ekle.'); return; }
        d = newDrawing('stroke', { ...base, pts: [ip], name: 'Kulaç analizi', events: [], side: 'R', style: this.app.settings.swimStyle || 'free', font: 14, vis: 'always' });
        break;
      }
      case 'track': {
        const n = this.drawings.filter(x => x.type === 'track').length + 1;
        d = newDrawing('track', { ...base, pts: [ip], name: `Yörünge ${n}`, labelMode: 'speed', pathMode: 'full', showDots: true, vis: 'always' });
        d.tracks = [new Track()]; d.tracks[0].set(this.frame, ip); d.trackOn = true;
        break;
      }
      default: this.undoStack.pop(); return;
    }
    this.addDrawing(d);
    this.finishCreate(d);
    if (d.type === 'track') this.app.toast('Noktayı hedefin tam üstüne yerleştir, sonra ▶ ya da → ile takip et. Hatalı karede noktayı sürükleyerek düzelt.', 6000);
  }
  finishCreate(d) {
    this.select(d);
    this.changed();
    const sticky = ['pencil', 'number', 'marker'];
    if (!sticky.includes(this.app.tool) && !this.app.settings.stickyTools) this.app.setTool('select');
    if (d.type === 'text') this.app.focusPropEdit();
  }
  finishPoly() {
    const c = this.creating;
    if (!c) return;
    this.creating = null;
    this.app.setStatus('');
    if (c.d.pts.length < 2) { this.drawings = this.drawings.filter(x => x !== c.d); this.changed(); return; }
    this.finishCreate(c.d);
  }
  cancelCreate() {
    if (this.creating) {
      this.drawings = this.drawings.filter(x => x !== this.creating.d);
      this.creating = null;
      this.app.setStatus('');
      this.changed();
    }
  }

  /* ---------------- Takip (şablon eşleştirme) ---------------- */
  grabGray() {
    const sc = Math.min(1, 960 / this.vw);
    const w = Math.max(8, Math.round(this.vw * sc)), h = Math.max(8, Math.round(this.vh * sc));
    if (!this._gc || this._gc.width !== w || this._gc.height !== h) {
      this._gc = document.createElement('canvas'); this._gc.width = w; this._gc.height = h;
      this._gx = this._gc.getContext('2d', { willReadFrequently: true });
    }
    this._gx.drawImage(this.video, 0, 0, w, h);
    const id = this._gx.getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * id[j] + 0.587 * id[j + 1] + 0.114 * id[j + 2];
    return { w, h, sc, g };
  }
  /* NCC ile p noktasını g0'dan g1'e taşı. pred: tahmini kayma (görüntü px) */
  matchPoint(g0, g1, p, pred, opt) {
    const sc = g0.sc, W = g0.w, H = g0.h;
    const r = opt.r, R = opt.R;
    const qx = Math.round(p[0] * sc), qy = Math.round(p[1] * sc);
    if (qx - r < 0 || qy - r < 0 || qx + r >= W || qy + r >= H) return null;
    const n = (2 * r + 1) ** 2;
    const T = new Float32Array(n);
    let k = 0, mt = 0;
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const v = g0.g[(qy + y) * W + qx + x]; T[k++] = v; mt += v; }
    mt /= n;
    let st = 0;
    for (let i = 0; i < n; i++) { T[i] -= mt; st += T[i] * T[i]; }
    if (st < 1e-6) st = 1e-6;
    const cx = qx + Math.round(pred[0] * sc), cy = qy + Math.round(pred[1] * sc);
    const size = 2 * R + 1;
    const S = new Float32Array(size * size).fill(-2);
    let best = -2, bx = 0, by = 0;
    for (let dy = -R; dy <= R; dy++) {
      const yy = cy + dy;
      if (yy - r < 0 || yy + r >= H) continue;
      for (let dx = -R; dx <= R; dx++) {
        const xx = cx + dx;
        if (xx - r < 0 || xx + r >= W) continue;
        let sum = 0, sum2 = 0, cross = 0, kk = 0;
        for (let y = -r; y <= r; y++) {
          const row = (yy + y) * W + xx;
          for (let x = -r; x <= r; x++) { const v = g1.g[row + x]; sum += v; sum2 += v * v; cross += v * T[kk++]; }
        }
        const var1 = sum2 - (sum * sum) / n;
        const ncc = cross / Math.sqrt(Math.max(var1, 1e-6) * st);
        S[(dy + R) * size + dx + R] = ncc;
        if (ncc > best) { best = ncc; bx = dx; by = dy; }
      }
    }
    // alt piksel (parabol)
    const at = (x, y) => (Math.abs(x) <= R && Math.abs(y) <= R ? S[(y + R) * size + x + R] : -2);
    let sx = 0, sy = 0;
    const l = at(bx - 1, by), rr = at(bx + 1, by), u = at(bx, by - 1), dn = at(bx, by + 1);
    if (l > -2 && rr > -2) { const den = l - 2 * best + rr; if (den < 0) sx = clamp(0.5 * (l - rr) / den, -0.5, 0.5); }
    if (u > -2 && dn > -2) { const den = u - 2 * best + dn; if (den < 0) sy = clamp(0.5 * (u - dn) / den, -0.5, 0.5); }
    return { p: [(cx + bx + sx) / sc, (cy + by + sy) / sc], score: best };
  }
  async trackStep() {
    const ds = this.drawings.filter(d => d.trackOn && d.tracks);
    const f0 = this.frame;
    if (f0 >= this.frameCount - 1) return false;
    if (this.shownFrame !== f0) await this.seekAsync(f0);
    const g0 = this.grabGray();
    await this.seekAsync(f0 + 1);
    const g1 = this.grabGray();
    const st = this.app.settings;
    const opt = { r: st.trackTpl || 10, R: st.trackSearch || 24 };
    let lost = null;
    for (const d of ds) {
      d.tracks.forEach((t, i) => {
        if (!t) return;
        const p0 = t.get(f0);
        const prev = t.has(f0 - 1) ? t.get(f0 - 1) : null;
        const pred = prev ? [p0[0] - prev[0], p0[1] - prev[1]] : [0, 0];
        // önce tahmini konumda, olmazsa hareketsiz varsayımla, sonra genişleyen alanda ara
        const good = 0.8, min = st.trackMin ?? 0.7;
        let res = this.matchPoint(g0, g1, p0, pred, opt);
        const tries = [[[0, 0], opt.R], [pred, opt.R * 2.5], [[0, 0], opt.R * 2.5]];
        for (const [pr, R] of tries) {
          if (res && res.score >= good) break;
          if (R === opt.R && !(pred[0] || pred[1])) continue;
          const r2 = this.matchPoint(g0, g1, p0, pr, { r: opt.r, R: Math.round(R) });
          // geniş alanda bulunan uzak eşleşme ancak çok benzerse kabul edilir (bulanık karelerde yanlış hedefe atlamayı önler)
          if (r2 && R > opt.R) r2.score -= 0.1;
          if (r2 && (!res || r2.score > res.score)) res = r2;
        }
        // Uzun süreli şablon: hedefin son net görüntüsü. Kol gibi geçen bir nesne hedefi kapatınca
        // kare kare şablon o nesneye kayabilir; bu yüzden önce son net görüntüyle eşleştir,
        // o başarısızsa yalnızca hareket tahminiyle uyumlu kısa süreli eşleşmeyi kabul et, yoksa tahminle devam et.
        const sure = 0.9;
        if (!t._mem) t._mem = { g: g0, p: p0, f: f0 };
        const mem = t._mem;
        const guess = [p0[0] + pred[0], p0[1] + pred[1]];
        const r3 = mem.g === g0 ? res : this.matchPoint(mem.g, g1, mem.p, [guess[0] - mem.p[0], guess[1] - mem.p[1]], { r: opt.r, R: Math.round(opt.R * 1.5) });
        const tol = Math.max(4, 0.35 * Math.hypot(pred[0], pred[1]) + 3);
        let pick = null;
        if (r3 && r3.score >= min) pick = r3;
        else if (res && res.score >= min && dist(res.p, guess) <= tol) pick = res;
        if (pick) {
          t.set(f0 + 1, pick.p);
          t._coast = 0;
          if (pick === r3 && r3.score >= sure && (!res || dist(res.p, r3.p) < 2)) t._mem = { g: g1, p: r3.p, f: f0 + 1 };
          else if (pick === res && res.score >= sure) t._mem = { g: g1, p: res.p, f: f0 + 1 };
        } else if ((t._coast || 0) < (st.trackCoast ?? 8) && (pred[0] || pred[1])) {
          t.set(f0 + 1, guess);
          t._coast = (t._coast || 0) + 1;
        } else lost = d;
      });
    }
    this.requestRender();
    this.drawTimeline();
    if (lost) {
      this.app.toast(`“${lost.name || TYPE_NAMES[lost.type]}” takibi zayıfladı — noktayı sürükleyerek düzelt ve devam et.`, 5000);
      return false;
    }
    return true;
  }
  async runTracking() {
    if (this.tracking) return;
    this.tracking = true;
    for (const d of this.drawings) if (d.tracks) d.tracks.forEach(t => { if (t) { t._mem = null; t._coast = 0; } });
    this.updateControls();
    this.app.onPlayState(this, true);
    while (this.tracking && this.frame < this.zone[1]) {
      const ok = await this.trackStep();
      this.updateTime();
      if (!ok) break;
      await new Promise(r => setTimeout(r, 0));
    }
    this.tracking = false;
    this.updateControls();
    this.changed();
    this.app.onPlayState(this, false);
  }

  /* ---------------- Proje ---------------- */
  toProject() {
    return {
      app: 'KineLab', v: 1,
      video: this.file ? { name: this.file.name, size: this.file.size, w: this.vw, h: this.vh } : null,
      fps: this.fps, fpsManual: !!this.fpsManual, fileFps: this.fileFps, captureFps: this.captureFps, frameCount: this.frameCount,
      timeOrigin: this.timeOrigin, syncFrame: this.syncFrame, zone: this.zone, speed: this.speed, loop: this.loop,
      calib: this.calib, view: { mirror: this.view.mirror, rot: this.view.rot }, adjust: this.adjust,
      keyframes: this.keyframes.map(k => ({ id: k.id, f: k.f, title: k.title, comment: k.comment })),
      drawings: this.drawings.map(serDrawing),
    };
  }
  applyProject(p, quiet) {
    this.pushUndo();
    if (p.captureFps && (!p.fileFps || Math.abs(p.captureFps - p.fileFps) / p.fileFps > 0.02)) this.captureFps = p.captureFps;
    if (p.fpsManual && p.fps && Math.abs(p.fps - this.fps) > 0.01 && p.video && this.file && p.video.name === this.file.name) { this.fps = p.fps; this.frameCount = Math.max(1, Math.round(this.video.duration * this.fps)); }
    this.timeOrigin = p.timeOrigin || 0;
    this.syncFrame = p.syncFrame || 0;
    if (p.zone) this.zone = [clamp(p.zone[0], 0, this.frameCount - 1), clamp(p.zone[1], 0, this.frameCount - 1)];
    if (p.speed) this.speed = p.speed;
    if (p.loop != null) this.loop = p.loop;
    this.calib = Object.assign(this.defaultCalib(), p.calib || {});
    if (p.view) { this.view.mirror = !!p.view.mirror; this.view.rot = p.view.rot || 0; }
    if (p.adjust) this.adjust = { ...this.adjust, ...p.adjust };
    this.keyframes = (p.keyframes || []).map(k => ({ ...k }));
    this.drawings = (p.drawings || []).map(deserDrawing);
    this.selected = null;
    this.keyframes.forEach(k => this.queueThumb(k));
    this.updateMeta(); this.updateControls(); this.updateTime();
    this.changed();
    if (!quiet) this.app.toast('Proje yüklendi');
  }
}

function serDrawing(d) {
  const o = {};
  for (const k in d) if (k[0] !== '_' && k !== 'tracks') o[k] = d[k];
  o.tracks = d.tracks ? d.tracks.map(t => (t ? t.toJSON() : null)) : null;
  return o;
}
function deserDrawing(o) {
  const d = { ...o };
  d.tracks = o.tracks ? o.tracks.map(a => (a ? Track.from(a) : null)) : null;
  d.pts = (o.pts || []).map(p => [p[0], p[1]]);
  return d;
}

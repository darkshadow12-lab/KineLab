'use strict';
/* KineLab — çizim araçları: oluşturma, çizme, isabet testi */

const TOOLS = [
  { id: 'select', name: 'Seç / Taşı', key: 'V' },
  { id: 'pan', name: 'El – görüntüyü kaydır', key: 'H' },
  '|',
  { id: 'pencil', name: 'Kalem (serbest çizim)', key: 'P' },
  { id: 'line', name: 'Çizgi / mesafe ölçümü', key: 'L' },
  { id: 'arrow', name: 'Ok', key: 'A' },
  { id: 'poly', name: 'Çoklu çizgi (çift tık ile bitir)', key: 'Y' },
  { id: 'circle', name: 'Daire', key: 'C' },
  { id: 'rect', name: 'Dikdörtgen', key: 'R' },
  { id: 'text', name: 'Metin etiketi', key: 'T' },
  { id: 'number', name: 'Numaralı işaret', key: 'N' },
  '|',
  { id: 'marker', name: 'Nokta / koordinat', key: 'M' },
  { id: 'angle', name: 'Açı (3 nokta)', key: 'G' },
  { id: 'hangle', name: 'Yatay ile açı', key: 'J' },
  { id: 'vangle', name: 'Dikey ile açı', key: 'U' },
  { id: 'skeleton', name: 'İnsan modeli (eklem açıları)', key: 'S' },
  { id: 'chrono', name: 'Kronometre', key: 'O' },
  { id: 'track', name: 'Yörünge takibi (nokta izleme)', key: 'W' },
  { id: 'grid', name: 'Perspektif ızgara / düzlem', key: 'Z' },
  '|',
  { id: 'swimmer', name: 'Yüzücü modeli – yan görünüm (eklem açıları)', key: 'I' },
  { id: 'stroke', name: 'Kulaç / faz işaretleyici (1–7 tuşları)', key: 'X' },
  '|',
  { id: 'spotlight', name: 'Spot ışığı', key: 'Q' },
  { id: 'magnifier', name: 'Büyüteç', key: 'E' },
];
const TYPE_NAMES = {
  pencil: 'Kalem', line: 'Çizgi', poly: 'Çoklu çizgi', circle: 'Daire', rect: 'Dikdörtgen', text: 'Metin',
  number: 'Numara', marker: 'Nokta', angle: 'Açı', hangle: 'Yatay açı', vangle: 'Dikey açı', skeleton: 'İnsan modeli',
  chrono: 'Kronometre', track: 'Yörünge', grid: 'Izgara', spotlight: 'Spot ışığı', magnifier: 'Büyüteç',
  stroke: 'Kulaç analizi',
};
const DEFAULT_COLORS = {
  pencil: '#ff375f', line: '#ffd60a', poly: '#ffd60a', circle: '#0a84ff', rect: '#bf5af2', text: '#ffffff',
  number: '#ff9f0a', marker: '#64d2ff', angle: '#30d158', hangle: '#30d158', vangle: '#30d158', skeleton: '#30d158',
  chrono: '#ffffff', track: '#ff9f0a', grid: '#64d2ff', spotlight: '#ffffff', magnifier: '#ffd60a',
  swimmer: '#30d158', stroke: '#64d2ff',
};
const PALETTE = ['#ffffff', '#ffd60a', '#ff9f0a', '#ff453a', '#ff375f', '#bf5af2', '#0a84ff', '#64d2ff', '#30d158', '#000000'];
const UNTRACKABLE = new Set(['pencil', 'chrono', 'stroke']);

/* Yüzme kulaç fazları. Bir kulaç döngüsü: aynı kolun bir “Giriş”inden sonrakine kadar */
const SWIM_PHASES = [
  { k: 'entry', n: 'Giriş', key: '1', c: '#64d2ff', d: 'Elin suya girişi (döngü başlangıcı)' },
  { k: 'catch', n: 'Kavrama', key: '2', c: '#30d158', d: 'Elin suyu yakalayıp itici kuvvetin başladığı an' },
  { k: 'pull', n: 'Çekiş', key: '3', c: '#ffd60a', d: 'Çekiş evresinin başlangıcı (el omuz altına gelirken)' },
  { k: 'push', n: 'İtiş', key: '4', c: '#ff9f0a', d: 'İtiş evresinin başlangıcı (el gövde altından geriye)' },
  { k: 'exit', n: 'Çıkış', key: '5', c: '#ff375f', d: 'Elin sudan çıkışı / toparlanma başlangıcı' },
  { k: 'kick', n: 'Bacak vuruşu', key: '6', c: '#bf5af2', d: 'Bacak vuruşu (aşağı vuruşun sonu)' },
  { k: 'breath', n: 'Nefes', key: '7', c: '#ffffff', d: 'Nefes alma' },
  { k: 'lap', n: 'Bölüm başı', key: '8', c: '#ffd60a', d: 'Karşılaştırılacak bölümün başlangıcı (ör. 1. 50 m, 2. 50 m)' },
  { k: 'dist', n: 'Mesafe işareti', key: '9', c: '#ff6482', d: 'Başın bilinen bir havuz işaretini (duvar, 5 m bayrağı, 15 m ipi, 25 m…) geçtiği an — hareketli kamerada hız için' },
];
const SWIM_SINGLE = new Set(['kick', 'breath', 'lap', 'dist']);
const SWIM_PHASE = Object.fromEntries(SWIM_PHASES.map(p => [p.k, p]));
/* Kurbağalamada aynı tuşlar farklı anları işaretler */
const SWIM_BREAST = {
  entry: ['Süzülme başı', 'Kollar tam öne uzandı, vücut düz (döngü başlangıcı)'],
  catch: ['Kol çekişi başı', 'Eller öndeki uzanmış konumdan ayrılıp dışa/geriye hareket etmeye başlıyor'],
  pull: ['En geniş nokta', 'İsteğe bağlı: kollar en geniş noktada, eller içe dönüyor (yandan çekimde görülemeyebilir)'],
  push: ['Kol toparlanma', 'Eller göğüs önünde birleşti, öne uzanıyor'],
  exit: ['Bacak toparlanma', 'Dizler bükülmeye başlıyor, topuklar kalçaya geliyor'],
  kick: ['Bacak itişi', 'Topuklar kalçada; ayaklar dışa dönüp geriye itiyor'],
};
const phName = (d, k) => (d && d.style === 'breast' && SWIM_BREAST[k] ? SWIM_BREAST[k][0] : SWIM_PHASE[k].n);
const phDesc = (d, k) => (d && d.style === 'breast' && SWIM_BREAST[k] ? SWIM_BREAST[k][1] : SWIM_PHASE[k].d);
const SWIM_SEGMENTS_BREAST = [
  ['Süzülme', 'entry', 'catch'], ['Kol çekişi', 'catch', 'push'], ['Kol toparlanma', 'push', 'entry'],
  ['Bacak toparlanma', 'exit', 'kick'], ['Bacak itişi', 'kick', 'entry'],
];
const swimSegs = d => (d && d.style === 'breast' ? SWIM_SEGMENTS_BREAST : SWIM_SEGMENTS);
/* döngü içi faz aralıkları: [isim, başlangıç olayı, bitiş olayı] */
const SWIM_SEGMENTS = [
  ['Giriş–uzanma', 'entry', 'catch'], ['Kavrama', 'catch', 'pull'], ['Çekiş', 'pull', 'push'],
  ['İtiş', 'push', 'exit'], ['Toparlanma', 'exit', 'entry'],
];

/* İnsan modeli eklemleri */
const SK_JOINTS = [
  ['Baş', 0, 0], ['Boyun', 0, 0.12],
  ['Sağ omuz', -0.1, 0.15], ['Sağ dirsek', -0.14, 0.32], ['Sağ el bileği', -0.16, 0.47],
  ['Sol omuz', 0.1, 0.15], ['Sol dirsek', 0.14, 0.32], ['Sol el bileği', 0.16, 0.47],
  ['Sağ kalça', -0.07, 0.5], ['Sağ diz', -0.08, 0.72], ['Sağ ayak bileği', -0.08, 0.93],
  ['Sol kalça', 0.07, 0.5], ['Sol diz', 0.08, 0.72], ['Sol ayak bileği', 0.08, 0.93],
  ['Sağ ayak ucu', -0.15, 0.98], ['Sol ayak ucu', 0.15, 0.98],
];
const SK_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 6], [6, 7], [2, 8], [5, 11], [8, 11], [8, 9], [9, 10], [10, 14], [11, 12], [12, 13], [13, 15]];
const SK_RIGHT = new Set([2, 3, 4, 8, 9, 10, 14]);
/* [isim, uç1, tepe, uç2, grup] */
const SK_ANGLES = [
  ['Sağ dirsek', 2, 3, 4, 'arms'], ['Sol dirsek', 5, 6, 7, 'arms'],
  ['Sağ omuz', 8, 2, 3, 'arms'], ['Sol omuz', 11, 5, 6, 'arms'],
  ['Sağ kalça', 2, 8, 9, 'legs'], ['Sol kalça', 5, 11, 12, 'legs'],
  ['Sağ diz', 8, 9, 10, 'legs'], ['Sol diz', 11, 12, 13, 'legs'],
  ['Sağ ayak bileği', 9, 10, 14, 'legs'], ['Sol ayak bileği', 12, 13, 15, 'legs'],
];
/* Yan görünüm yüzücü modeli (yüzücü sağa doğru, yatay). Koordinatlar vücut boyu biriminde */
const SW_JOINTS = [
  ['Baş', 0.44, -0.02], ['Omuz', 0.3, 0.02], ['Dirsek', 0.44, 0.12], ['El bileği', 0.57, 0.17], ['Parmak ucu', 0.65, 0.19],
  ['Kalça', -0.02, 0.04], ['Diz', -0.24, 0.07], ['Ayak bileği', -0.45, 0.06], ['Ayak ucu', -0.53, 0.02],
];
const SW_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 6], [6, 7], [7, 8]];
const SW_ANGLES = [
  ['Dirsek', 1, 2, 3, 'arms'], ['El bileği', 2, 3, 4, 'arms'], ['Omuz', 5, 1, 2, 'arms'],
  ['Kalça', 1, 5, 6, 'legs'], ['Diz', 5, 6, 7, 'legs'], ['Ayak bileği', 6, 7, 8, 'legs'],
];
/* yataya göre eğimler: [isim, arka nokta, ön nokta] */
const SW_REFS = [['Gövde eğimi', 5, 1], ['Baş–omuz', 1, 0]];
const SK_MODELS = {
  body: { joints: SK_JOINTS, bones: SK_BONES, right: SK_RIGHT, angles: SK_ANGLES, refs: [] },
  side: { joints: SW_JOINTS, bones: SW_BONES, right: new Set(), angles: SW_ANGLES, refs: SW_REFS },
};
const skModel = d => SK_MODELS[d.model === 'side' ? 'side' : 'body'];
/* arka→ön doğrultusunun yataya eğimi (°); yüzme yönünden bağımsız, + = ön taraf yukarıda */
function swimIncl(back, front) {
  let deg = Math.atan2(front[1] - back[1], front[0] - back[0]) * DEG;
  if (deg > 90) deg = 180 - deg; else if (deg < -90) deg = -180 - deg;
  return deg;
}

/* Kulaç olaylarının özeti (f anına kadar) */
function strokeSummary(d, f, fps) {
  const ev = [...(d.events || [])].sort((a, b) => a.f - b.f);
  const upto = ev.filter(e => e.f <= f);
  const entries = side => ev.filter(e => e.k === 'entry' && (!side || e.s === side));
  const cycles = [];
  for (const s of ['R', 'L']) {
    const en = entries(s);
    for (let i = 1; i < en.length; i++) cycles.push({ s, f0: en[i - 1].f, f1: en[i].f, dur: (en[i].f - en[i - 1].f) / fps });
  }
  cycles.sort((a, b) => a.f0 - b.f0);
  const avg = cycles.length ? cycles.reduce((a, c) => a + c.dur, 0) / cycles.length : NaN;
  const done = cycles.filter(c => c.f1 <= f);
  const last = done[done.length - 1];
  const curSide = d.side || 'R';
  const SG = swimSegs(d);
  const lastEv = [...upto].reverse().find(e => (e.s === curSide || d.style === 'breast' || d.style === 'fly') && SG.some(s => s[1] === e.k));
  return {
    strokes: upto.filter(e => e.k === 'entry').length,
    strokesR: upto.filter(e => e.k === 'entry' && e.s === 'R').length,
    strokesL: upto.filter(e => e.k === 'entry' && e.s === 'L').length,
    kicks: upto.filter(e => e.k === 'kick').length,
    breaths: upto.filter(e => e.k === 'breath').length,
    rate: 60 / avg, cycles, last, phase: lastEv ? SG.find(s => s[1] === lastEv.k)[0] : null,
  };
}

/* ---------- Çizim yardımcıları ---------- */
function setStroke(ctx, d, E, w) {
  ctx.strokeStyle = d.color;
  ctx.fillStyle = d.color;
  ctx.lineWidth = (w ?? d.width) * E.u;
  ctx.setLineDash(d.dash === 'dash' ? [9 * E.u, 6 * E.u] : d.dash === 'dot' ? [1.5 * E.u, 5 * E.u] : []);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}
function pathLine(ctx, pts, closed) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (closed) ctx.closePath();
  ctx.stroke();
}
function arrowHead(ctx, a, b, size) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(b[0], b[1]);
  ctx.lineTo(b[0] - size * Math.cos(ang - 0.45), b[1] - size * Math.sin(ang - 0.45));
  ctx.lineTo(b[0] - size * Math.cos(ang + 0.45), b[1] - size * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
/* Etiket kutusu. anchor: kutunun konumlanacağı nokta */
function drawLabel(ctx, text, x, y, E, o = {}) {
  const fs = (o.size || 13) * E.u;
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = `${o.weight || 600} ${fs}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif`;
  const lines = String(text).replace(/: $/, '').split('\n');
  const w = Math.max(...lines.map(l => ctx.measureText(l).width));
  const lh = fs * 1.28, pd = 5 * E.u;
  const bw = w + pd * 2, bh = lh * lines.length + pd * 1.2;
  let bx = x, by = y;
  const al = o.align || 'tl';
  if (al === 'c') { bx -= bw / 2; by -= bh / 2; }
  else if (al === 'above') { bx -= bw / 2; by -= bh + 8 * E.u; }
  else if (al === 'right') { bx += 10 * E.u; by -= bh / 2; }
  ctx.globalAlpha *= 1;
  ctx.fillStyle = o.bg || 'rgba(12,12,16,0.78)';
  roundRect(ctx, bx, by, bw, bh, 4 * E.u);
  ctx.fill();
  if (o.border) { ctx.strokeStyle = o.border; ctx.lineWidth = 1.2 * E.u; ctx.stroke(); }
  ctx.fillStyle = o.color || '#fff';
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, bx + pd, by + pd * 0.75 + i * lh));
  ctx.restore();
  return [bx, by, bw, bh];
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const inBox = (m, b) => b && m[0] >= b[0] && m[0] <= b[0] + b[2] && m[1] >= b[1] && m[1] <= b[1] + b[3];
function nameLine(d) { return d.showName && d.name ? d.name + ': ' : ''; }

/* Açı yayı: tepe O, kollar A ve B (ekran), kısa taraftan */
function drawArc(ctx, O, A, B, r, d, E, fill = true) {
  const a1 = Math.atan2(A[1] - O[1], A[0] - O[0]);
  let a2 = Math.atan2(B[1] - O[1], B[0] - O[0]);
  let diff = a2 - a1;
  while (diff <= -Math.PI) diff += 2 * Math.PI;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  const full = d.angleMode === '360';
  let ccw = diff < 0;
  let end = a2;
  if (full) { ccw = true; } // ekran üzerinde saat yönünün tersi = dünya üzerinde saat yönünün tersi
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(O[0], O[1]);
  ctx.arc(O[0], O[1], r, a1, end, ccw);
  ctx.closePath();
  if (fill) { ctx.globalAlpha *= 0.22; ctx.fill(); ctx.globalAlpha /= 0.22; }
  ctx.beginPath();
  ctx.arc(O[0], O[1], r, a1, end, ccw);
  ctx.lineWidth = Math.max(1, d.width * 0.7) * E.u;
  ctx.stroke();
  ctx.restore();
  // etiket konumu: yayın orta açısı
  let mid;
  if (full) { let sweep = a1 - end; while (sweep < 0) sweep += 2 * Math.PI; mid = a1 - sweep / 2; }
  else mid = a1 + diff / 2;
  return [O[0] + Math.cos(mid) * (r + 14 * E.u), O[1] + Math.sin(mid) * (r + 14 * E.u)];
}
/* Dünya koordinatlarında açı (derece). mode: acute | 360 | signed */
function angleBetween(O, A, B, mode) {
  const a1 = Math.atan2(A[1] - O[1], A[0] - O[0]);
  const a2 = Math.atan2(B[1] - O[1], B[0] - O[0]);
  let ccw = (a2 - a1) * DEG;
  while (ccw < 0) ccw += 360;
  while (ccw >= 360) ccw -= 360;
  if (mode === '360') return ccw;
  if (mode === 'signed') return ccw > 180 ? ccw - 360 : ccw;
  return ccw > 180 ? 360 - ccw : ccw;
}
/* Yatay / dikey referansa göre açı */
function refAngle(O, A, kind, mode) {
  const dx = A[0] - O[0], dy = A[1] - O[1];
  let deg;
  if (kind === 'h') deg = Math.atan2(dy, dx) * DEG; // x ekseninden, saat yönü tersi
  else deg = Math.atan2(dx, dy) * DEG; // dikey (yukarı) eksenden, saat yönünde
  if (mode === '360') return (deg + 360) % 360;
  if (mode === 'signed') return deg;
  // dar açı: doğrunun referans eksenle yaptığı açı (0–90)
  let a = Math.abs(deg);
  if (a > 90) a = 180 - a;
  return a;
}

/* ---------- Tür tanımları ----------
   Her tür: render(ctx, d, P, E), hit(d, P, m, E) -> true | nokta indeksi
   P: ekran noktaları, E.ip: görüntü noktaları, E.f: kare, E.pl: oynatıcı, E.u: arayüz ölçeği, E.s: görüntü→ekran ölçeği */
const DT = {};

DT.line = {
  render(ctx, d, P, E) {
    setStroke(ctx, d, E);
    pathLine(ctx, P);
    const hs = (8 + d.width * 2) * E.u;
    if (d.arrowEnd) arrowHead(ctx, P[0], P[1], hs);
    if (d.arrowStart) arrowHead(ctx, P[1], P[0], hs);
    if (!d.arrowEnd && !d.arrowStart && d.width < 6) {
      ctx.save(); ctx.setLineDash([]);
      for (const p of P) { ctx.beginPath(); ctx.arc(p[0], p[1], 2.2 * E.u, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    let txt = '';
    if (d.measure) {
      txt = fmtNum(E.pl.distance(E.ip[0], E.ip[1], E.f), E.pl.decimals()) + ' ' + E.pl.unit();
      if (E.pl.calib.lineId === d.id) txt += ' ⚖';
    }
    txt = nameLine(d) + txt;
    if (txt) drawLabel(ctx, txt, (P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2, E, { align: 'above', border: d.color });
  },
  hit(d, P, m) { return segDist(m, P[0], P[1]) < 6 + d.width; },
};

DT.poly = {
  render(ctx, d, P, E) {
    setStroke(ctx, d, E);
    pathLine(ctx, P, d.closed);
    if (d.arrowEnd && P.length > 1) arrowHead(ctx, P[P.length - 2], P[P.length - 1], (8 + d.width * 2) * E.u);
    let txt = '';
    if (d.measure) {
      let L = 0;
      for (let i = 1; i < E.ip.length; i++) L += E.pl.distance(E.ip[i - 1], E.ip[i], E.f);
      if (d.closed && E.ip.length > 2) L += E.pl.distance(E.ip[E.ip.length - 1], E.ip[0], E.f);
      txt = 'Σ ' + fmtNum(L, E.pl.decimals()) + ' ' + E.pl.unit();
    }
    txt = nameLine(d) + txt;
    if (txt) drawLabel(ctx, txt, P[P.length - 1][0], P[P.length - 1][1], E, { align: 'right', border: d.color });
  },
  hit(d, P, m) { return polyDist(m, P, d.closed) < 6 + d.width; },
};

DT.pencil = {
  render(ctx, d, P, E) { setStroke(ctx, d, E); pathLine(ctx, P); },
  hit(d, P, m) { return polyDist(m, P) < 6 + d.width; },
  noHandles: true,
};

DT.circle = {
  render(ctx, d, P, E) {
    const r = dist(P[0], P[1]);
    setStroke(ctx, d, E);
    ctx.beginPath(); ctx.arc(P[0][0], P[0][1], r, 0, Math.PI * 2);
    if (d.fill) { ctx.globalAlpha *= 0.2; ctx.fill(); ctx.globalAlpha /= 0.2; }
    ctx.stroke();
    ctx.save(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(P[0][0], P[0][1], 2 * E.u, 0, 7); ctx.fill(); ctx.restore();
    let txt = '';
    if (d.measure) txt = 'r = ' + fmtNum(E.pl.distance(E.ip[0], E.ip[1], E.f), E.pl.decimals()) + ' ' + E.pl.unit();
    txt = nameLine(d) + txt;
    if (txt) drawLabel(ctx, txt, P[0][0], P[0][1] - r, E, { align: 'above', border: d.color });
  },
  hit(d, P, m) { const r = dist(P[0], P[1]), dd = dist(m, P[0]); return Math.abs(dd - r) < 6 + d.width || (d.fill && dd < r) || dd < 8; },
  moveAll: [0],
};

DT.rect = {
  render(ctx, d, P, E) {
    const x = Math.min(P[0][0], P[1][0]), y = Math.min(P[0][1], P[1][1]);
    const w = Math.abs(P[1][0] - P[0][0]), h = Math.abs(P[1][1] - P[0][1]);
    setStroke(ctx, d, E);
    ctx.beginPath(); ctx.rect(x, y, w, h);
    if (d.fill) { ctx.globalAlpha *= 0.2; ctx.fill(); ctx.globalAlpha /= 0.2; }
    ctx.stroke();
    let txt = '';
    if (d.measure) {
      const a = E.ip[0], b = E.ip[1];
      const W = E.pl.distance(a, [b[0], a[1]], E.f), H = E.pl.distance(a, [a[0], b[1]], E.f);
      txt = `${fmtNum(W, E.pl.decimals())} × ${fmtNum(H, E.pl.decimals())} ${E.pl.unit()}`;
    }
    txt = nameLine(d) + txt;
    if (txt) drawLabel(ctx, txt, x + w / 2, y, E, { align: 'above', border: d.color });
  },
  hit(d, P, m) {
    const c = [P[0], [P[1][0], P[0][1]], P[1], [P[0][0], P[1][1]]];
    return polyDist(m, c, true) < 6 + d.width || (d.fill && pointInPoly(m, c));
  },
};

DT.marker = {
  render(ctx, d, P, E) {
    const p = P[0], s = (7 + d.width) * E.u;
    setStroke(ctx, d, E);
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(p[0] - s, p[1]); ctx.lineTo(p[0] + s, p[1]); ctx.moveTo(p[0], p[1] - s); ctx.lineTo(p[0], p[1] + s); ctx.stroke();
    ctx.beginPath(); ctx.arc(p[0], p[1], s * 0.45, 0, 7); ctx.stroke();
    let txt = '';
    if (d.measure) {
      const w = E.pl.world(E.ip[0], E.f), dc = E.pl.decimals();
      txt = `x: ${fmtNum(w[0], dc)}  y: ${fmtNum(w[1], dc)} ${E.pl.unit()}`;
    }
    txt = nameLine(d) + txt;
    if (txt) drawLabel(ctx, txt, p[0] + 4 * E.u, p[1] - 4 * E.u, E, { align: 'right', border: d.color });
  },
  hit(d, P, m) { return dist(m, P[0]) < 12; },
};

DT.text = {
  render(ctx, d, P, E) {
    d._box = drawLabel(ctx, d.text || ' ', P[0][0], P[0][1], E, {
      size: d.font || 16, color: d.color, bg: d.noBg ? 'rgba(0,0,0,0)' : 'rgba(12,12,16,0.78)', border: d.noBg ? null : d.color, weight: 600,
    });
  },
  hit(d, P, m) { return inBox(m, d._box) || dist(m, P[0]) < 8; },
  noHandles: true,
};

DT.number = {
  render(ctx, d, P, E) {
    const r = (9 + (d.font || 14) * 0.35) * E.u, p = P[0];
    ctx.save(); ctx.setLineDash([]);
    ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1.5 * E.u; ctx.stroke();
    ctx.fillStyle = luminance(d.color) > 0.55 ? '#000' : '#fff';
    ctx.font = `700 ${r * 1.1}px -apple-system, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(d.n ?? 1), p[0], p[1] + r * 0.05);
    ctx.restore();
    if (d.showName && d.name) drawLabel(ctx, d.name, p[0] + r, p[1], E, { align: 'right' });
  },
  hit(d, P, m) { return dist(m, P[0]) < 16; },
};
function luminance(hex) {
  const v = parseInt(String(hex).slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
}

DT.angle = {
  render(ctx, d, P, E) {
    const [O, A, B] = P;
    setStroke(ctx, d, E);
    pathLine(ctx, [A, O, B]);
    const r = clamp(Math.min(dist(O, A), dist(O, B)) * 0.35, 14 * E.u, 60 * E.u);
    const lp = drawArc(ctx, O, A, B, r, d, E);
    const W = E.ip.map(p => E.pl.world(p, E.f));
    const v = angleBetween(W[0], W[1], W[2], d.angleMode);
    drawLabel(ctx, nameLine(d) + fmtNum(v, 1) + '°', lp[0], lp[1], E, { align: 'c', border: d.color });
  },
  hit(d, P, m) { return segDist(m, P[0], P[1]) < 7 || segDist(m, P[0], P[2]) < 7; },
};

function refAngleRender(kind) {
  return {
    render(ctx, d, P, E) {
      const [O, A] = P;
      const L = dist(O, A);
      // referans eksenin ekran yönü (dünya ekseninden)
      const w0 = E.pl.world(E.ip[0], E.f);
      const refW = kind === 'h' ? [w0[0] + 1, w0[1]] : [w0[0], w0[1] + 1];
      let R = E.pl.toScreenFromWorld(refW, E.f, E);
      let dir = [R[0] - O[0], R[1] - O[1]];
      const dl = Math.hypot(dir[0], dir[1]) || 1;
      dir = [dir[0] / dl, dir[1] / dl];
      // referans kolu A ile aynı tarafa döndür
      const dot = (A[0] - O[0]) * dir[0] + (A[1] - O[1]) * dir[1];
      if (dot < 0 && d.angleMode !== '360' && d.angleMode !== 'signed') dir = [-dir[0], -dir[1]];
      const Ref = [O[0] + dir[0] * L, O[1] + dir[1] * L];
      setStroke(ctx, d, E);
      pathLine(ctx, [O, A]);
      ctx.save(); ctx.setLineDash([4 * E.u, 4 * E.u]); ctx.lineWidth = Math.max(1, d.width * 0.6) * E.u;
      pathLine(ctx, [O, Ref]); ctx.restore();
      const r = clamp(L * 0.35, 14 * E.u, 60 * E.u);
      const lp = drawArc(ctx, O, Ref, A, r, { ...d, angleMode: 'acute' }, E);
      const W = E.ip.map(p => E.pl.world(p, E.f));
      const v = refAngle(W[0], W[1], kind, d.angleMode);
      drawLabel(ctx, nameLine(d) + fmtNum(v, 1) + '°', lp[0], lp[1], E, { align: 'c', border: d.color });
    },
    hit(d, P, m) { return segDist(m, P[0], P[1]) < 7; },
  };
}
DT.hangle = refAngleRender('h');
DT.vangle = refAngleRender('v');

DT.skeleton = {
  render(ctx, d, P, E) {
    const S = skModel(d);
    setStroke(ctx, d, E);
    for (const [a, b] of S.bones) {
      ctx.strokeStyle = d.sideColors && (S.right.has(a) || S.right.has(b)) && !(a === 1) && !(a === 8 && b === 11) ? '#ff453a' : d.color;
      pathLine(ctx, [P[a], P[b]]);
    }
    ctx.setLineDash([]);
    P.forEach((p, i) => {
      ctx.fillStyle = d.sideColors && S.right.has(i) ? '#ff453a' : d.color;
      ctx.beginPath(); ctx.arc(p[0], p[1], (i === 0 ? 6 : 3.5) * E.u, 0, 7); ctx.fill();
    });
    if (d.showAngles && d.showAngles !== 'none') {
      const W = E.ip.map(p => E.pl.world(p, E.f));
      for (const [nm, a, o, b, grp] of S.angles) {
        if (d.showAngles !== 'all' && d.showAngles !== grp) continue;
        const v = angleBetween(W[o], W[a], W[b], 'acute');
        const lp = drawArc(ctx, P[o], P[a], P[b], 16 * E.u, { ...d, angleMode: 'acute' }, E, true);
        drawLabel(ctx, (d.model === 'side' ? nm + ' ' : '') + fmtNum(v, 0) + '°', lp[0], lp[1], E, { align: 'c', size: 11 });
      }
      for (const [nm, a, b] of S.refs) {
        const v = swimIncl(W[a], W[b]);
        const m = [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2];
        drawLabel(ctx, `${nm} ${fmtNum(v, 0)}°`, m[0], m[1] - 6 * E.u, E, { align: 'above', size: 11, border: d.color });
      }
    }
    if (d.showName && d.name) drawLabel(ctx, d.name, P[0][0], P[0][1] - 10 * E.u, E, { align: 'above' });
  },
  hit(d, P, m) { return skModel(d).bones.some(([a, b]) => segDist(m, P[a], P[b]) < 7); },
};

DT.chrono = {
  render(ctx, d, P, E) {
    const t = E.pl.chronoValue(d, E.f);
    const running = d.start != null && E.f >= d.start && (d.stop == null || E.f < d.stop);
    const txt = (d.name ? d.name + '\n' : '') + fmtClock(Math.max(0, t));
    d._box = drawLabel(ctx, txt, P[0][0], P[0][1], E, { size: d.font || 20, color: d.color, border: running ? '#30d158' : (d.start == null ? '#8e8e93' : '#ff453a'), weight: 700 });
  },
  hit(d, P, m) { return inBox(m, d._box); },
  noHandles: true,
};

DT.stroke = {
  render(ctx, d, P, E) {
    const S = strokeSummary(d, E.f, E.pl.captureFps);
    const lines = [d.name || 'Kulaç analizi'];
    lines.push(`${d.style === 'breast' || d.style === 'fly' ? 'Döngü' : 'Kulaç'}: ${S.strokes}${S.strokesL ? `  (sağ ${S.strokesR} · sol ${S.strokesL})` : ''}`);
    lines.push(`Frekans: ${isFinite(S.rate) ? fmtNum(S.rate, 1) + ' döngü/dk' : '–'}`);
    if (S.last) lines.push(`Son döngü: ${fmtNum(S.last.dur, 2)} s`);
    if (S.kicks || S.breaths) lines.push(`Vuruş: ${S.kicks} · Nefes: ${S.breaths}`);
    if (S.phase) lines.push(d.style === 'breast' || d.style === 'fly' ? `Faz: ${S.phase}` : `Faz (${d.side === 'L' ? 'sol' : 'sağ'}): ${S.phase}`);
    // bu karede olay varsa vurgula
    const now = (d.events || []).filter(e => e.f === E.f);
    if (now.length) lines.push('● ' + now.map(e => phName(d, e.k) + (e.k === 'dist' ? ` ${fmtNum(e.m, 0)} m` : '') + (SWIM_SINGLE.has(e.k) || d.style === 'breast' || d.style === 'fly' ? '' : e.s === 'L' ? ' (sol)' : ' (sağ)')).join(', '));
    d._box = drawLabel(ctx, lines.join('\n'), P[0][0], P[0][1], E, { size: d.font || 14, color: '#fff', border: now.length ? SWIM_PHASE[now[0].k].c : d.color, weight: 600 });
  },
  hit(d, P, m) { return inBox(m, d._box); },
  noHandles: true,
};

DT.track = {
  render(ctx, d, P, E) {
    const tr = d.tracks && d.tracks[0];
    const mode = d.pathMode || 'full';
    if (tr && tr.size > 1 && mode !== 'none') {
      const keys = tr.keys();
      const pts = [];
      const fut = [];
      for (const f of keys) {
        const s = E.toS(tr.m.get(f));
        if (f <= E.f) pts.push(s); else fut.push(s);
      }
      setStroke(ctx, d, E);
      if (pts.length > 1) pathLine(ctx, pts);
      if (mode === 'full' && fut.length) {
        ctx.save(); ctx.globalAlpha *= 0.35;
        pathLine(ctx, pts.length ? [pts[pts.length - 1], ...fut] : fut);
        ctx.restore();
      }
      if (d.showDots) {
        ctx.save(); ctx.setLineDash([]);
        for (const p of pts) { ctx.beginPath(); ctx.arc(p[0], p[1], 1.8 * E.u, 0, 7); ctx.fill(); }
        ctx.restore();
      }
    }
    const p = P[0];
    ctx.save(); ctx.setLineDash([]);
    ctx.strokeStyle = d.color; ctx.lineWidth = 2 * E.u;
    ctx.beginPath(); ctx.arc(p[0], p[1], 7 * E.u, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p[0] - 11 * E.u, p[1]); ctx.lineTo(p[0] + 11 * E.u, p[1]); ctx.moveTo(p[0], p[1] - 11 * E.u); ctx.lineTo(p[0], p[1] + 11 * E.u); ctx.stroke();
    if (d.trackOn) { ctx.fillStyle = '#ff453a'; ctx.beginPath(); ctx.arc(p[0], p[1], 2.5 * E.u, 0, 7); ctx.fill(); }
    ctx.restore();
    if (d.showVector && tr && tr.size > 2) {
      const v = E.pl.pointVelocity(d, 0, E.f);
      if (v) {
        const k = d.vectorScale || 0.25; // saniye → ekranda gösterilen yol
        const w = E.pl.world(E.ip[0], E.f);
        const tip = E.pl.toScreenFromWorld([w[0] + v[0] * k, w[1] + v[1] * k], E.f, E);
        ctx.save(); ctx.strokeStyle = ctx.fillStyle = '#64d2ff'; ctx.lineWidth = 2 * E.u;
        pathLine(ctx, [p, tip]); arrowHead(ctx, p, tip, 9 * E.u); ctx.restore();
      }
    }
    const lm = d.labelMode || 'speed';
    let txt = nameLine(d);
    const dc = E.pl.decimals();
    if (lm === 'speed') { const v = E.pl.pointVelocity(d, 0, E.f); txt += v ? `${fmtNum(Math.hypot(v[0], v[1]), dc)} ${E.pl.unit()}/s` : ''; }
    else if (lm === 'dist') txt += fmtNum(E.pl.pathLength(d, 0, E.f), dc) + ' ' + E.pl.unit();
    else if (lm === 'coord') { const w = E.pl.world(E.ip[0], E.f); txt += `x: ${fmtNum(w[0], dc)} y: ${fmtNum(w[1], dc)}`; }
    else if (lm === 'accel') { const a = E.pl.pointAccel(d, 0, E.f); txt += a ? `${fmtNum(Math.hypot(a[0], a[1]), dc)} ${E.pl.unit()}/s²` : ''; }
    if (txt) drawLabel(ctx, txt, p[0] + 6 * E.u, p[1], E, { align: 'right', border: d.color });
  },
  hit(d, P, m) { return dist(m, P[0]) < 14; },
};

DT.grid = {
  render(ctx, d, P, E) {
    const H = homography([[0, 0], [1, 0], [1, 1], [0, 1]], P);
    if (!H) return;
    const nx = d.cols || 8, ny = d.rows || 8;
    setStroke(ctx, d, E, Math.max(1, d.width * 0.5));
    ctx.beginPath();
    for (let i = 0; i <= nx; i++) { const a = applyH(H, [i / nx, 0]), b = applyH(H, [i / nx, 1]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    for (let j = 0; j <= ny; j++) { const a = applyH(H, [0, j / ny]), b = applyH(H, [1, j / ny]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
    setStroke(ctx, d, E);
    pathLine(ctx, P, true);
    if (E.pl.calib.mode === 'plane' && E.pl.calib.gridId === d.id) {
      const c = E.pl.calib;
      drawLabel(ctx, `${nameLine(d)}${fmtNum(c.planeW, 2)} × ${fmtNum(c.planeH, 2)} ${c.unit} ⚖`, (P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2, E, { align: 'above', border: d.color });
    } else if (d.showName && d.name) drawLabel(ctx, d.name, P[0][0], P[0][1], E, { align: 'above' });
  },
  hit(d, P, m) { return polyDist(m, P, true) < 8; },
};

DT.spotlight = {
  /* karartma, oynatıcıda tüm spotlar için tek geçişte çizilir */
  render(ctx, d, P, E) {
    ctx.save();
    ctx.strokeStyle = d.color; ctx.lineWidth = 1.5 * E.u; ctx.globalAlpha *= 0.8;
    ctx.beginPath(); ctx.arc(P[0][0], P[0][1], dist(P[0], P[1]), 0, 7); ctx.stroke();
    ctx.restore();
  },
  hit(d, P, m) { const r = dist(P[0], P[1]), dd = dist(m, P[0]); return dd < r; },
  moveAll: [0],
};

DT.magnifier = {
  render(ctx, d, P, E) {
    const z = d.zoom || 2.5, bs = (d.size || 170) * E.u;
    const S = E.ip[0], B = P[1];
    const sw = bs / (E.s * z);
    const vid = E.pl.video;
    const Ss = P[0], ssz = bs / z;
    ctx.save();
    ctx.setLineDash([]);
    ctx.strokeStyle = d.color; ctx.lineWidth = 1.5 * E.u;
    ctx.beginPath(); ctx.moveTo(Ss[0], Ss[1]); ctx.lineTo(B[0], B[1]); ctx.globalAlpha *= 0.5; ctx.stroke(); ctx.globalAlpha /= 0.5;
    ctx.strokeRect(Ss[0] - ssz / 2, Ss[1] - ssz / 2, ssz, ssz);
    ctx.beginPath(); ctx.rect(B[0] - bs / 2, B[1] - bs / 2, bs, bs); ctx.save(); ctx.clip();
    ctx.fillStyle = '#000'; ctx.fillRect(B[0] - bs / 2, B[1] - bs / 2, bs, bs);
    ctx.filter = E.pl.filterCSS();
    if (vid.readyState >= 2) ctx.drawImage(vid, S[0] - sw / 2, S[1] - sw / 2, sw, sw, B[0] - bs / 2, B[1] - bs / 2, bs, bs);
    ctx.filter = 'none';
    ctx.restore();
    ctx.lineWidth = 2.5 * E.u; ctx.strokeRect(B[0] - bs / 2, B[1] - bs / 2, bs, bs);
    ctx.restore();
    d._box = [B[0] - bs / 2, B[1] - bs / 2, bs, bs];
  },
  hit(d, P, m) { return inBox(m, d._box) ? 1 : dist(m, P[0]) < 12 ? 0 : false; },
};

/* ---------- Varsayılan geometri ile oluşturma ---------- */
function newDrawing(type, base) {
  return Object.assign({
    id: uid(), type, pts: [], color: DEFAULT_COLORS[type] || '#ffd60a', width: 2.5, dash: 'solid',
    vis: 'always', fade: 20, name: '', showName: false, measure: false, tracks: null, trackOn: false,
  }, base || {});
}

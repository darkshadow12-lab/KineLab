'use strict';
/* KineLab — yardımcı fonksiyonlar: DOM, matematik, filtreler, dosya yazıcıları */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const uid = () => Math.random().toString(36).slice(2, 10);
const DEG = 180 / Math.PI;

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function polyDist(p, pts, closed) {
  let m = Infinity;
  for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segDist(p, pts[i], pts[i + 1]));
  if (closed && pts.length > 2) m = Math.min(m, segDist(p, pts[pts.length - 1], pts[0]));
  return m;
}
function pointInPoly(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function fmtNum(v, d = 2) {
  if (v == null || !isFinite(v)) return '–';
  return v.toFixed(d).replace('.', ',');
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad(n, w = 2) { return String(Math.floor(Math.abs(n))).padStart(w, '0'); }

/* Zaman biçimlendirme. sec: gerçek zaman (saniye), frame: kare no */
function fmtTime(sec, frame, mode, fps) {
  const neg = sec < -1e-9;
  const s = Math.abs(sec);
  const sign = neg ? '-' : '';
  switch (mode) {
    case 'frames': return `${frame}`;
    case 'ms': return `${sign}${Math.round(s * 1000)} ms`;
    case 'tc': {
      const ff = Math.floor((s % 1) * fps + 1e-6);
      return `${sign}${pad(s / 3600)}:${pad((s / 60) % 60)}:${pad(s % 60)}:${pad(ff)}`;
    }
    case 'both':
      return `${fmtClock(s, sign)} [${frame}]`;
    default:
      return fmtClock(s, sign);
  }
}
function fmtClock(s, sign = '') {
  const h = Math.floor(s / 3600), m = Math.floor((s / 60) % 60);
  const sec = s - h * 3600 - m * 60;
  const ss = sec.toFixed(3).padStart(6, '0').replace('.', ',');
  return h ? `${sign}${h}:${pad(m)}:${ss}` : `${sign}${m}:${ss}`;
}

/* ---------- Homografi (perspektif kalibrasyonu) ---------- */
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    if (Math.abs(d) < 1e-12) return null;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [X, Y] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]); b.push(X);
    A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]); b.push(Y);
  }
  const h = solveLinear(A, b);
  return h ? [...h, 1] : null;
}
function applyH(H, p) {
  const w = H[6] * p[0] + H[7] * p[1] + H[8];
  return [(H[0] * p[0] + H[1] * p[1] + H[2]) / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / w];
}

/* ---------- Butterworth alçak geçiren filtre (2. derece, çift geçiş, Winter) ---------- */
function butterworth(data, fs, fc) {
  const n = data.length;
  if (n < 6 || !(fc > 0)) return data.slice();
  const fcc = Math.min(fc / 0.802, fs * 0.49);
  const wc = Math.tan((Math.PI * fcc) / fs);
  const k1 = Math.SQRT2 * wc, k2 = wc * wc;
  const a0 = k2 / (1 + k1 + k2), a1 = 2 * a0, a2 = a0;
  const k3 = (2 * a0) / k2;
  const b1 = -2 * a0 + k3, b2 = 1 - 2 * a0 - k3;
  const np = Math.min(n - 1, 20);
  const x = [];
  for (let i = np; i >= 1; i--) x.push(2 * data[0] - data[i]);
  x.push(...data);
  for (let i = n - 2; i >= n - 1 - np; i--) x.push(2 * data[n - 1] - data[i]);
  const pass = (a) => {
    const y = a.slice();
    for (let i = 2; i < a.length; i++) y[i] = a0 * a[i] + a1 * a[i - 1] + a2 * a[i - 2] + b1 * y[i - 1] + b2 * y[i - 2];
    return y;
  };
  const y = pass(pass(x).reverse()).reverse();
  return y.slice(np, np + n);
}
/* Merkezi fark türevi */
function derivative(vals, t) {
  const n = vals.length, out = new Array(n).fill(NaN);
  if (n < 2) return out;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dt = t[b] - t[a];
    out[i] = dt ? (vals[b] - vals[a]) / dt : NaN;
  }
  return out;
}

/* ---------- İzleme verisi (kare -> nokta) ---------- */
class Track {
  constructor() { this.m = new Map(); this.k = null; }
  get size() { return this.m.size; }
  has(f) { return this.m.has(f); }
  set(f, p) { this.m.set(f, [p[0], p[1]]); this.k = null; }
  del(f) { this.m.delete(f); this.k = null; }
  keys() { if (!this.k) this.k = [...this.m.keys()].sort((a, b) => a - b); return this.k; }
  range() { const k = this.keys(); return k.length ? [k[0], k[k.length - 1]] : null; }
  get(f) {
    const v = this.m.get(f);
    if (v) return v;
    const k = this.keys();
    if (!k.length) return null;
    if (f <= k[0]) return this.m.get(k[0]);
    if (f >= k[k.length - 1]) return this.m.get(k[k.length - 1]);
    let lo = 0, hi = k.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (k[mid] < f) lo = mid; else hi = mid; }
    const a = this.m.get(k[lo]), b = this.m.get(k[hi]), t = (f - k[lo]) / (k[hi] - k[lo]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  clearAfter(f) { for (const k of [...this.m.keys()]) if (k > f) this.m.delete(k); this.k = null; }
  toJSON() { return this.keys().map(f => { const p = this.m.get(f); return [f, Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]; }); }
  static from(a) { const t = new Track(); for (const [f, x, y] of a || []) t.m.set(f, [x, y]); return t; }
}

/* ---------- ZIP (sıkıştırmasız) ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipBlob(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const dtime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const ddate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(8, 0, true); h.setUint16(10, dtime, true); h.setUint16(12, ddate, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dtime, true); c.setUint16(14, ddate, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(c.buffer, name);
    offset += 30 + name.length + data.length;
  }
  const csize = central.reduce((s, b) => s + (b.byteLength ?? b.length), 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, csize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}

/* ---------- Excel (.xlsx) yazıcı ---------- */
function xmlEsc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''); }
function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function xlsxBlob(sheets) {
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const used = new Set();
  const names = sheets.map((s, i) => {
    let n = String(s.name || `Sayfa${i + 1}`).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || `Sayfa${i + 1}`;
    let base = n, k = 2;
    while (used.has(n.toLowerCase())) n = (base.slice(0, 28) + ' ' + k++);
    used.add(n.toLowerCase());
    return n;
  });
  const files = [];
  files.push({ name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` });
  files.push({ name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>` });
  files.push({ name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>` });
  files.push({ name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>` });
  sheets.forEach((s, i) => {
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1);
      if (v == null || v === '') return '';
      if (typeof v === 'number') return isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : '';
      // yalnız sayfada formulas:true ise '=' ile başlayan metin formül olur; aksi halde düz metin (kullanıcı metni formül sayılmaz)
      if (s.formulas === true && typeof v === 'string' && v.length > 1 && v[0] === '=') return `<c r="${ref}"><f>${xmlEsc(v.slice(1))}</f></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${ns}"><sheetData>${rows}</sheetData></worksheet>` });
  });
  const b = zipBlob(files);
  return new Blob([b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function csvBlob(rows, sep = ';', dec = ',') {
  const cell = v => {
    if (v == null) return '';
    if (typeof v === 'number') return isFinite(v) ? String(v).replace('.', dec) : '';
    const s = String(v);
    return /[";\n,\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const txt = rows.map(r => r.map(cell).join(sep)).join('\r\n');
  return new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' });
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
function canvasBlob(c, type = 'image/png', q = 0.92) {
  return new Promise(res => c.toBlob(res, type, q));
}
function baseName(name) { return String(name || 'video').replace(/\.[^.]+$/, ''); }
function stamp() { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; }

/* ---------- MP4/MOV kare hızı tespiti (moov/stts okuma) ---------- */
async function detectMp4Info(file) {
  const rd = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const str4 = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  let pos = 0, moov = null;
  for (let guard = 0; pos < file.size && guard < 200; guard++) {
    const h = await rd(pos, Math.min(pos + 16, file.size));
    if (h.byteLength < 8) break;
    let size = h.getUint32(0), type = str4(h, 4);
    if (size === 1 && h.byteLength >= 16) size = h.getUint32(8) * 4294967296 + h.getUint32(12);
    else if (size === 0) size = file.size - pos;
    if (size < 8) break;
    if (type === 'moov') { if (size > 300e6) return null; moov = await rd(pos, pos + size); break; }
    pos += size;
  }
  if (!moov) return null;
  const tracks = [];
  const walk = (v, start, end, ctx) => {
    let p = start;
    while (p + 8 <= end) {
      let size = v.getUint32(p), hdr = 8;
      const type = str4(v, p + 4);
      if (size === 1) { size = v.getUint32(p + 8) * 4294967296 + v.getUint32(p + 12); hdr = 16; }
      if (size < 8 || p + size > end) size = end - p;
      const b = p + hdr;
      if (type === 'trak') { const t = {}; tracks.push(t); walk(v, b, p + size, t); }
      else if (['mdia', 'minf', 'stbl', 'edts'].includes(type)) walk(v, b, p + size, ctx);
      else if (ctx && type === 'hdlr' && !ctx.handler) ctx.handler = str4(v, b + 8); // minf içindeki veri işleyicisi (alis) video etiketini ezmesin
      else if (ctx && type === 'mdhd') {
        const ver = v.getUint8(b);
        ctx.timescale = ver === 1 ? v.getUint32(b + 20) : v.getUint32(b + 12);
      } else if (ctx && type === 'stts') {
        const n = v.getUint32(b + 4);
        const ent = [];
        for (let i = 0; i < n && b + 8 + i * 8 + 8 <= end; i++) ent.push([v.getUint32(b + 8 + i * 8), v.getUint32(b + 12 + i * 8)]);
        ctx.stts = ent;
      }
      p += size;
    }
  };
  walk(moov, 8, moov.byteLength, null);
  const t = tracks.find(t => t.handler === 'vide' && t.stts && t.timescale);
  if (!t) return null;
  let total = 0, dur = 0, best = null;
  for (const [c, d] of t.stts) { total += c; dur += c * d; if (!best || c > best[0]) best = [c, d]; }
  if (!total || !dur) return null;
  let fps = (t.timescale * total) / dur;
  if (best && best[0] / total > 0.9 && best[1]) fps = t.timescale / best[1];
  return { fps, frames: total };
}
/* Tarayıcı ile kare hızı tahmini (requestVideoFrameCallback) */
function estimateFpsRVFC(video, ms = 900) {
  return new Promise(resolve => {
    if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return resolve(null);
    const times = [];
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      video.pause();
      const d = [];
      for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 1e-4) d.push(x); }
      if (d.length < 3) return resolve(null);
      d.sort((a, b) => a - b);
      resolve(1 / d[Math.floor(d.length * 0.25)]);
    };
    const cb = (now, meta) => { times.push(meta.mediaTime); if (!done) video.requestVideoFrameCallback(cb); };
    video.requestVideoFrameCallback(cb);
    const wasMuted = video.muted; video.muted = true;
    video.play().then(() => setTimeout(() => { finish(); video.muted = wasMuted; }, ms)).catch(() => { done = true; resolve(null); });
  });
}
/* Yaygın kare hızlarına yuvarla */
function snapFps(f) {
  const common = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120, 240, 480];
  let best = null;
  for (const c of common) if (Math.abs(f - c) / c < 0.004 && (best == null || Math.abs(f - c) < Math.abs(f - best))) best = c;
  if (best != null) return best;
  return Math.round(f * 1000) / 1000;
}

/* ---------- Simgeler (SVG) ---------- */
const SVG = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICONS = {
  select: SVG('<path d="M5 3l14 8-6 1.5L10 19z" fill="currentColor" fill-opacity=".15"/>'),
  pan: SVG('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
  pencil: SVG('<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>'),
  line: SVG('<path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.6" fill="currentColor"/><circle cx="19" cy="5" r="1.6" fill="currentColor"/>'),
  arrow: SVG('<path d="M5 19L19 5M10 5h9v9"/>'),
  poly: SVG('<path d="M4 18l5-9 6 6 5-11"/>'),
  circle: SVG('<circle cx="12" cy="12" r="8"/>'),
  rect: SVG('<rect x="4" y="6" width="16" height="12" rx="1"/>'),
  marker: SVG('<path d="M12 4v16M4 12h16"/><circle cx="12" cy="12" r="3"/>'),
  text: SVG('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  number: SVG('<circle cx="12" cy="12" r="8"/><path d="M10.5 9l2-1.5V16"/>'),
  angle: SVG('<path d="M4 19L20 19M4 19L15 5"/><path d="M10 19a6 6 0 0 0-2.3-4.7"/>'),
  hangle: SVG('<path d="M4 18h16" stroke-dasharray="2 3"/><path d="M4 18L18 7"/><path d="M11 18a7 7 0 0 0-1.5-4.4"/>'),
  vangle: SVG('<path d="M7 20V4" stroke-dasharray="2 3"/><path d="M7 20L17 6"/><path d="M7 12a8 8 0 0 0 4.5 1.3"/>'),
  chrono: SVG('<circle cx="12" cy="13" r="7"/><path d="M12 13V9M10 3h4M12 3v3"/>'),
  track: SVG('<path d="M4 18c3-8 6 2 9-5s5-6 7-7" stroke-dasharray="2.5 2.5"/><circle cx="20" cy="6" r="2.2" fill="currentColor"/>'),
  skeleton: SVG('<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M7 9l5 1 5-1M12 14l-3 7M12 14l3 7"/>'),
  swimmer: SVG('<circle cx="19" cy="9" r="1.8"/><path d="M3 13l6-1 7-2.5 3.5 3M9 12l-3-3M16 9.5l-2 4"/><path d="M2 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" stroke-width="1.4"/>'),
  stroke: SVG('<path d="M2 17c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" stroke-width="1.4"/><path d="M5 4v9M10 4v9M15 4v9" stroke-dasharray="1.5 2"/><circle cx="20" cy="7" r="2.5"/><path d="M20 5.5V7l1 .8"/>'),
  grid: SVG('<path d="M6 6l12-1 2 14H4z"/><path d="M12 5.5l0 14M5 12.5h14"/>'),
  spotlight: SVG('<circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>'),
  magnifier: SVG('<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5L20 20"/><path d="M8 10h4M10 8v4"/>'),
  play: SVG('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  pause: SVG('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/>'),
  stepf: SVG('<path d="M6 5v14l9-7z" fill="currentColor"/><path d="M18 5v14"/>'),
  stepb: SVG('<path d="M18 5v14l-9-7z" fill="currentColor"/><path d="M6 5v14"/>'),
  first: SVG('<path d="M19 5v14l-8-7zM11 5v14l-7-7z" fill="currentColor"/>'),
  last: SVG('<path d="M5 5v14l8-7zM13 5v14l7-7z" fill="currentColor"/>'),
  prevkf: SVG('<path d="M15 6l-6 6 6 6"/><path d="M6 12l-2-2-2 2 2 2z" fill="currentColor" transform="translate(16 0)"/>'),
  nextkf: SVG('<path d="M9 6l6 6-6 6"/><path d="M6 12l-2-2-2 2 2 2z" fill="currentColor" transform="translate(-0.5 0)"/>'),
  loop: SVG('<path d="M4 12a6 6 0 0 1 6-6h8l-3-3M20 12a6 6 0 0 1-6 6H6l3 3"/>'),
  kf: SVG('<path d="M12 3l7 9-7 9-7-9z" fill="currentColor" fill-opacity=".25"/><path d="M12 9v6M9 12h6"/>'),
  zin: SVG('<path d="M9 4H5v16h4"/><path d="M14 12h6M17 9l3 3-3 3"/>'),
  zout: SVG('<path d="M15 4h4v16h-4"/><path d="M4 12h6M7 9l3 3-3 3"/>'),
  zreset: SVG('<path d="M8 4H4v16h4M16 4h4v16h-4"/>'),
  sync: SVG('<path d="M4 8h14l-3-3M20 16H6l3 3"/>'),
  mute: SVG('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6M21 9l-4 6"/>'),
  sound: SVG('<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  close: SVG('<path d="M6 6l12 12M18 6L6 18"/>'),
  open: SVG('<path d="M3 7h6l2 2h10v10H3z"/>'),
  trackgo: SVG('<path d="M6 4.5v15l12-7.5z" fill="currentColor" fill-opacity=".2"/><circle cx="10" cy="12" r="2" fill="currentColor"/>'),
};

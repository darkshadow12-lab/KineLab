/* KineLab — doğrulama ve güvenilirlik araçları
   1) İstatistik: ICC (Shrout & Fleiss 1979; McGraw & Wong 1996), SEM, MDC, tipik hata,
      Bland-Altman (1986, 1999), Lin CCC, hata ölçütleri.
   2) Ölçüm belirsizliği: zaman, mesafe, hız, açı, homografi (Monte Carlo), düzlem dışı hata.
   3) Winter artık analizi ile Butterworth kesim frekansı seçimi.
   4) Sentetik kamera (iğne deliği modeli) — bilinen gerçeğe karşı doğruluk testleri.
   Saf fonksiyonlar DOM kullanmaz (Node testlerinde de çalışır); arayüz en sonda. */

/* ---------- Olasılık dağılımları ---------- */
function lgammaV(x) {
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgammaV(1 - x);
  x -= 1; let a = c[0]; const t = x + g + 0.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
// düzenlenmiş eksik beta I_x(a,b) — sürekli kesir (Lentz)
function betaInc(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const lbt = lgammaV(a + b) - lgammaV(a) - lgammaV(b) + a * Math.log(x) + b * Math.log(1 - x);
  const cf = (x, a, b) => {
    const T = 1e-30; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < T) d = T; d = 1 / d; let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < T) d = T; c = 1 + aa / c; if (Math.abs(c) < T) c = T; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2));
      d = 1 + aa * d; if (Math.abs(d) < T) d = T; c = 1 + aa / c; if (Math.abs(c) < T) c = T; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-14) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? Math.exp(lbt) * cf(x, a, b) / a : 1 - Math.exp(lbt) * cf(1 - x, b, a) / b;
}
const fCdf = (f, d1, d2) => (f <= 0 ? 0 : betaInc(d1 * f / (d1 * f + d2), d1 / 2, d2 / 2));
function fInv(p, d1, d2) {
  if (!(p > 0 && p < 1) || !(d1 > 0 && d2 > 0)) return NaN;
  let lo = 0, hi = 1; while (fCdf(hi, d1, d2) < p) { hi *= 2; if (hi > 1e12) return Infinity; }
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (fCdf(m, d1, d2) < p) lo = m; else hi = m; if (hi - lo < 1e-12 * hi) break; }
  return (lo + hi) / 2;
}
// Student t: iki yönlü kritik değer ve iki yönlü p
const tInv = (p, df) => (p >= 0.5 ? 1 : -1) * Math.sqrt(fInv(Math.abs(2 * p - 1), 1, df));
const tP2 = (t, df) => betaInc(df / (df + t * t), df / 2, 0.5);
function normInv(p) { // Acklam
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771543, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - 0.02425) return -normInv(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/* ---------- Temel istatistik ---------- */
const vMean = a => a.reduce((s, v) => s + v, 0) / a.length;
const vSd = a => { const m = vMean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
function linFit(x, y) {
  const n = x.length, mx = vMean(x), my = vMean(y);
  let sxx = 0, sxy = 0, syy = 0; for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); syy += (y[i] - my) ** 2; }
  const slope = sxy / sxx, icpt = my - slope * mx, r = sxy / Math.sqrt(sxx * syy);
  const sres = n > 2 ? Math.sqrt(Math.max(0, syy - slope * sxy) / (n - 2)) : NaN, se = sres / Math.sqrt(sxx);
  const t = slope / se, p = n > 2 && isFinite(t) ? tP2(t, n - 2) : NaN;
  return { slope, icpt, r, r2: r * r, se, p, n };
}
// eşleşmiş satırları al (her iki değer de sayı)
function pairRows(cols) {
  const n = Math.min(...cols.map(c => c.length)), rows = [];
  for (let i = 0; i < n; i++) { const r = cols.map(c => c[i]); if (r.every(v => typeof v === 'number' && isFinite(v))) rows.push(r); }
  return rows;
}

/* ---------- ICC (n denek × k ölçüm) ---------- */
function iccAll(rows, alpha = 0.05) {
  const n = rows.length, k = rows[0] ? rows[0].length : 0;
  if (n < 3 || k < 2) return null;
  const gm = vMean(rows.flat()), rm = rows.map(vMean), cm = Array.from({ length: k }, (_, j) => vMean(rows.map(r => r[j])));
  let sst = 0; for (const r of rows) for (const v of r) sst += (v - gm) ** 2;
  const ssr = k * rm.reduce((s, v) => s + (v - gm) ** 2, 0), ssc = n * cm.reduce((s, v) => s + (v - gm) ** 2, 0), sse = sst - ssr - ssc;
  const dfr = n - 1, dfc = k - 1, dfe = dfr * dfc, dfw = n * (k - 1);
  const MSR = ssr / dfr, MSC = ssc / dfc, MSE = sse / dfe, MSW = (ssc + sse) / dfw;
  const q = 1 - alpha / 2, out = { n, k, MSR, MSC, MSE, MSW, grandMean: gm };
  const ciF = (F0, df1, df2, kk) => { const FL = F0 / fInv(q, df1, df2), FU = F0 * fInv(q, df2, df1); return [(FL - 1) / (FL + kk - 1), (FU - 1) / (FU + kk - 1)]; };
  // ICC(1,1) tek yönlü rastgele
  out.icc1 = { v: (MSR - MSW) / (MSR + (k - 1) * MSW), ci: ciF(MSR / MSW, dfr, dfw, k) };
  out.icc1k = { v: (MSR - MSW) / MSR, ci: (() => { const FL = MSR / MSW / fInv(q, dfr, dfw), FU = MSR / MSW * fInv(q, dfw, dfr); return [1 - 1 / FL, 1 - 1 / FU]; })() };
  // ICC(3,1) iki yönlü karma, tutarlılık
  out.icc3 = { v: (MSR - MSE) / (MSR + (k - 1) * MSE), ci: ciF(MSR / MSE, dfr, dfe, k) };
  out.icc3k = { v: (MSR - MSE) / MSR, ci: (() => { const FL = MSR / MSE / fInv(q, dfr, dfe), FU = MSR / MSE * fInv(q, dfe, dfr); return [1 - 1 / FL, 1 - 1 / FU]; })() };
  // ICC(2,1) iki yönlü rastgele, mutlak uyum (McGraw & Wong 1996 güven aralığı)
  const r2 = (MSR - MSE) / (MSR + (k - 1) * MSE + k * (MSC - MSE) / n);
  const a = k * r2 / (n * (1 - r2)), b = 1 + k * r2 * (n - 1) / (n * (1 - r2));
  const v = (a * MSC + b * MSE) ** 2 / ((a * MSC) ** 2 / dfc + (b * MSE) ** 2 / dfe);
  const Fs = fInv(q, dfr, v), Fs2 = fInv(q, v, dfr);
  const lo2 = n * (MSR - Fs * MSE) / (Fs * (k * MSC + (k * n - k - n) * MSE) + n * MSR);
  const hi2 = n * (Fs2 * MSR - MSE) / (k * MSC + (k * n - k - n) * MSE + n * Fs2 * MSR);
  out.icc2 = { v: r2, ci: [lo2, hi2] };
  out.icc2k = { v: (MSR - MSE) / (MSR + (MSC - MSE) / n), ci: [lo2 * k / (1 + lo2 * (k - 1)), hi2 * k / (1 + hi2 * (k - 1))] };
  // sistematik fark (ölçümler arası) için F testi
  out.pTrials = k > 1 && MSE > 0 ? 1 - fCdf(MSC / MSE, dfc, dfe) : NaN;
  return out;
}
// Koo & Li (2016) yorum ölçeği
const iccLabel = v => !isFinite(v) ? '—' : v < 0.5 ? 'zayıf' : v < 0.75 ? 'orta' : v < 0.9 ? 'iyi' : 'mükemmel';

/* ---------- Bland-Altman, tipik hata, uyum ---------- */
function blandAltman(a, b, alpha = 0.05) {
  const rows = pairRows([a, b]), n = rows.length;
  if (n < 3) return null;
  const d = rows.map(r => r[1] - r[0]), m = rows.map(r => (r[0] + r[1]) / 2);
  const bias = vMean(d), sd = vSd(d), z = normInv(1 - alpha / 2), t = tInv(1 - alpha / 2, n - 1);
  const seB = sd / Math.sqrt(n), seL = sd * Math.sqrt(1 / n + z * z / (2 * (n - 1)));
  const lo = bias - z * sd, hi = bias + z * sd, prop = linFit(m, d);
  return {
    n, bias, sd, lo, hi, biasCI: [bias - t * seB, bias + t * seB], loCI: [lo - t * seL, lo + t * seL], hiCI: [hi - t * seL, hi + t * seL],
    pBias: tP2(bias / seB, n - 1), prop, d, m,
  };
}
function agreement(a, b) {
  const rows = pairRows([a, b]), n = rows.length;
  if (n < 3) return null;
  const x = rows.map(r => r[0]), y = rows.map(r => r[1]), e = rows.map(r => r[1] - r[0]);
  const mx = vMean(x), my = vMean(y);
  let sx = 0, sy = 0, sxy = 0; for (let i = 0; i < n; i++) { sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
  sx /= n; sy /= n; sxy /= n;
  const fit = linFit(x, y), mae = vMean(e.map(Math.abs)), rmse = Math.sqrt(vMean(e.map(v => v * v)));
  const te = vSd(e) / Math.SQRT2, gm = (mx + my) / 2;
  return {
    n, mae, rmse, maxAbs: Math.max(...e.map(Math.abs)), mape: vMean(rows.map(r => Math.abs((r[1] - r[0]) / r[0]))) * 100,
    r: fit.r, r2: fit.r2, slope: fit.slope, icpt: fit.icpt, pR: fit.p,
    ccc: 2 * sxy / (sx + sy + (mx - my) ** 2), te, tePct: te / gm * 100,
  };
}
// Güvenilirlik özeti: ICC + SEM (√MSE, Weir 2005) + MDC95 + SWC (0,2 × denekler arası SD)
function reliability(cols, alpha = 0.05) {
  const rows = pairRows(cols); if (rows.length < 3) return null;
  const I = iccAll(rows, alpha); if (!I) return null;
  const sem = Math.sqrt(I.MSE), sdB = vSd(rows.map(vMean)), sdAll = vSd(rows.flat());
  return { ...I, sem, semPct: sem / I.grandMean * 100, semIcc: sdAll * Math.sqrt(Math.max(0, 1 - I.icc3.v)), mdc95: normInv(1 - alpha / 2) * Math.SQRT2 * sem, mdcPct: normInv(1 - alpha / 2) * Math.SQRT2 * sem / I.grandMean * 100, swc: 0.2 * sdB, rows };
}

/* ---------- Ölçüm belirsizliği (1 SD; %95 için ×1,96) ---------- */
// bir olayın işaretleme belirsizliği σ (kare) → olay ve iki olay arası süre
const uncTime = (fps, sigFrames = 1) => ({ event: sigFrames / fps, interval: Math.SQRT2 * sigFrames / fps, quant: 1 / (fps * Math.sqrt(12)) });
// çizgi kalibrasyonu: iki uç ±σ px → ölçek göreli belirsizliği
const uncScaleRel = (Lpx, sigPx) => Math.SQRT2 * sigPx / Lpx;
// mesafe = dpx / Lpx × L ; iki uç noktası ve kalibrasyon uçları ±σ px
function uncDistance(dpx, Lpx, Lreal, sigPx) { const D = dpx / Lpx * Lreal, rel = Math.hypot(Math.SQRT2 * sigPx / dpx, Math.SQRT2 * sigPx / Lpx); return { D, sd: D * rel, rel }; }
// hız = d / t
function uncSpeed(d, t, sd, st) { const v = d / t; return { v, sd: v * Math.hypot(sd / d, st / t) }; }
// kulaç frekansı = 60·n / T (n döngü, T süre) ; T'nin belirsizliği st
function uncRate(n, T, st) { const r = 60 * n / T; return { rate: r, sd: r * st / T }; }
// üç noktalı açı (tepe B, kol uzunlukları L1, L2 px, açı θ derece), her nokta izotropik ±σ px → σθ (derece)
function uncAngle(L1, L2, thetaDeg, sigPx) {
  const c = Math.cos(thetaDeg * Math.PI / 180);
  return Math.sqrt(sigPx * sigPx * (2 / (L1 * L1) + 2 / (L2 * L2) - 2 * c / (L1 * L2))) * 180 / Math.PI;
}
// iki noktalı eğim (yataya göre) açısı
const uncIncl = (L, sigPx) => Math.SQRT2 * sigPx / L * 180 / Math.PI;
// cisim kalibrasyon düzleminden δ kadar kameraya yakın/uzak: ölçek hatası ≈ δ / (D − δ)
const uncOutOfPlane = (D, delta) => delta / (D - delta);
// homografi kalibrasyonu: 4 köşe ±σ px ve ölçülen nokta ±σ px → dünya konum hatası (Monte Carlo, tekrarlanabilir)
function seededRng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function gaussRng(seed = 1) { const u = seededRng(seed); return () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u()); }
function uncHomographyMC(quadPx, W, H, testPx, sigPx, n = 400, seed = 7) {
  const dst = [[0, H], [W, H], [W, 0], [0, 0]], H0 = homography(quadPx, dst), g = gaussRng(seed);
  if (!H0) return null;
  const truth = testPx.map(p => applyH(H0, p)), err = testPx.map(() => []);
  for (let it = 0; it < n; it++) {
    const q = quadPx.map(p => [p[0] + g() * sigPx, p[1] + g() * sigPx]), Hm = homography(q, dst); if (!Hm) continue;
    testPx.forEach((p, i) => { const w = applyH(Hm, [p[0] + g() * sigPx, p[1] + g() * sigPx]); err[i].push(Math.hypot(w[0] - truth[i][0], w[1] - truth[i][1])); });
  }
  const rms = err.map(e => Math.sqrt(vMean(e.map(v => v * v))));
  return { truth, rms, rmsAll: Math.sqrt(vMean(rms.map(v => v * v))) };
}

// n ≥ 4 nokta çiftinden en küçük kareler homografisi (DLT, h33 = 1; Hartley normalizasyonu)
function homographyLS(src, dst) {
  if (src.length < 4) return null;
  const norm = P => { const mx = vMean(P.map(p => p[0])), my = vMean(P.map(p => p[1])), s = Math.SQRT2 / vMean(P.map(p => Math.hypot(p[0] - mx, p[1] - my))); return { f: p => [(p[0] - mx) * s, (p[1] - my) * s], N: [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1] }; };
  const A = norm(src), B = norm(dst), M = Array.from({ length: 8 }, () => Array(8).fill(0)), b = Array(8).fill(0);
  src.forEach((p0, i) => {
    const [x, y] = A.f(p0), [X, Y] = B.f(dst[i]);
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -X * x, -X * y], X], [[0, 0, 0, x, y, 1, -Y * x, -Y * y], Y]])
      for (let r = 0; r < 8; r++) { b[r] += row[r] * rhs; for (let c = 0; c < 8; c++) M[r][c] += row[r] * row[c]; }
  });
  const h = solveLinear(M, b); if (!h) return null;
  const Hn = [...h, 1], mul = (P, Q) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => P[r * 3] * Q[c] + P[r * 3 + 1] * Q[3 + c] + P[r * 3 + 2] * Q[6 + c]));
  const s = B.N[0], Binv = [1 / s, 0, -B.N[2] / s, 0, 1 / s, -B.N[5] / s, 0, 0, 1], H = mul(Binv, mul(Hn, A.N));
  return H.map(v => v / H[8]);
}

/* ---------- Winter artık analizi (kesim frekansı seçimi) ---------- */
function residualAnalysis(x, fs, opts = {}) {
  // üst sınır 0,3·fs: KineLab filtresi fc/0,802 düzeltmesi uygular; Nyquist'e yaklaşınca artık eğrisi doğrusal olmaktan çıkar
  const fmax = Math.min(opts.fmax || fs * 0.3, fs * 0.3), step = opts.step || Math.max(0.25, Math.round(fmax / 40 * 4) / 4);
  const curve = [];
  for (let fc = step; fc <= fmax + 1e-9; fc += step) { const y = butterworth(x, fs, fc); curve.push([fc, Math.sqrt(vMean(x.map((v, i) => (v - y[i]) ** 2)))]); }
  if (curve.length < 6) return null;
  // gürültü bölgesi: üst yarı (Winter 2009: yüksek frekanslarda artık ~doğrusal)
  const tail = curve.slice(Math.floor(curve.length * (opts.tailFrom || 0.5)));
  const fit = linFit(tail.map(c => c[0]), tail.map(c => c[1])), thr = fit.icpt > 0 ? fit.icpt : tail[0][1];
  let fc = curve[curve.length - 1][0];
  for (let i = 0; i < curve.length; i++) if (curve[i][1] <= thr) { const p = curve[i - 1]; fc = p ? p[0] + (curve[i][0] - p[0]) * (p[1] - thr) / (p[1] - curve[i][1]) : curve[i][0]; break; }
  return { fc, thr, curve, noiseRms: thr };
}

/* ---------- Sentetik kamera (iğne deliği) ---------- */
// Dünya düzlemi Z=0 (X yatay, Y dikey). Kamera düzlem merkezine bakar; yaw = düzlem normaline göre yatay açı (0 = dik bakış).
function simCamera({ yawDeg = 0, pitchDeg = 0, dist = 10, f = 1400, w = 1920, h = 1080, center = [0, 0] } = {}) {
  const y = yawDeg * Math.PI / 180, p = pitchDeg * Math.PI / 180;
  const C = [center[0] + dist * Math.sin(y) * Math.cos(p), center[1] + dist * Math.sin(p), -dist * Math.cos(y) * Math.cos(p)];
  const T = [center[0], center[1], 0], fw = [T[0] - C[0], T[1] - C[1], T[2] - C[2]], nz = Math.hypot(...fw), z = fw.map(v => v / nz);
  const up = [0, 1, 0], xr = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]], nx = Math.hypot(...xr), x = xr.map(v => v / nx);
  const yv = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const project = P => { const d = [P[0] - C[0], P[1] - C[1], (P[2] || 0) - C[2]], zc = dot(d, z); return [w / 2 + f * dot(d, x) / zc, h / 2 - f * dot(d, yv) / zc]; };
  return { project, C, f, w, h };
}

/* ---------- Arayüz ---------- */
// Yapıştırılan tablo: sütunlar sekme / ; / boşlukla ayrılır, ondalık virgül kabul edilir, ilk satır başlık olabilir
function parseColumns(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return { names: [], cols: [] };
  const split = l => (/[\t;]/.test(l) ? l.split(/[\t;]/) : l.split(/\s+/)).map(c => c.trim());
  const num = c => { const v = c === '' ? NaN : Number(c.replace(',', '.')); return isFinite(v) ? v : NaN; };
  let rows = lines.map(split), names = null;
  if (rows[0].some(c => c !== '' && !isFinite(num(c)))) { names = rows[0]; rows = rows.slice(1); }
  const k = Math.max(0, ...rows.map(r => r.length));
  const cols = Array.from({ length: k }, (_, j) => rows.map(r => num(r[j] ?? '')));
  return { names: names || cols.map((_, j) => `Ölçüm ${j + 1}`), cols };
}
function drawBlandAltman(canvas, ba, unit = '') {
  const dpr = window.devicePixelRatio || 1, r = canvas.getBoundingClientRect(); canvas.width = r.width * dpr; canvas.height = r.height * dpr;
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement), W = r.width, H = r.height, fg = css.getPropertyValue('--fg').trim() || '#eee', mut = css.getPropertyValue('--muted').trim() || '#888';
  ctx.fillStyle = css.getPropertyValue('--panel').trim() || '#1c1c1e'; ctx.fillRect(0, 0, W, H);
  const L = 62, R = 120, T = 16, B = 36, xs = ba.m, ys = ba.d;
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys, ba.loCI[0]), y1 = Math.max(...ys, ba.hiCI[1]);
  if (x0 === x1) { x0 -= 1; x1 += 1; } if (y0 === y1) { y0 -= 1; y1 += 1; }
  const px = (x1 - x0) * 0.05, py = (y1 - y0) * 0.08; x0 -= px; x1 += px; y0 -= py; y1 += py;
  const mx = v => L + (v - x0) / (x1 - x0) * (W - L - R), my = v => H - B - (v - y0) / (y1 - y0) * (H - T - B);
  ctx.font = '11px -apple-system, system-ui'; ctx.strokeStyle = 'rgba(128,128,128,.18)'; ctx.fillStyle = mut; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of niceTicks(y0, y1, 6)) { ctx.beginPath(); ctx.moveTo(L, my(v)); ctx.lineTo(W - R, my(v)); ctx.stroke(); ctx.fillText(fmtNum(v, Math.abs(v) < 10 ? 2 : 1), L - 6, my(v)); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const v of niceTicks(x0, x1, 8)) { ctx.beginPath(); ctx.moveTo(mx(v), T); ctx.lineTo(mx(v), H - B); ctx.stroke(); ctx.fillText(fmtNum(v, Math.abs(v) < 10 ? 2 : 1), mx(v), H - B + 5); }
  ctx.fillStyle = fg; ctx.fillText(`İki ölçümün ortalaması ${unit}`, L + (W - L - R) / 2, H - 15);
  ctx.save(); ctx.translate(13, T + (H - T - B) / 2); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'middle'; ctx.fillText(`Fark (2 − 1) ${unit}`, 0, 0); ctx.restore();
  const band = (a, b, c) => { ctx.fillStyle = c; ctx.fillRect(L, my(b), W - L - R, my(a) - my(b)); };
  band(ba.loCI[0], ba.loCI[1], 'rgba(255,69,58,.10)'); band(ba.hiCI[0], ba.hiCI[1], 'rgba(255,69,58,.10)'); band(ba.biasCI[0], ba.biasCI[1], 'rgba(10,132,255,.12)');
  const hl = (v, c, lbl, dash) => { ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.setLineDash(dash ? [5, 4] : []); ctx.beginPath(); ctx.moveTo(L, my(v)); ctx.lineTo(W - R, my(v)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = c; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(`${lbl} ${fmtNum(v, 3)}`, W - R + 6, my(v)); };
  if (y0 < 0 && y1 > 0) { ctx.strokeStyle = 'rgba(128,128,128,.5)'; ctx.beginPath(); ctx.moveTo(L, my(0)); ctx.lineTo(W - R, my(0)); ctx.stroke(); }
  hl(ba.bias, '#0a84ff', 'Yanlılık'); hl(ba.hi, '#ff453a', '+1,96 SD', true); hl(ba.lo, '#ff453a', '−1,96 SD', true);
  ctx.fillStyle = '#ffd60a'; for (let i = 0; i < xs.length; i++) { ctx.beginPath(); ctx.arc(mx(xs[i]), my(ys[i]), 3.2, 0, 7); ctx.fill(); }
  ctx.strokeStyle = 'rgba(128,128,128,.5)'; ctx.strokeRect(L, T, W - L - R, H - T - B);
}
// Rapor satırları (ekran tablosu ve CSV için ortak)
function reliabilityRows(names, cols, alpha = 0.05) {
  const R = reliability(cols, alpha); if (!R) return null;
  const ci = c => `${fmtNum(c[0], 3)} – ${fmtNum(c[1], 3)}`, rows = [];
  rows.push(['Denek (satır) sayısı', R.n, '', ''], ['Ölçüm (sütun) sayısı', R.k, '', ''], ['Genel ortalama', R.grandMean, '', '']);
  rows.push(['ICC(1,1) tek yönlü rastgele', R.icc1.v, ci(R.icc1.ci), iccLabel(R.icc1.v)], ['ICC(2,1) iki yönlü rastgele, mutlak uyum', R.icc2.v, ci(R.icc2.ci), iccLabel(R.icc2.v)], ['ICC(3,1) iki yönlü karma, tutarlılık', R.icc3.v, ci(R.icc3.ci), iccLabel(R.icc3.v)], ['ICC(2,k) ortalama ölçüm', R.icc2k.v, ci(R.icc2k.ci), iccLabel(R.icc2k.v)]);
  rows.push(['SEM (√MSE)', R.sem, `%${fmtNum(R.semPct, 2)}`, 'ölçüm hatası'], ['MDC95', R.mdc95, `%${fmtNum(R.mdcPct, 2)}`, 'gerçek değişim için en küçük fark'], ['SWC (0,2 × denekler arası SD)', R.swc, '', R.swc > R.sem ? 'SWC > SEM: değişim saptanabilir' : 'SWC ≤ SEM: küçük değişimler gürültüde kalır'], ['Ölçümler arası sistematik fark (F testi p)', R.pTrials, '', R.pTrials < 0.05 ? 'anlamlı' : 'anlamlı değil']);
  if (R.k === 2) {
    const a = R.rows.map(r => r[0]), b = R.rows.map(r => r[1]), B = blandAltman(a, b), G = agreement(a, b);
    rows.push([`Yanlılık (${names[1]} − ${names[0]})`, B.bias, ci(B.biasCI), `p = ${fmtNum(B.pBias, 3)}`], ['Alt uyum sınırı (−1,96 SD)', B.lo, ci(B.loCI), ''], ['Üst uyum sınırı (+1,96 SD)', B.hi, ci(B.hiCI), ''], ['Orantılı yanlılık (fark ~ ortalama eğimi)', B.prop.slope, `p = ${fmtNum(B.prop.p, 3)}`, B.prop.p < 0.05 ? 'var' : 'yok']);
    rows.push(['Pearson r', G.r, `r² = ${fmtNum(G.r2, 3)}`, ''], ['Lin uyum katsayısı (CCC)', G.ccc, '', ''], ['Tipik hata (SD fark / √2)', G.te, `%${fmtNum(G.tePct, 2)} (CV)`, ''], ['RMSE', G.rmse, '', ''], ['Ortalama mutlak hata', G.mae, `%${fmtNum(G.mape, 2)}`, ''], ['En büyük mutlak fark', G.maxAbs, '', '']);
    return { R, B, rows };
  }
  return { R, B: null, rows };
}
async function openReliability(app) {
  const body = el('div', 'kin');
  body.innerHTML = `<div class="kin-side">
      <p class="small">Her satır bir denek/deneme, her sütun bir ölçüm (tekrar, gözlemci ya da yöntem). Excel'den kopyalayıp yapıştırabilirsin; ilk satır başlık olabilir.</p>
      <textarea class="rel-in wide" rows="12" spellcheck="false" placeholder="KineLab&#9;Referans&#10;12,4&#9;12,1&#10;13,0&#9;13,2&#10;…"></textarea>
      <label>Güven düzeyi <select class="rel-a"><option value="0.05">%95</option><option value="0.10">%90</option></select></label>
      <label>Birim <input type="text" class="rel-u" placeholder="ör. m/s, °" style="width:100%"></label>
      <div class="kin-btns"><button class="btn primary rel-go">Hesapla</button><button class="btn rel-csv">CSV olarak kaydet</button></div>
      <p class="muted small">ICC: Shrout & Fleiss (1979), güven aralığı McGraw & Wong (1996); yorum Koo & Li (2016). SEM = √MSE (Weir 2005). Uyum: Bland & Altman (1986, 1999). Ayrıntı: METHODS.md</p></div>
    <div class="kin-main"><canvas class="kin-chart rel-chart"></canvas><div class="kin-table"><table><thead><tr><th style="text-align:left">Ölçüt</th><th>Değer</th><th>Aralık / ek</th><th style="text-align:left">Yorum</th></tr></thead><tbody class="rel-out"><tr><td colspan="4" class="muted" style="text-align:left">Veri yapıştırıp “Hesapla”ya bas.</td></tr></tbody></table></div></div>`;
  let last = null;
  const run = () => {
    const P = parseColumns($('.rel-in', body).value), alpha = +$('.rel-a', body).value, unit = $('.rel-u', body).value.trim();
    const out = $('.rel-out', body), chart = $('.rel-chart', body);
    if (P.cols.length < 2) { out.innerHTML = '<tr><td colspan="4" style="text-align:left">En az iki sütun gerekli.</td></tr>'; return; }
    last = reliabilityRows(P.names, P.cols, alpha); last && (last.names = P.names, last.unit = unit);
    if (!last) { out.innerHTML = '<tr><td colspan="4" style="text-align:left">En az üç eksiksiz satır gerekli.</td></tr>'; return; }
    out.innerHTML = last.rows.map(([a, v, c, d]) => `<tr><td style="text-align:left">${escapeHtml(a)}</td><td>${typeof v === 'number' ? fmtNum(v, Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 3 : 2) : v}</td><td>${escapeHtml(String(c))}</td><td style="text-align:left">${escapeHtml(String(d))}</td></tr>`).join('');
    chart.style.display = last.B ? '' : 'none'; if (last.B) drawBlandAltman(chart, last.B, unit ? `(${unit})` : '');
  };
  $('.rel-go', body).onclick = run;
  $('.rel-csv', body).onclick = () => { if (!last) run(); if (!last) return; download(csvBlob([['Ölçüt', 'Değer', 'Aralık / ek', 'Yorum'], ...last.rows, [], ['Satır', ...last.names], ...last.R.rows.map((r, i) => [i + 1, ...r])]), `guvenilirlik-${stamp()}.csv`); };
  const ro = new ResizeObserver(() => { if (last && last.B) drawBlandAltman($('.rel-chart', body), last.B, last.unit ? `(${last.unit})` : ''); }); ro.observe($('.rel-chart', body));
  await app.modal('Güvenilirlik ve uyum analizi', body, [{ label: 'Kapat', value: null, primary: true }], { wide: true });
  ro.disconnect();
}
async function openUncertainty(app, pl) {
  const fps = pl && pl.loaded ? pl.captureFps || pl.fps : 30, k = pl && pl.calib && pl.calib.mode === 'line' ? pl.pxPerUnit(pl.frame) : NaN, unit = pl && pl.calib && pl.calib.mode !== 'none' ? pl.calib.unit : 'm';
  const body = el('div', 'kin');
  const inp = (cls, lbl, v, step = 'any') => `<label>${lbl}<input type="number" class="${cls}" value="${v}" step="${step}"></label>`;
  body.innerHTML = `<div class="kin-side">
      <p class="small">Değerleri gir; sonuçlar ±1 SD ve %95 (±1,96 SD) olarak verilir. Videodaki fps ve kalibrasyon varsa otomatik dolar.</p>
      ${inp('u-fps', 'Kayıt hızı (fps)', fmtNum(fps, 2).replace(',', '.'))}
      ${inp('u-fr', 'Olay işaretleme hatası (kare, 1 SD)', 1)}
      ${inp('u-px', 'Nokta işaretleme hatası (px, 1 SD)', 1)}
      ${inp('u-k', `Ölçek (px / ${escapeHtml(unit)})`, isFinite(k) ? +k.toFixed(3) : 100)}
      ${inp('u-cal', `Kalibrasyon çizgisi uzunluğu (${escapeHtml(unit)})`, 1)}
      ${inp('u-d', `Ölçülen mesafe (${escapeHtml(unit)})`, 5)}
      ${inp('u-t', 'Ölçülen süre (s)', 2.5)}
      ${inp('u-n', 'Döngü sayısı (frekans için)', 5)}
      ${inp('u-L', 'Açı kollarının uzunluğu (px)', 120)}
      ${inp('u-th', 'Açı (°)', 90)}
      ${inp('u-D', 'Kamera – hareket düzlemi uzaklığı (m)', 6)}
      ${inp('u-dz', 'Cismin düzlemden sapması (m)', 0.2)}</div>
    <div class="kin-main"><div class="kin-table"><table><thead><tr><th style="text-align:left">Büyüklük</th><th>Değer</th><th>± 1 SD</th><th>± %95</th><th>Göreli</th></tr></thead><tbody class="u-out"></tbody></table></div>
    <p class="muted small">Varsayımlar: hatalar bağımsız ve normal dağılımlı; iki olay arası süre √2 kat; çizgi kalibrasyonunda iki uç ±σ; açı formülü üç noktanın izotropik hatasından türetildi (Monte Carlo ile doğrulandı). Düzlem dışı hata ≈ δ/(D−δ). Ayrıntı: METHODS.md</p></div>`;
  const calc = () => {
    const g = c => +$(`.${c}`, body).value;
    const f = g('u-fps'), fr = g('u-fr'), sp = g('u-px'), kk = g('u-k'), cal = g('u-cal'), d = g('u-d'), t = g('u-t'), n = g('u-n'), Lp = g('u-L'), th = g('u-th'), D = g('u-D'), dz = g('u-dz');
    const tm = uncTime(f, fr), ds = uncDistance(d * kk, cal * kk, cal, sp), sv = uncSpeed(d, t, ds.sd, tm.interval), rt = uncRate(n, t, tm.interval);
    const rows = [
      ['Bir olayın zamanı (s)', NaN, tm.event], ['İki olay arası süre (s)', t, tm.interval], [`Mesafe (${unit})`, d, ds.sd], [`Ortalama hız (${unit}/s)`, sv.v, sv.sd],
      ['Frekans (döngü/dk)', rt.rate, rt.sd], ['Açı (°)', th, uncAngle(Lp, Lp, th, sp)], ['Eğim / segment açısı (°)', NaN, uncIncl(Lp, sp)],
      ['Ölçek göreli hatası', NaN, uncScaleRel(cal * kk, sp)], ['Düzlem dışı ölçek hatası', NaN, uncOutOfPlane(D, dz)],
    ];
    $('.u-out', body).innerHTML = rows.map(([a, v, s]) => { const rel = isFinite(v) && v ? Math.abs(s / v) * 100 : (a.includes('hatası') ? s * 100 : NaN);
      return `<tr><td style="text-align:left">${a}</td><td>${isFinite(v) ? fmtNum(v, 3) : '—'}</td><td>${a.includes('hatası') ? '—' : fmtNum(s, 3)}</td><td>${a.includes('hatası') ? '—' : fmtNum(1.96 * s, 3)}</td><td>${isFinite(rel) ? '%' + fmtNum(rel, 2) : '—'}</td></tr>`; }).join('');
  };
  body.addEventListener('input', calc); calc();
  await app.modal('Ölçüm belirsizliği', body, [{ label: 'Kapat', value: null, primary: true }], { wide: true });
}

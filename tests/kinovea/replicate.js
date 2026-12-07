// Kinovea doğrulama çalışmalarının KineLab'de tekrarı.
//   node tests/kinovea/replicate.js            → özet tablo
//   node tests/kinovea/replicate.js --md FILE  → VALIDATION.md'nin otomatik bölümünü yaz
// Tüm benzetimler sabit tohumla (tekrarlanabilir) çalışır. Ölçümler KineLab'in uygulama koduyla
// (Player.world kalibrasyonu, angleBetween/refAngle, butterworth/derivative, ICC/Bland-Altman) yapılır.
const fs = require('fs'), path = require('path');
const { load } = require('../helpers');
const { V, T, U, Player } = load();

const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
const rms = a => Math.sqrt(mean(a.map(v => v * v)));
const r2 = (v, d = 2) => (isFinite(v) ? Number(v).toFixed(d) : '—');
const G = 9.81, DEGR = 180 / Math.PI;

/* KineLab kalibrasyonunu uygulamanın kendi koduyla kur (Player.prototype.world) */
function klPlane(quadPx, W, H) {
  const p = Object.create(Player.prototype);
  p.calib = Object.assign(Player.prototype.defaultCalib(), { mode: 'plane', planeW: W, planeH: H, quad: quadPx }); p.drawings = []; p.frame = 0;
  return p;
}
function klLine(aPx, bPx, lengthReal, originPx, vh = 1080) {
  const p = Object.create(Player.prototype);
  p.calib = Object.assign(Player.prototype.defaultCalib(), { mode: 'line', k: Math.hypot(bPx[0] - aPx[0], bPx[1] - aPx[1]) / lengthReal, length: lengthReal, origin: originPx }); p.drawings = []; p.frame = 0; p.vh = vh;
  return p;
}
// bağımsız açı (kosinüs teoremi / nokta çarpımı) — KineLab'in atan2 tabanlı angleBetween'ine karşı referans
const angRef = (O, A, B) => { const a = [A[0] - O[0], A[1] - O[1]], b = [B[0] - O[0], B[1] - O[1]]; return Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b)))) * DEGR; };

/* ================= R1/R2: Puig-Diví vd. 2019 (PLoS ONE 14(6):e0216448) ================= */
// Levha: 800×555 mm, 29 işaret (1–4 köşe = kalibrasyon). Gerçek koordinatlar (AutoCAD), Zenodo veri setinden.
const P29 = [[0, 555], [800, 555], [800, 0], [0, 0], [15.3, 414.8], [77.9, 303.4], [129, 56.2], [106.3, 18.7], [192.5, 48.2], [335.3, 498.2], [266.5, 261.3], [189.1, 184.4], [148.7, 173.7], [201.6, 103.8], [425.3, 458], [455.9, 276.1], [348.2, 181.6], [303.1, 219.4], [321.5, 135.5], [488.4, 531.1], [519.7, 395.3], [442.7, 83.9], [413.3, 67.8], [535.5, 16.8], [566.9, 514.4], [678.2, 289.7], [723.9, 100.7], [712.7, 52.1], [784.7, 92.1]];
const GROUPS = [[4, 5, 6, 7, 8], [9, 10, 11, 12, 13], [14, 15, 16, 17, 18], [19, 20, 21, 22, 23], [24, 25, 26, 27, 28]]; // 0 tabanlı indeksler
const DIST_PAIRS = GROUPS.flatMap(g => [[g[0], g[1]], [g[1], g[2]], [g[2], g[3]], [g[3], g[4]]]); // 20 mesafe
const ANG_TRIPLES = GROUPS.flatMap(g => [[g[1], g[0], g[2]], [g[2], g[1], g[3]], [g[3], g[2], g[4]]]); // 15 açı (tepe, kol, kol)
const derived = pts => ({ d: DIST_PAIRS.map(([a, b]) => Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1])), a: ANG_TRIPLES.map(([o, a, b]) => T.angleBetween(pts[o], pts[a], pts[b], 'acute')) });
const TRUE_DER = derived(P29);
// Makale Tablo 1, 2. deneme: |hata| ort (SD), mm — [gözlemci][perspektif] = [x ort, x SD, y ort, y SD]
const PUB_T1_TRIAL2 = {
  Obs1: { 45: [6.73, 3.55, 0.95, 0.78], 60: [3.17, 1.55, 1.50, 0.86], 75: [3.73, 1.75, 0.75, 0.67], 90: [1.32, 1.01, 1.02, 1.09] },
  Obs2: { 45: [5.73, 3.16, 1.01, 0.64], 60: [2.02, 1.19, 1.17, 0.71], 75: [2.98, 1.57, 0.51, 0.67], 90: [1.58, 1.13, 0.55, 0.49] },
  Obs3: { 45: [0.98, 1.10, 0.82, 0.61], 60: [2.75, 1.21, 1.33, 0.84], 75: [3.26, 1.73, 0.54, 0.53], 90: [0.98, 1.10, 0.82, 0.61] },
};
const PERSP = [90, 75, 60, 45], OBS = ['Obs1', 'Obs2', 'Obs3'];

function loadPuig(csvPath) {
  if (!fs.existsSync(csvPath)) return null;
  const L = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
  const M = {}; // M[obs][persp][pt] = [x,y]
  for (const [ax, pt, obs, , persp, meas] of L) { const o = (M[obs] ||= {}), q = (o[+persp] ||= {}), p = (q[+pt - 1] ||= [NaN, NaN]); p[ax === 'X' ? 0 : 1] = +meas; }
  return M;
}
// bir ölçüm kümesinin (3 gözlemci × 29 nokta) özet metrikleri
function puigMetrics(obsPts) {
  const ex = [], ey = [], ed = [], ea = [], perObs = [];
  for (const pts of obsPts) {
    const ax = pts.map((p, i) => Math.abs(p[0] - P29[i][0])), ay = pts.map((p, i) => Math.abs(p[1] - P29[i][1]));
    perObs.push([mean(ax), sd(ax), mean(ay), sd(ay)]); ex.push(...ax); ey.push(...ay);
    const D = derived(pts); ed.push(...D.d.map((v, i) => v - TRUE_DER.d[i])); ea.push(...D.a.map((v, i) => v - TRUE_DER.a[i]));
  }
  const relD = V.reliability(obsPts.map(p => derived(p).d)), relA = V.reliability(obsPts.map(p => derived(p).a));
  // gözlemciler arası dağılım (kesinlik): her nokta/eksen için 3 gözlemcinin SD'si, karesel ortalama
  const prec = []; for (let i = 0; i < 29; i++) for (let k = 0; k < 2; k++) prec.push(sd(obsPts.map(p => p[i][k])));
  // ortak (sistematik) hata: gözlemci ortalamasının gerçekten farkı
  const common = []; for (let i = 4; i < 29; i++) for (let k = 0; k < 2; k++) common.push(mean(obsPts.map(p => p[i][k])) - P29[i][k]);
  // ortak hatanın ayrıştırılması: gerçek → gözlemci ortalaması en küçük kareler homografisi
  const avgPts = P29.map((_, i) => [0, 1].map(k => mean(obsPts.map(p => p[i][k])))), Hf = V.homographyLS(P29, avgPts);
  const proj = [], resid = []; P29.forEach((q, i) => { const w = U.applyH(Hf, q); proj.push(Math.hypot(w[0] - q[0], w[1] - q[1])); resid.push(Math.hypot(avgPts[i][0] - w[0], avgPts[i][1] - w[1])); });
  return { projErr: rms(proj), residErr: rms(resid), ex: mean(ex), ey: mean(ey), dMAE: mean(ed.map(Math.abs)), dBias: mean(ed), aMAE: mean(ea.map(Math.abs)), aBias: mean(ea), aMax: Math.max(...ea.map(Math.abs)), iccD: relD.icc2.v, semD: relD.sem, iccA: relA.icc2.v, semA: relA.sem, prec: rms(prec), common: rms(common), perObs };
}
function R1(csvPath) {
  const M = loadPuig(csvPath); if (!M) return null;
  const out = { table1: [], persp: {} };
  for (const ps of PERSP) {
    const all = OBS.map(o => Array.from({ length: 29 }, (_, i) => M[o][ps][i]));
    // veri setinde Obs3'ün 45° verisi 90° verisinin birebir kopyası → 45° için Obs3 dışlanır
    const dup = ps !== 90 && JSON.stringify(M.Obs3[ps]) === JSON.stringify(M.Obs3[90]); if (dup) out.dupObs3 = ps;
    const m = puigMetrics(dup ? all.slice(0, 2) : all); out.persp[ps] = m;
    OBS.forEach((o, j) => out.table1.push({ obs: o, persp: ps, ours: puigMetrics([all[j], all[j]]).perObs[0], pub: PUB_T1_TRIAL2[o][ps] }));
  }
  return out;
}
// Aynı düzeneğin benzetimi: 1280×720, 5 m, yatay görüş 2,52 m (f ≈ 2540 px), levha merkezde
function R2({ sigPx = 0.5, reps = 200, seed = 11 } = {}) {
  const f = 640 / (1.26 / 5), out = {};
  for (const ps of PERSP) {
    const cam = V.simCamera({ yawDeg: 90 - ps, dist: 5, f, w: 1280, h: 720 });
    const px = P29.map(([x, y]) => cam.project([(x - 400) / 1000, (y - 277.5) / 1000, 0]));
    const g = V.gaussRng(seed + ps), acc = { plane: [], line: [] };
    for (let r = 0; r < reps; r++) {
      const obsPlane = [], obsLine = [];
      for (let o = 0; o < 3; o++) {
        const n = px.map(p => [p[0] + g() * sigPx, p[1] + g() * sigPx]);
        const pl = klPlane(n.slice(0, 4), 800, 555); obsPlane.push(n.map(p => pl.world(p)));
        const ln = klLine(n[0], n[1], 800, n[3], 720); obsLine.push(n.map(p => ln.world(p)));
      }
      acc.plane.push(puigMetrics(obsPlane)); acc.line.push(puigMetrics(obsLine));
    }
    const avg = arr => Object.fromEntries(Object.keys(arr[0]).filter(k => k !== 'perObs').map(k => [k, mean(arr.map(a => a[k]))]));
    // gürültüsüz: yalnız yazılımın geometrik hatası
    const ideal = puigMetrics([0, 1, 2].map(() => { const pl = klPlane(px.slice(0, 4), 800, 555); return px.map(p => pl.world(p)); }));
    const idealLine = puigMetrics([0, 1, 2].map(() => { const ln = klLine(px[0], px[1], 800, px[3], 720); return px.map(p => ln.world(p)); }));
    out[ps] = { plane: avg(acc.plane), line: avg(acc.line), ideal, idealLine, mmPerPx: 800 / Math.hypot(px[1][0] - px[0][0], px[1][1] - px[0][1]) };
  }
  return out;
}

/* ================= R3: Balsalobre-Fernández vd. 2014 (JSCR 28(2):528–533) — uçuş süresi ================= */
// 125 sıçrama, IR platform referansı, 240 fps, 2 deneyimsiz gözlemci. KineLab: kare → süre (Player.realTime).
function R3({ fpsList = [240, 120, 60, 30], n = 125, pSlip = 0.2, seed = 3 } = {}) {
  const u = V.seededRng(seed), out = {};
  const truth = Array.from({ length: n }, () => { const h = 0.25 + u() * 0.25; return { tf: Math.sqrt(8 * h / G), t0: 1 + u() }; });
  for (const fps of fpsList) {
    const pl = Object.create(Player.prototype); pl.timeOrigin = 0; pl.captureFps = fps;
    const obs = [0, 1].map(o => { const g = V.seededRng(seed * 10 + o + fps); const slip = () => (g() < pSlip ? (g() < 0.5 ? -1 : 1) : 0);
      return truth.map(t => { const fT = Math.ceil(t.t0 * fps) + slip(), fL = Math.ceil((t.t0 + t.tf) * fps) + slip(); return pl.realTime(fL) - pl.realTime(fT); }); });
    const hOf = tf => G * tf * tf / 8 * 100; // cm
    const ref = truth.map(t => hOf(t.tf)), h1 = obs[0].map(hOf), h2 = obs[1].map(hOf);
    const inter = V.reliability([obs[0], obs[1]]), vs = V.reliability([truth.map(t => t.tf), obs[0]]), ba = V.blandAltman(ref, h1), ag = V.agreement(ref, h1);
    out[fps] = { iccInter: inter.icc2.v, iccRef: vs.icc2.v, biasCm: ba.bias, loaCm: 1.96 * ba.sd, r2: ag.r2, tfErrMs: mean(obs[0].map((v, i) => Math.abs(v - truth[i].tf))) * 1000 };
  }
  return out;
}

/* ================= R4: Pueo vd. 2020 (Physiol Behav 227:113144) — CMJ, ağırlık merkezi izleme ================= */
// 336 sıçrama. KineLab: izlenen kalça noktası → Butterworth (Winter artık analizi ile fc) → türev → kalkış hızı; h = v²/2g.
function cmjTrajectory(vto, dt = 1e-4) {
  const Te = 0.35, Tc = 0.3, A = 0.9, ts = [], ys = []; let y = 0, t = -Te - Tc - 0.3;
  const vAt = t => (t < -Te - Tc ? 0 : t < -Tc ? -A * Math.sin(Math.PI * (t + Te + Tc) / Te) * 0.5 * (1 - Math.cos(2 * Math.PI * (t + Te + Tc) / Te)) : t < 0 ? vto * 0.5 * (1 - Math.cos(Math.PI * (t + Tc) / Tc)) : NaN);
  // kalkışta konum: integral; uçuşta balistik; inişte y kalkış seviyesine dönünce durur
  while (t < 0) { ts.push(t); ys.push(y); y += vAt(Math.min(t + dt / 2, -1e-12)) * dt; t += dt; }
  const y0 = y, tf = 2 * vto / G;
  for (; t < tf + 0.3; t += dt) { ts.push(t); ys.push(t <= tf ? y0 + vto * t - G * t * t / 2 : y0); }
  return { at: tt => { const i = Math.min(ts.length - 1, Math.max(0, Math.round((tt - ts[0]) / dt))); return ys[i]; }, t0: ts[0], t1: t, y0 };
}
function R4({ fpsList = [240, 120, 60, 30], n = 336, sigPx = 0.5, mmPerPx = 2.3, seed = 5 } = {}) {
  const u = V.seededRng(seed), g = V.gaussRng(seed + 1), out = {};
  const subj = Array.from({ length: n }, () => 2.2 + u() * 0.9); // kalkış hızı 2,2–3,1 m/s
  for (const fps of fpsList) {
    const hTrue = [], hV = [], hD = [], vT = [], vM = [], fcs = [];
    for (const vto of subj) {
      const tr = cmjTrajectory(vto), f0 = Math.ceil(tr.t0 * fps), f1 = Math.floor(tr.t1 * fps);
      const t = [], y = []; for (let f = f0; f <= f1; f++) { t.push(f / fps); y.push(tr.at(f / fps) + g() * sigPx * mmPerPx / 1000); }
      const ra = V.residualAnalysis(y, fps, { fmax: 25 }), fc = ra ? ra.fc : 6; fcs.push(fc);
      const yf = U.butterworth(y, fps, fc), vy = U.derivative(yf, t);
      const iTo = Math.round(0 * fps) - f0; // kalkış karesi (gözlemci işaretler; burada gerçek kareye en yakın)
      const v = vy[iTo]; hTrue.push(vto * vto / 2 / G * 100); hV.push(v * v / 2 / G * 100); vT.push(vto); vM.push(v);
      hD.push((Math.max(...yf) - yf[iTo]) * 100);
    }
    const baV = V.blandAltman(hTrue, hV), baD = V.blandAltman(hTrue, hD), relD = V.reliability([hTrue, hD]), relV = V.reliability([hTrue, hV]);
    out[fps] = { fc: mean(fcs), hV: { bias: baV.bias, loa: 1.96 * baV.sd, icc: relV.icc2.v }, hD: { bias: baD.bias, loa: 1.96 * baD.sd, icc: relD.icc2.v, sem: relD.sem }, vBias: mean(vM.map((v, i) => v - vT[i])) };
  }
  return out;
}

/* ================= R5: Fernández-González vd. 2020 (Sensors 20:3154) ve Iijima vd. 2023 (J Chiropr Med 22:89) ================= */
// Yürüyüşte ilk temas: kalça/diz/ayak bileği açısı ve gövde eğimi. 3B gerçek (sagital düzleme izdüşüm) ↔ 2B video (KineLab).
// Hata kaynakları: düzlem dışı segment açıları, kameraya göre konum, işaret yeri bulma (gözlemci), piksel, gün içi yürüyüş değişkenliği.
function R5({ n = 50, landmarkMm = 6, observerBiasMm = 4, sigPx = 0.5, gaitSdDeg = 1.5, seed = 9 } = {}) {
  const g = V.gaussRng(seed), cam = V.simCamera({ yawDeg: 0, dist: 4, f: 1400, w: 1920, h: 1080, center: [0, 0.9] });
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], R = Math.PI / 180;
  // 1 m'lik kalibrasyon çubuğu yürüme düzleminde (z=0)
  const calA = cam.project([-0.5, 0.05, 0]), calB = cam.project([0.5, 0.05, 0]);
  const angles2D = P => ({ hip: 180 - T.angleBetween(P.H, P.S, P.K, 'acute'), knee: 180 - T.angleBetween(P.K, P.H, P.A, 'acute'), ankle: T.angleBetween(P.A, P.K, P.M, 'acute') - 90, trunk: T.refAngle(P.H, P.S, 'v', 'signed') });
  const anglesRef = P => ({ hip: 180 - angRef(P.H, P.S, P.K), knee: 180 - angRef(P.K, P.H, P.A), ankle: angRef(P.A, P.K, P.M) - 90, trunk: Math.atan2(P.S[0] - P.H[0], P.S[1] - P.H[1]) * DEGR });
  const subjects = Array.from({ length: n }, () => ({ hip: 25 + 4 * g(), knee: 3 + 3 * g(), foot: 15 + 4 * g(), tilt: 5 + 2 * g(), add: 3 * g(), sh: 2 * g(), toe: 7 + 4 * g(), Lth: 0.42 + 0.03 * g(), Lsh: 0.42 + 0.03 * g() }));
  const obsBias = [0, 1].map(() => ({ S: [g(), g()], H: [g(), g()], K: [g(), g()], A: [g(), g()], M: [g(), g()] }));
  const trial = (s, sess) => {
    const v = k => s[k] + (sess ? gaitSdDeg * g() : 0), head = 3 * g() * R, x0 = (Math.random, (g() * 0.3));
    const d = [Math.cos(head), 0, Math.sin(head)], up = [0, 1, 0], l = [Math.sin(head), 0, -Math.cos(head)];
    const H = [x0, 0.9, 0], tilt = v('tilt') * R, S = add(H, add([0, 0, 0], add(d.map(c => c * Math.sin(tilt)), up.map(c => c * Math.cos(tilt))), 0.5));
    const seg = (ang, out, L) => add(add(d.map(c => c * Math.sin(ang) * Math.cos(out)), up.map(c => -c * Math.cos(ang) * Math.cos(out))), l.map(c => c * Math.sin(out)), L);
    const aTh = (v('hip') - v('tilt')) * R, aSh = aTh - v('knee') * R;
    const K = add(H, seg(aTh, s.add * R, 1), s.Lth), A = add(K, seg(aSh, s.sh * R, 1), s.Lsh);
    const fp = v('foot') * R, toe = s.toe * R, M = add(A, add(add(d.map(c => c * Math.cos(fp) * Math.cos(toe)), up.map(c => c * Math.sin(fp) * Math.cos(toe))), l.map(c => c * Math.sin(toe))), 0.15);
    const P3 = { S, H, K, A, M };
    const sag = Object.fromEntries(Object.entries(P3).map(([k, p]) => [k, [p[0] * d[0] + p[2] * d[2], p[1]]])); // sagital düzleme izdüşüm (3B referans)
    return { P3, truth: anglesRef(sag) };
  };
  const measure = (P3, o) => { // gözlemci o: işaret yeri bulma (rastgele + kişisel sistematik) → piksel → KineLab çizgi kalibrasyonu
    const ln = klLine([calA[0] + g() * sigPx, calA[1] + g() * sigPx], [calB[0] + g() * sigPx, calB[1] + g() * sigPx], 1, [0, 1080], 1080);
    const W = {}; for (const [k, p] of Object.entries(P3)) {
      const e = [obsBias[o][k][0] * observerBiasMm + g() * landmarkMm, obsBias[o][k][1] * observerBiasMm + g() * landmarkMm].map(v => v / 1000);
      const q = cam.project([p[0] + e[0] * Math.cos(0), p[1] + e[1], p[2]]); W[k] = ln.world([q[0] + g() * sigPx, q[1] + g() * sigPx]);
    }
    return angles2D(W);
  };
  const S1 = subjects.map(s => trial(s, 0)), S2 = subjects.map(s => trial(s, 1));
  const o1s1 = S1.map(t => measure(t.P3, 0)), o2s1 = S1.map(t => measure(t.P3, 1)), o1s2 = S2.map(t => measure(t.P3, 0));
  const out = {};
  for (const j of ['hip', 'knee', 'ankle', 'trunk']) {
    const col = arr => arr.map(a => a[j]), tr = S1.map(t => t.truth[j]);
    const intra = V.reliability([col(o1s1), col(o1s2)]), inter = V.reliability([col(o1s1), col(o2s1)]), ba = V.blandAltman(tr, col(o1s1)), baInter = V.blandAltman(col(o1s1), col(o2s1)), baIntra = V.blandAltman(col(o1s1), col(o1s2));
    out[j] = { iccIntra: intra.icc2.v, iccInter: inter.icc2.v, mdcIntra: intra.mdc95, loaIntra: 1.96 * baIntra.sd, loaInter: 1.96 * baInter.sd, biasVs3D: ba.bias, loaVs3D: 1.96 * ba.sd, sdVs3D: ba.sd, r: V.agreement(tr, col(o1s1)).r };
  }
  // hesap eşdeğerliği: gürültüsüz ve düzlem içi durumda KineLab açısı = bağımsız referans
  const P = { S: [0.1, 1.4], H: [0, 0.9], K: [0.18, 0.5], A: [0.1, 0.08], M: [0.25, 0.1] }, a = angles2D(P), b = anglesRef(P);
  out.equivMaxDiff = Math.max(...Object.keys(a).map(k => Math.abs(a[k] - b[k])));
  return out;
}

/* ================= R6: Grigg vd. 2018 (Sports Biomech 17(3):383–401) — sabit (rijit) açı geçerliliği ================= */
// 120 fps, 720p; 1,25 s boyunca hareket eden rijit açı; Kinovea için geçerlilik "2° içinde".
function R6({ sigPx = 0.7, fps = 120, seed = 13, dist = 6 } = {}) {
  const g = V.gaussRng(seed), cam = V.simCamera({ yawDeg: 0, dist, f: 900, w: 1280, h: 720 }), out = {};
  for (const ang of [45, 90, 135]) {
    const e1 = [], e2 = [];
    for (let f = 0; f < Math.round(1.25 * fps); f++) {
      const t = f / fps, rot = 0.8 * t, c = [-1 + 2 * t / 1.25, 0.2 * Math.sin(3 * t), 0];
      const pt = a => [c[0] + 0.5 * Math.cos(a), c[1] + 0.5 * Math.sin(a), 0];
      const O = cam.project(c), A = cam.project(pt(rot)), B = cam.project(pt(rot + ang * Math.PI / 180));
      const dig = () => { const n = p => [p[0] + g() * sigPx, p[1] + g() * sigPx]; return T.angleBetween(n(O), n(A), n(B), 'acute'); };
      const m1 = dig(), m2 = dig(); e1.push(m1 - ang); e2.push(m2 - m1);
    }
    out[ang] = { maxErr: Math.max(...e1.map(Math.abs)), rmse: rms(e1), maxIntra: Math.max(...e2.map(Math.abs)), predSd: V.uncAngle(0.5 * 900 / dist, 0.5 * 900 / dist, ang, sigPx), segPx: 0.5 * 900 / dist };
  }
  return out;
}

/* ================= R0: istatistik doğruluğu — Shrout & Fleiss (1979) Tablo 4 ================= */
function R0() {
  const I = V.iccAll([[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]]);
  return { ours: [I.icc1.v, I.icc2.v, I.icc3.v, I.icc1k.v, I.icc2k.v, I.icc3k.v], pub: [0.17, 0.29, 0.71, 0.44, 0.62, 0.91] };
}

function runAll(opts = {}) {
  const csv = opts.csv || process.env.KINOVEA_PUIG_CSV || path.join(__dirname, 'data', 'puig2019.csv');
  const r1 = R1(csv), sig = r1 ? r1.persp[90].prec / (2520 / 1280) : 0.5; // gözlemciler arası dağılımdan piksel gürültüsü
  return { r0: R0(), r1, sigPx: sig, r2: R2({ sigPx: sig, reps: opts.quick ? 40 : 200 }), r3: R3(), r4: R4({ n: opts.quick ? 80 : 336 }), r5: Object.fromEntries([0, 2, 4, 6].map(l => [l, R5({ landmarkMm: l, observerBiasMm: l * 0.67 })])), r6: Object.fromEntries([3, 6, 12].map(d => [d, R6({ dist: d })])) };
}

/* ---------- Markdown rapor ---------- */
function markdown(R) {
  const L = [];
  L.push('<!-- Bu bölüm `node tests/kinovea/replicate.js --md VALIDATION.md` ile otomatik üretilir. Elle düzenleme. -->');
  L.push('', '### R0 — İstatistik doğruluğu: Shrout & Fleiss (1979) örneği', '', '| | ICC(1,1) | ICC(2,1) | ICC(3,1) | ICC(1,k) | ICC(2,k) | ICC(3,k) |', '|---|---|---|---|---|---|---|');
  L.push(`| Yayımlanan | ${R.r0.pub.map(v => r2(v)).join(' | ')} |`, `| KineLab | ${R.r0.ours.map(v => r2(v)).join(' | ')} |`);
  if (R.r1) {
    L.push('', '### R1 — Puig-Diví vd. (2019): Kinovea\'nın gerçek verisi (Zenodo), KineLab istatistikleriyle', '');
    L.push('Makale Tablo 1 (2. deneme) — mutlak koordinat hatası, mm, ort (SD). Aynı veriden KineLab ile yeniden hesaplandı:', '', '| Gözlemci | Açı | x yayımlanan | x KineLab hesabı | y yayımlanan | y KineLab hesabı |', '|---|---|---|---|---|---|');
    for (const t of R.r1.table1) L.push(`| ${t.obs} | ${t.persp}° | ${r2(t.pub[0])} (${r2(t.pub[1])}) | ${r2(t.ours[0])} (${r2(t.ours[1])}) | ${r2(t.pub[2])} (${r2(t.pub[3])}) | ${r2(t.ours[2])} (${r2(t.ours[3])}) |`);
  }
  L.push('', `### R2 — Puig-Diví düzeneği KineLab'de (benzetim; 1280×720, 5 m, 4 köşe perspektif kalibrasyonu, 3 gözlemci, σ = ${r2(R.sigPx)} px)`, '');
  L.push('Piksel gürültüsü (σ), Kinovea gözlemcilerinin 90°\'deki gerçek dağılımından türetildi. Mesafeler: 5 bacak × 4 = 20 parça; açılar: 5 × 3 = 15 eklem.', '');
  L.push('| Açı | Ölçek (mm/px) | Koordinat hatası x / y (mm): Kinovea gerçek | KineLab | Mesafe MAE (mm): Kinovea | KineLab | Açı MAE (°): Kinovea | KineLab | Gözlemciler arası ICC(2,1) mesafe/açı: Kinovea | KineLab |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const ps of PERSP) {
    const k = R.r1 && R.r1.persp[ps], s = R.r2[ps].plane;
    L.push(`| ${ps}° | ${r2(R.r2[ps].mmPerPx)} | ${k ? `${r2(k.ex)} / ${r2(k.ey)}` : '—'} | ${r2(s.ex)} / ${r2(s.ey)} | ${k ? r2(k.dMAE) : '—'} | ${r2(s.dMAE)} | ${k ? r2(k.aMAE) : '—'} | ${r2(s.aMAE)} | ${k ? `${r2(k.iccD, 4)} / ${r2(k.iccA, 4)}` : '—'} | ${r2(s.iccD, 4)} / ${r2(s.iccA, 4)} |`);
  }
  L.push('', 'Gürültüsüz (yalnız yazılım geometrisi) ve tek çizgi (ölçek) kalibrasyonuyla karşılaştırma — koordinat hatası x / y (mm):', '', '| Açı | Perspektif kalibrasyonu, σ=0 | Çizgi kalibrasyonu, σ=0 | Çizgi kalibrasyonu, σ |', '|---|---|---|---|');
  for (const ps of PERSP) L.push(`| ${ps}° | ${r2(R.r2[ps].ideal.ex, 4)} / ${r2(R.r2[ps].ideal.ey, 4)} | ${r2(R.r2[ps].idealLine.ex)} / ${r2(R.r2[ps].idealLine.ey)} | ${r2(R.r2[ps].line.ex)} / ${r2(R.r2[ps].line.ey)} |`);
  if (R.r1) {
    L.push('', 'Kinovea verisinde hatanın yapısı (mm): **ortak** = üç gözlemcinin ortalamasının gerçekten sapması (yazılım/düzenek kaynaklı), **dağılım** = gözlemciler arası SD (işaretleme kaynaklı):', '', '| Açı | Ortak (RMS) | — projektif kısım (köşe/kalibrasyon) | — projektif olmayan kalan (lens, levha, işaretleme) | Dağılım (RMS) |', '|---|---|---|---|---|');
    for (const ps of PERSP) { const k = R.r1.persp[ps]; L.push(`| ${ps}° | ${r2(k.common)} | ${r2(k.projErr)} | ${r2(k.residErr)} | ${r2(k.prec)} |`); }
    if (R.r1.dupObs3) L.push('', `Not: veri setinde Obs3'ün ${R.r1.dupObs3}° verisi 90° verisinin birebir kopyası (makale Tablo 1'de de aynı değerler var); bu açıda gözlemciler arası analizlerde Obs3 dışlandı.`);
  }
  L.push('', '### R3 — Balsalobre-Fernández vd. (2014): sıçramada uçuş süresi (125 sıçrama, 2 gözlemci, %20 olasılıkla ±1 kare hata)', '', '| fps | Gözlemciler arası ICC | Referansa ICC | Yükseklik yanlılığı (cm) | ±%95 uyum sınırı (cm) | r² | Ort. süre hatası (ms) |', '|---|---|---|---|---|---|---|');
  for (const [f, v] of Object.entries(R.r3).sort((a, b) => b[0] - a[0])) L.push(`| ${f} | ${r2(v.iccInter, 3)} | ${r2(v.iccRef, 3)} | ${r2(v.biasCm)} | ${r2(v.loaCm)} | ${r2(v.r2, 3)} | ${r2(v.tfErrMs, 1)} |`);
  L.push('', 'Yayımlanan (Kinovea, 240 fps): gözlemciler arası ICC = 1, IR platforma ICC = 0,997, ortak varyans %99,5.');
  L.push('', '### R4 — Pueo vd. (2020): CMJ, ağırlık merkezi izleme (336 sıçrama, σ = 0,5 px, 2,3 mm/px)', '', '| fps | Ort. fc (Hz, artık analizi) | h = v²/2g yanlılık ± LoA (cm) | ICC | h = yer değiştirme yanlılık ± LoA (cm) | ICC | SEM (cm) |', '|---|---|---|---|---|---|---|');
  for (const [f, v] of Object.entries(R.r4).sort((a, b) => b[0] - a[0])) L.push(`| ${f} | ${r2(v.fc, 1)} | ${r2(v.hV.bias)} ± ${r2(v.hV.loa)} | ${r2(v.hV.icc, 3)} | ${r2(v.hD.bias)} ± ${r2(v.hD.loa)} | ${r2(v.hD.icc, 3)} | ${r2(v.hD.sem)} |`);
  L.push('', 'Yayımlanan (Smartphone-Kinovea vs hareket yakalama): h için ICC 0,985, yanlılık −0,22 ± 2,25 cm, SEM 0,81 cm.');
  L.push('', '### R5 — Fernández-González vd. (2020) ve Iijima vd. (2023): yürüyüşte eklem açıları ve gövde eğimi (50 denek)', '');
  L.push('Sonuç, insan kaynaklı **işaret yeri bulma hatasına** (σ, mm) bağlıdır; bu yüzden tek bir değer yerine duyarlılık verildi. σ = 0 satırı yalnız 2B izdüşüm (düzlem dışı segmentler, kamera konumu) hatasını gösterir. Gözlemci içi karşılaştırma iki ayrı seansı (gün içi yürüyüş değişkenliği 1,5°) içerir.', '');
  L.push('| σ (mm) | Açı | ICC içi | ICC arası | MDC95 (°) | LoA arası (°) | 3B\'ye yanlılık ± LoA (°) |', '|---|---|---|---|---|---|---|');
  for (const [l, r] of Object.entries(R.r5)) for (const j of ['hip', 'knee', 'ankle', 'trunk']) { const v = r[j]; L.push(`| ${l} | ${{ hip: 'Kalça', knee: 'Diz', ankle: 'Ayak bileği', trunk: 'Gövde eğimi' }[j]} | ${r2(v.iccIntra)} | ${r2(v.iccInter)} | ${r2(v.mdcIntra, 1)} | ±${r2(v.loaInter, 1)} | ${r2(v.biasVs3D)} ± ${r2(v.loaVs3D, 1)} |`); }
  L.push('', `Hesap eşdeğerliği: gürültüsüz durumda KineLab açısı ile bağımsız referans formül arasındaki en büyük fark ${R.r5[0].equivMaxDiff.toExponential(1)}°.`);
  L.push('Yayımlanan: Fernández-González — gözlemci içi ICC > 0,85, gözlemciler arası > 0,90; uyum ±5° (içi), ±2,5° (arası), Vicon\'a ±2,5–5°. Iijima — gövde eğimi ICC 0,92, MDC 2,7–2,9°, 3B\'ye fark −0,55° (SD 0,66–0,91°).');
  L.push('', '### R6 — Grigg vd. (2018): rijit açı geçerliliği (120 fps, 720p, 1,25 s, σ = 0,7 px)', '', '| Kol uzunluğu (px) | Gerçek açı | En büyük hata (°) | RMSE (°) | Kuramsal σ (°) | Tekrar farkı en büyük (°) |', '|---|---|---|---|---|---|');
  for (const r of Object.values(R.r6)) for (const [a, v] of Object.entries(r)) L.push(`| ${r2(v.segPx, 0)} | ${a}° | ${r2(v.maxErr)} | ${r2(v.rmse)} | ${r2(v.predSd)} | ${r2(v.maxIntra)} |`);
  L.push('', 'Yayımlanan (Kinovea): geçerlilik 2° içinde, tekrar güvenilirliği < 6°. Kuramsal σ (`uncAngle`) benzetim RMSE\'siyle uyuşuyor; 2° altı için kollar ≥ ~150 px olmalı.');
  return L.join('\n');
}

module.exports = { runAll, markdown, R0, R1, R2, R3, R4, R5, R6, P29, klPlane, klLine };

if (require.main === module) {
  const R = runAll({ quick: process.argv.includes('--quick') }), md = markdown(R), i = process.argv.indexOf('--md');
  if (i > 0) {
    const f = process.argv[i + 1], A = '<!-- OTOMATIK-BASLA -->', B = '<!-- OTOMATIK-BITIR -->';
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : `${A}\n${B}\n`;
    fs.writeFileSync(f, cur.replace(new RegExp(`${A}[\\s\\S]*${B}`), `${A}\n${md}\n${B}`)); console.log('yazıldı:', f);
  } else console.log(md);
}

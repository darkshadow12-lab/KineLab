// İstatistik ve belirsizlik fonksiyonları: yayımlanmış değerler ve bağımsız hesaplara karşı
const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const { load } = require('./helpers'); const { V, U, T } = load();
const near = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} ≠ ${b} (tol ${tol})`);

describe('dağılım fonksiyonları (tablo değerleri)', () => {
  test('F kritik değerleri', () => { near(V.fInv(0.975, 5, 15), 3.576, 0.001); near(V.fInv(0.95, 1, 10), 4.965, 0.001); near(V.fInv(0.95, 3, 20), 3.098, 0.001); near(V.fInv(0.99, 2, 30), 5.390, 0.002); });
  test('t ve z kritik değerleri', () => { near(V.tInv(0.975, 10), 2.228, 0.001); near(V.tInv(0.975, 30), 2.042, 0.001); near(V.tInv(0.995, 5), 4.032, 0.001); near(V.normInv(0.975), 1.95996, 1e-4); near(V.normInv(0.05), -1.64485, 1e-4); });
  test('iki yönlü t p değeri', () => { near(V.tP2(2.228, 10), 0.05, 0.0005); near(V.tP2(0, 7), 1, 1e-9); });
  test('eksik beta: I_x(1,1) = x, I_0.5(a,a) = 0.5', () => { near(V.betaInc(0.3, 1, 1), 0.3, 1e-10); near(V.betaInc(0.5, 4.5, 4.5), 0.5, 1e-10); });
});

describe('ICC — Shrout & Fleiss (1979) Tablo 4', () => {
  const D = [[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]], I = V.iccAll(D);
  test('nokta tahminleri', () => { [['icc1', 0.17], ['icc2', 0.29], ['icc3', 0.71], ['icc1k', 0.44], ['icc2k', 0.62], ['icc3k', 0.91]].forEach(([k, v]) => near(I[k].v, v, 0.005, k)); });
  test('ICC(3,1) %95 GA (F tabanlı, elle hesap)', () => {
    const F0 = I.MSR / I.MSE, FL = F0 / V.fInv(0.975, 5, 15), FU = F0 * V.fInv(0.975, 15, 5);
    near(I.icc3.ci[0], (FL - 1) / (FL + 3), 1e-9); near(I.icc3.ci[1], (FU - 1) / (FU + 3), 1e-9);
    assert.ok(I.icc3.ci[0] < I.icc3.v && I.icc3.v < I.icc3.ci[1]); assert.ok(I.icc2.ci[0] < I.icc2.v && I.icc2.v < I.icc2.ci[1]);
  });
  test('kusursuz uyum → ICC 1; yorum ölçeği (Koo & Li 2016)', () => {
    const J = V.iccAll([[1, 1], [2, 2], [5, 5], [3, 3]]); near(J.icc2.v, 1, 1e-12); near(J.icc3.v, 1, 1e-12);
    assert.equal(V.iccLabel(0.4), 'zayıf'); assert.equal(V.iccLabel(0.6), 'orta'); assert.equal(V.iccLabel(0.8), 'iyi'); assert.equal(V.iccLabel(0.95), 'mükemmel');
  });
  test('sabit kayma ICC(3,1)\'i etkilemez, ICC(2,1)\'i düşürür', () => {
    const a = [1, 4, 2, 8, 5, 7, 3, 6], I2 = V.iccAll(a.map((v, i) => [v, v + 2 + (i % 2 ? 0.1 : -0.1)]));
    assert.ok(I2.icc3.v > 0.99); assert.ok(I2.icc2.v < I2.icc3.v - 0.05);
  });
});

describe('Bland-Altman, uyum, güvenilirlik', () => {
  const a = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28], d = [0.5, -0.3, 0.2, 0.1, -0.4, 0.6, 0.0, -0.2, 0.3, 0.2], b = a.map((v, i) => v + d[i]);
  test('yanlılık ve uyum sınırları elle hesapla aynı', () => {
    const B = V.blandAltman(a, b), m = d.reduce((s, v) => s + v, 0) / 10, s = Math.sqrt(d.reduce((q, v) => q + (v - m) ** 2, 0) / 9);
    near(B.bias, m, 1e-12); near(B.sd, s, 1e-12); near(B.lo, m - 1.959964 * s, 1e-5); near(B.hi, m + 1.959964 * s, 1e-5);
    near(B.biasCI[1] - B.bias, V.tInv(0.975, 9) * s / Math.sqrt(10), 1e-9);
  });
  test('Lin CCC, RMSE, tipik hata', () => {
    const G = V.agreement(a, b); near(G.rmse, Math.sqrt(d.reduce((q, v) => q + v * v, 0) / 10), 1e-12);
    assert.ok(G.ccc > 0.99 && G.ccc <= G.r + 1e-12); near(V.agreement(a, a).ccc, 1, 1e-12);
  });
  test('SEM = √MSE, MDC95 = 1,96·√2·SEM', () => { const R = V.reliability([a, b]); near(R.sem, Math.sqrt(R.MSE), 1e-12); near(R.mdc95, 1.959964 * Math.SQRT2 * R.sem, 1e-5); });
  test('eksik değerli satırlar atlanır', () => { assert.equal(V.pairRows([[1, NaN, 3, 4], [1, 2, 3, null]]).length, 2); });
});

describe('ölçüm belirsizliği', () => {
  test('açı belirsizliği formülü Monte Carlo ile uyuşuyor', () => {
    const g = V.gaussRng(3), O = [400, 300], L1 = 120, L2 = 90, th = 110, A = [O[0] + L1, O[1]], B = [O[0] + L2 * Math.cos(th * Math.PI / 180), O[1] + L2 * Math.sin(th * Math.PI / 180)];
    const e = []; for (let i = 0; i < 20000; i++) { const n = p => [p[0] + g() * 0.8, p[1] + g() * 0.8]; e.push(T.angleBetween(n(O), n(A), n(B), 'acute') - th); }
    const sdMC = Math.sqrt(e.reduce((s, v) => s + v * v, 0) / e.length); near(sdMC, V.uncAngle(L1, L2, th, 0.8), 0.03 * sdMC);
  });
  test('hız ve zaman', () => {
    const t = V.uncTime(30, 1); near(t.interval, Math.SQRT2 / 30, 1e-12);
    const s = V.uncSpeed(10, 5, 0.1, 0.05); near(s.v, 2, 1e-12); near(s.sd, 2 * Math.hypot(0.01, 0.01), 1e-12);
    near(V.uncRate(10, 20, 0.05).sd, 30 * 0.05 / 20, 1e-12);
  });
  test('homografi Monte Carlo: gürültü 0 → hata 0; gürültüyle orantılı', () => {
    const q = [[100, 600], [900, 620], [850, 100], [150, 90]], r0 = V.uncHomographyMC(q, 8, 5, [[500, 350]], 0, 50), r1 = V.uncHomographyMC(q, 8, 5, [[500, 350]], 1, 300), r2 = V.uncHomographyMC(q, 8, 5, [[500, 350]], 2, 300);
    near(r0.rmsAll, 0, 1e-9); near(r2.rmsAll / r1.rmsAll, 2, 0.25);
  });
  test('en küçük kareler homografisi bilinen dönüşümü geri bulur', () => {
    const H = [1.2, 0.1, 3, 0.05, 0.9, -2, 0.001, 0.002, 1], src = [[0, 0], [100, 0], [100, 80], [0, 80], [30, 50], [70, 10], [55, 66]];
    const h = V.homographyLS(src, src.map(p => U.applyH(H, p))); h.forEach((v, i) => near(v, H[i], 1e-7));
  });
});

describe('Winter artık analizi', () => {
  test('gürültülü sinüste makul kesim frekansı ve gerçeğe daha yakın sonuç', () => {
    const fs = 100, g = V.gaussRng(8), t = Array.from({ length: 400 }, (_, i) => i / fs), truth = t.map(x => Math.sin(2 * Math.PI * 1.5 * x) + 0.3 * Math.sin(2 * Math.PI * 3.2 * x)), y = truth.map(v => v + g() * 0.02);
    const ra = V.residualAnalysis(y, fs); assert.ok(ra.fc > 3 && ra.fc < 15, `fc=${ra.fc}`);
    const yf = U.butterworth(y, fs, ra.fc), err = a => Math.sqrt(a.reduce((s, v, i) => s + (v - truth[i]) ** 2, 0) / a.length);
    assert.ok(err(yf.slice(20, -20)) < err(y.slice(20, -20)));
  });
});

describe('yapıştırılan tablo okuma', () => {
  test('sekme, ondalık virgül ve başlık', () => { const P = V.parseColumns('KineLab\tReferans\n12,4\t12,1\n13\t13,2\n'); assert.deepEqual([...P.names], ['KineLab', 'Referans']); assert.deepEqual([...P.cols[0]], [12.4, 13]); assert.deepEqual([...P.cols[1]], [12.1, 13.2]); });
  test('boşlukla ayrılmış, başlıksız; eksik hücre NaN', () => { const P = V.parseColumns('1 2\n3\n5 6'); assert.equal(P.cols.length, 2); assert.ok(Number.isNaN(P.cols[1][1])); assert.equal(P.names[0], 'Ölçüm 1'); });
  test('rapor satırları iki sütunda Bland-Altman içerir', () => { const r = V.reliabilityRows(['A', 'B'], [[1, 2, 3, 4, 5], [1.1, 2.1, 2.9, 4.2, 5]]); assert.ok(r.B); assert.ok(r.rows.some(x => String(x[0]).startsWith('Yanlılık'))); });
});

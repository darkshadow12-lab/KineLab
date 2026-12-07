const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const { eq, load, rng, bwMag } = require('./helpers'); const { U } = load();
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} ≠ ${b} (tol ${tol})`);

describe('homografi / kalibrasyon', () => {
  test('4 köşe birebir eşlenir (20 rastgele dörtgen)', () => {
    const r = rng(7);
    for (let k = 0; k < 20; k++) {
      const src = [[0, 0], [100, 0], [100, 80], [0, 80]];
      const dst = src.map(([x, y]) => [x * (0.8 + r()) + 50 * r(), y * (0.8 + r()) + 50 * r()]);
      const H = U.homography(src, dst); if (!H) continue;
      src.forEach((s, i) => { const p = U.applyH(H, s); near(p[0], dst[i][0], 1e-6); near(p[1], dst[i][1], 1e-6); });
    }
  });
  test('kimlik dönüşümü', () => {
    const q = [[0, 0], [10, 0], [10, 10], [0, 10]], H = U.homography(q, q);
    const p = U.applyH(H, [3.3, 7.7]); near(p[0], 3.3, 1e-9); near(p[1], 7.7, 1e-9);
  });
  test('düzlemsel ölçek: 2x büyütme', () => {
    const H = U.homography([[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 0], [2, 0], [2, 2], [0, 2]]);
    const p = U.applyH(H, [0.25, 0.5]); near(p[0], 0.5, 1e-9); near(p[1], 1, 1e-9);
  });
  test('doğrusal dörtgende ters çevrilemez → null', () => {
    assert.equal(U.homography([[0, 0], [1, 1], [2, 2], [3, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]]), null);
  });
  test('solveLinear: bilinen sistem', () => {
    const x = U.solveLinear([[2, 1], [1, 3]], [5, 10]); near(x[0], 1, 1e-12); near(x[1], 3, 1e-12);
  });
  test('solveLinear: tekil → null', () => assert.equal(U.solveLinear([[1, 2], [2, 4]], [1, 2]), null));
});

describe('türev', () => {
  test('lineer: sabit eğim', () => {
    const t = [...Array(30)].map((_, i) => i / 30), x = t.map(v => 5 * v + 2);
    U.derivative(x, t).forEach(v => near(v, 5, 1e-9));
  });
  test('kuadratik: iç noktalar tam', () => {
    const t = [...Array(40)].map((_, i) => i * 0.02), x = t.map(v => 0.5 * 9.81 * v * v), d = U.derivative(x, t);
    for (let i = 1; i < 39; i++) near(d[i], 9.81 * t[i], 1e-9);
  });
  test('düzensiz zaman adımı', () => {
    const t = [0, 0.1, 0.35, 0.4, 1.0], x = t.map(v => 3 * v), d = U.derivative(x, t); d.forEach(v => near(v, 3, 1e-9));
  });
  test('tek örnek → NaN, aynı zaman → NaN', () => {
    assert.ok(isNaN(U.derivative([1], [0])[0])); assert.ok(isNaN(U.derivative([1, 2], [0, 0])[0]));
  });
});

describe('Butterworth (Winter düzeltmeli çift geçiş)', () => {
  const fs_ = 100, fc = 6, n = 3000;
  const gain = f => { const s = [...Array(n)].map((_, i) => Math.sin(2 * Math.PI * f * i / fs_)), y = U.butterworth(s, fs_, fc); let a = 0, b = 0; for (let i = 800; i < 2200; i++) { a += s[i] ** 2; b += y[i] ** 2; } return Math.sqrt(b / a); };
  test('kesim frekansında ≈ −3 dB (0,707)', () => near(gain(6), Math.SQRT1_2, 0.02));
  test('geçirme bandı ≈ 1, durdurma bandı küçük', () => { assert.ok(gain(1) > 0.99); assert.ok(gain(20) < 0.02); });
  test('monoton azalan kazanç', () => { let p = 2; for (const f of [1, 2, 4, 6, 8, 12, 20, 30]) { const g = gain(f); assert.ok(g < p + 1e-6); p = g; } });
  test('çift geçiş kazancı = tek geçiş teorik kazancın karesi (düzeltme frekansıyla)', () => {
    const fcc = fc / 0.802; for (const f of [3, 6, 12]) near(gain(f), bwMag(f, fcc) ** 2, 0.03, `f=${f}`);
  });
  test('sıfır faz kayması (tepe zamanı korunur)', () => {
    const s = [...Array(600)].map((_, i) => Math.exp(-((i - 300) ** 2) / 200)), y = U.butterworth(s, fs_, 8);
    assert.equal(y.indexOf(Math.max(...y)), 300);
  });
  test('sabit sinyal korunur; lineer sinyal ≤0,01 hata', () => {
    U.butterworth(Array(50).fill(4), 100, 6).forEach(v => near(v, 4, 1e-9));
    const lin = [...Array(60)].map((_, i) => 3 + 0.5 * i); U.butterworth(lin, 100, 6).forEach((v, i) => near(v, lin[i], 0.01));
  });
  test('gürültü azalır (RMS hata)', () => {
    const r = rng(3), clean = [...Array(500)].map((_, i) => Math.sin(2 * Math.PI * 1.5 * i / 100)), noisy = clean.map(v => v + (r() - 0.5) * 0.4), y = U.butterworth(noisy, 100, 6);
    const rms = (a) => Math.sqrt(a.reduce((s, v, i) => s + (v - clean[i]) ** 2, 0) / a.length);
    assert.ok(rms(y) < rms(noisy) * 0.5);
  });
  test('kısa dizi/geçersiz fc → kopya, NaN üretmez', () => {
    eq(U.butterworth([1, 2, 3], 100, 6), [1, 2, 3]); eq(U.butterworth(Array(20).fill(1), 100, 0), Array(20).fill(1));
  });
  test('fc ≥ Nyquist güvenli (NaN yok)', () => U.butterworth([...Array(40)].map((_, i) => i % 3), 30, 40).forEach(v => assert.ok(isFinite(v))));
});

describe('geometri', () => {
  test('segDist', () => { near(U.segDist([5, 3], [0, 0], [10, 0]), 3, 1e-12); near(U.segDist([-4, 3], [0, 0], [10, 0]), 5, 1e-12); });
  test('pointInPoly', () => { const sq = [[0, 0], [10, 0], [10, 10], [0, 10]]; assert.ok(U.pointInPoly([5, 5], sq)); assert.ok(!U.pointInPoly([15, 5], sq)); });
  test('dist', () => near(U.dist([0, 0], [3, 4]), 5, 1e-12));
});

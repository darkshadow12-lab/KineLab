const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const { load, rng } = require('./helpers'); const { A } = load();
const near = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} ≠ ${b} (tol ${tol})`);

// sentetik ip deseni: dünya koordinatında periyodik şamandıralar; kamera x konumu cam(f)
const W = 427, world = x => 100 + 60 * Math.sin(x / 7) + 40 * Math.sin(x / 3.1) + 25 * Math.sin(x / 13);
const prof = cam => Array.from({ length: W }, (_, i) => world(i + cam));
describe('ropeShift', () => {
  for (const s of [3, 7.4, 10.5, 13, -9.2, 0]) test(`kayma ${s} px`, () => { const r = A.ropeShift(prof(0), prof(-s)); near(r.s, s, 0.25); assert.ok(r.r > 0.95); });
  test('gürültüde dayanıklı', () => { const g = rng(5), n = p => p.map(v => v + (g() - 0.5) * 30); near(A.ropeShift(n(prof(0)), n(prof(-10.5))).s, 10.5, 0.5); });
});
describe('ropeSplits (5 m ara zamanları)', () => {
  const fps = 30;
  test('sabit hız → eşit 5 m süreleri, ölçek doğru', () => {
    const v = 2.0, kTrue = 0.0064, pxPerFrame = v / fps / kTrue, shifts = Array(800).fill(pxPerFrame);
    const f0 = 96, f1 = f0 + Math.round(40 / v * fps), R = A.ropeSplits(shifts, fps, f0, f1, 5, 45);
    assert.equal(R.splits.length, 8); near(R.k, kTrue, 2e-5);
    R.splits.forEach(s => { near(s.dt, 2.5, 0.05); near(s.v, 2.0, 0.05); });
  });
  test('yavaşlayan hız → hız azalır, süreler artar, toplam çapa süresine eşit', () => {
    const shifts = Array.from({ length: 800 }, (_, f) => 14 - 0.008 * f), f0 = 96, f1 = 675, R = A.ropeSplits(shifts, fps, f0, f1, 5, 45);
    for (let i = 1; i < R.splits.length; i++) assert.ok(R.splits[i].v < R.splits[i - 1].v);
    near(R.splits.reduce((a, s) => a + s.dt, 0), (f1 - f0) / fps, 0.05);
  });
  test('sıfır/negatif toplam kayma → null', () => assert.equal(A.ropeSplits(Array(100).fill(0), 30, 10, 50, 5, 45), null));
});

const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const { eq, load, rng } = require('./helpers'); const { A } = load();

// sentetik kulaç sinyali: periyot P, gürültü, isteğe bağlı yavaş kayma
function sig(P, { dur = 60, hz = 30, noise = 0, drift = 0, seed = 1 } = {}) {
  const r = rng(seed), out = [];
  for (let t = 0; t <= dur; t += 1 / hz) out.push([t, Math.sin(2 * Math.PI * t / P) + noise * (r() - 0.5) + drift * t]);
  return out;
}
const rates = res => res.win.filter(w => w[3]).map(w => w[1]);
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

describe('otomatik kulaç periyodu', () => {
  for (const P of [0.9, 1.0, 1.2, 1.5, 1.8, 2.0]) {
    test(`temiz sinüs, periyot ${P} s (kurbağalama)`, () => {
      const r = rates(A.autoStrokeWindows(sig(P), 0, 60, 6, 3, 'breast')); assert.ok(r.length > 10);
      assert.ok(Math.abs(med(r) - P) / P < 0.03, `bulunan ${med(r)}`);
    });
  }
  test('gürültülü sinyal (%100 genlik gürültü) ±5%', () => {
    const r = rates(A.autoStrokeWindows(sig(1.4, { noise: 1.0 }), 0, 60, 6, 3, 'breast')); assert.ok(Math.abs(med(r) - 1.4) / 1.4 < 0.05);
  });
  test('yavaş kamera kayması (doğrusal drift) periyodu bozmaz', () => {
    const r = rates(A.autoStrokeWindows(sig(1.3, { drift: 0.15 }), 0, 60, 6, 3, 'breast')); assert.ok(r.length > 8); assert.ok(Math.abs(med(r) - 1.3) / 1.3 < 0.05);
  });
  test('yalnız gürültü → pencereler elenir (yanlış pozitif az)', () => {
    const r = rng(9), s = []; for (let t = 0; t <= 60; t += 1 / 30) s.push([t, r() - 0.5]);
    const res = A.autoStrokeWindows(s, 0, 60, 6, 3, 'breast'); assert.ok(rates(res).length <= res.win.length * 0.2, 'çok fazla sahte pencere');
  });
  test('serbest stil: kol çekişi (yarım döngü) görünürse döngüye çevrilir', () => {
    // 0,6 s'lik tek kol sinyalinin baskın olduğu, 1,2 s'de de tepe veren sinyal
    const s = []; for (let t = 0; t <= 60; t += 1 / 30) s.push([t, Math.sin(2 * Math.PI * t / 0.6) + 0.6 * Math.sin(2 * Math.PI * t / 1.2)]);
    const r = rates(A.autoStrokeWindows(s, 0, 60, 6, 3, 'free')); assert.ok(r.length > 5); assert.ok(Math.abs(med(r) - 1.2) / 1.2 < 0.05, `bulunan ${med(r)}`);
  });
  test('pencere sayısı: (t1−t0−winLen)/step + 1', () => { assert.equal(A.autoStrokeWindows(sig(1.2), 0, 60, 6, 3, 'breast').win.length, 19); });
  test('çok kısa aralık → boş pencere listesi, hata yok', () => eq(A.autoStrokeWindows(sig(1.2, { dur: 3 }), 0, 3, 6, 3, 'breast').win, []));
  test('autoRate: aralık ve dışlama', () => {
    const auto = { win: [[10, 1.0, .9, 1], [20, 2.0, .9, 1], [30, 1.0, .9, 0]] };
    assert.ok(Math.abs(A.autoRate(auto, 5, 35, null).rate - 45) < 1e-9);
    assert.ok(Math.abs(A.autoRate(auto, 5, 35, x => x === 20).rate - 60) < 1e-9);
    assert.ok(isNaN(A.autoRate(null, 0, 1).rate));
  });
  test('meanOf / sdOf NaN dayanıklı', () => { assert.equal(A.meanOf([1, NaN, 3]), 2); assert.ok(isNaN(A.sdOf([1]))); assert.ok(Math.abs(A.sdOf([2, 4, 4, 4, 5, 5, 7, 9]) - 2.138) < 1e-3); });
});

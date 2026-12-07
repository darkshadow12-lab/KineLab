const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const { load } = require('./helpers'); const { A } = load();
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

// Sentetik yarış: 5 m bölüm süreleri; kareye yuvarlanmış işaretler
function make(dts, fps = 50, style = 'free', auto = null, t0 = 10) {
  let T = t0, m = 0; const ev = [{ f: Math.round(T * fps), k: 'dist', m: 0 }];
  dts.forEach(dt => { T += dt; m += 5; ev.push({ f: Math.round(T * fps), k: 'dist', m }); });
  return { pl: { fps }, d: { style, events: ev, auto } };
}
const D100 = [8.9, 3.9, 4.1, 4.2, 4.3, 4.3, 4.4, 4.5, 4.6, 4.6, 5.6, 4.0, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9];
// otomatik kulaç taraması taklidi: sabit 1,2 s döngü → serbestte 2 kol çekişi/döngü
const autoOf = (per, t0, t1) => ({ win: Array.from({ length: Math.floor((t1 - t0) / 3) }, (_, i) => [t0 + 3 + i * 3, per, 0.9, 1, '']) });

describe('yarış özeti', () => {
  test('toplam/süre/ortalama hız/50 m ara zamanları', () => {
    const { pl, d } = make(D100), R = A.raceSummary(pl, d);
    near(R.total, 100); near(R.time, 93.8, 0.02); near(R.v, 100 / R.time);
    assert.equal(R.splits50.length, 2); assert.equal(R.five.length, 20);
    near(R.splits50[0].dt + R.splits50[1].dt, R.time, 1e-9);
  });
  test('düşüş % = (t2−t1)/t1', () => {
    const { pl, d } = make(D100), R = A.raceSummary(pl, d); near(R.drop, ((R.splits50[1].dt - R.splits50[0].dt) / R.splits50[0].dt) * 100, 1e-9);
  });
  test('verimlilik puanı = temiz hız × koruma / 100 (kullanıcının Excel yöntemi)', () => {
    const { pl, d } = make(D100), R = A.raceSummary(pl, d), v5 = R.five.map(s => s.v);
    const clean = v5.filter((_, i) => (i * 5) % 50 >= 15), cv = clean.reduce((a, b) => a + b) / clean.length, keep = v5[19] / v5[3] * 100;
    near(R.score.cleanV, cv); near(R.score.keep, keep, 1e-6); near(R.score.score, cv * keep / 100, 1e-9); assert.equal(R.score.n, 14);
  });
  test('frekans/DPS/SI: serbestte kol çekişi çarpanı 2', () => {
    const base = make(D100), t1 = base.d.events.at(-1).f / 50;
    const { pl, d } = make(D100, 50, 'free', autoOf(1.2, 10, t1)), R = A.raceSummary(pl, d);
    near(R.spm, 100, 1e-6); near(R.dps, R.v / (R.spm / 60), 1e-9); near(R.si, R.v * R.dps, 1e-9);
  });
  test('kurbağalamada çarpan 1', () => {
    const t1 = make(D100).d.events.at(-1).f / 50, { pl, d } = make(D100, 50, 'breast', autoOf(1.5, 10, t1)), R = A.raceSummary(pl, d); near(R.spm, 40, 1e-6);
  });
  test('kare/fps duyarlılığı: 25, 29.97, 50, 59.94 fps aynı süreyi ±1 kare verir', () => {
    for (const fps of [25, 29.97, 50, 59.94, 120]) { const { pl, d } = make(D100, fps), R = A.raceSummary(pl, d); near(R.time, 93.8, 1.5 / fps); }
  });
  test('5 m olmayan işaretler (yalnız 50 m): puan yok, 50 m çalışır', () => {
    const d = { style: 'free', events: [{ f: 0, k: 'dist', m: 0 }, { f: 2500, k: 'dist', m: 50 }, { f: 5000, k: 'dist', m: 100 }] }, R = A.raceSummary({ fps: 50 }, d);
    assert.equal(R.score, null); assert.equal(R.five.length, 0); near(R.time, 100);
  });
  test('az işaret → null; sıfır süre bölüm NaN/Infinity üretse de çökmez', () => {
    assert.equal(A.raceSummary({ fps: 50 }, { style: 'free', events: [{ f: 0, k: 'dist', m: 0 }] }), null);
    assert.doesNotThrow(() => A.raceSummary({ fps: 50 }, { style: 'free', events: [{ f: 0, k: 'dist', m: 0 }, { f: 0, k: 'dist', m: 5 }] }));
  });
  test('işaretler sırasız girilse de kareye göre sıralanır', () => {
    const { pl, d } = make(D100); d.events.reverse(); near(A.raceSummary(pl, d).time, 93.8, 0.02);
  });
  test('dönüş (lap) yakınındaki pencereler frekanstan dışlanır', () => {
    const t1 = make(D100).d.events.at(-1).f / 50, { pl, d } = make(D100, 50, 'free', { win: [[20, 1.2, .9, 1, ''], [50, 3.0, .9, 1, ''], [80, 1.2, .9, 1, '']] });
    d.events.push({ f: 50 * 50, k: 'lap' }); const R = A.raceSummary(pl, d); assert.ok(isFinite(R.spm));
  });
  test('raceSheets: sayfa üretir, değerler özetle tutarlı', () => {
    const { pl, d } = make(D100), s = A.raceSheets(pl, d); assert.equal(s.length, 1); assert.equal(s[0].name, 'Yarış özeti');
    const row = s[0].rows.find(r => r[0] === 'VERİMLİLİK PUANI'); near(row[1], +A.raceSummary(pl, d).score.score.toFixed(3));
  });
  test('mutlak 5 m hız tablosu = 5/dt', () => { const { pl, d } = make(D100), R = A.raceSummary(pl, d); R.five.forEach(s => near(s.v, 5 / s.dt, 1e-9)); });
});

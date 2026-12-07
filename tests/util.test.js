const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const { eq, load } = require('./helpers'); const { U } = load();

describe('zaman / fps', () => {
  test('fmtTime kipleri', () => {
    assert.equal(U.fmtTime(12.3456, 370, 'ms', 30), '12346 ms');
    assert.equal(U.fmtTime(1, 30, 'frames', 30), '30');
    assert.equal(U.fmtTime(3661.5, 0, 'tc', 30), '01:01:01:15');
    assert.match(U.fmtTime(-0.5, 0, 'ms', 30), /^-500/);
  });
  test('snapFps ortak değerlere yuvarlar', () => {
    assert.equal(U.snapFps(29.97), 29.97); assert.equal(U.snapFps(30.05), 30); assert.equal(U.snapFps(59.9), 59.94);
    assert.equal(U.snapFps(59.97), 59.94); assert.equal(U.snapFps(239.5), 240); assert.equal(U.snapFps(37.123456), 37.123);
  });
  test('fmtNum Türkçe ondalık', () => { assert.equal(U.fmtNum(3.14159, 2), '3,14'); assert.equal(U.fmtNum(NaN), '–'); assert.equal(U.fmtNum(null), '–'); });
  test('kare↔süre gidiş-dönüş: 59.94 fps, 6294 kare', () => { for (const f of [0, 1, 492, 6293]) assert.ok(Math.abs(Math.round((f / 59.94) * 59.94) - f) === 0); });
});

describe('Track (nokta izleme)', () => {
  const mk = () => { const t = new U.Track(); t.set(10, [0, 0]); t.set(20, [10, 20]); t.set(40, [30, 20]); return t; };
  test('ara kare doğrusal enterpolasyon', () => eq(mk().get(15), [5, 10]));
  test('uçların dışı: en yakın uç değer', () => { eq(mk().get(0), [0, 0]); eq(mk().get(99), [30, 20]); });
  test('boş iz → null; range; clearAfter', () => {
    assert.equal(new U.Track().get(3), null); const t = mk(); eq(t.range(), [10, 40]); t.clearAfter(20); assert.equal(t.size, 2);
  });
  test('JSON gidiş-dönüş', () => { const t = U.Track.from(JSON.parse(JSON.stringify(mk().toJSON()))); eq(t.get(15), [5, 10]); });
});

// Kinovea doğrulama çalışmalarının KineLab tekrarı — kabul eşikleri (ayrıntı: VALIDATION.md)
const { test, describe } = require('node:test'); const assert = require('node:assert/strict');
const path = require('path'), fs = require('fs');
const K = require('./kinovea/replicate');
const near = (a, b, tol, m = '') => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} ≠ ${b} (tol ${tol})`);

describe('R0 istatistik', () => test('Shrout & Fleiss ICC değerleri', () => { const r = K.R0(); r.ours.forEach((v, i) => near(v, r.pub[i], 0.005)); }));

const csv = process.env.KINOVEA_PUIG_CSV || path.join(__dirname, 'kinovea', 'data', 'puig2019.csv');
describe('R1 Puig-Diví 2019 gerçek veri', { skip: !fs.existsSync(csv) && 'veri yok (tests/kinovea/README.md)' }, () => {
  const r = K.R1(csv);
  test('makale Tablo 1 yeniden üretilir (23/24 hücre; Obs1 60° x makalede farklı)', () => {
    let diff = 0; for (const t of r.table1) for (let i = 0; i < 4; i++) if (Math.abs(t.ours[i] - t.pub[i]) > 0.006) diff++;
    assert.ok(diff <= 2, `${diff} hücre farklı`);
  });
  test('veri setindeki kopya (Obs3 45° = 90°) bulunur', () => assert.equal(r.dupObs3, 45));
});

describe('R2 Puig-Diví düzeneği KineLab perspektif kalibrasyonuyla', () => {
  const r = K.R2({ sigPx: 0.4, reps: 30 });
  test('gürültüsüz: tüm açılarda hata < 0,001 mm (uygulama kodu Player.world)', () => { for (const ps of [90, 75, 60, 45]) { assert.ok(r[ps].ideal.ex < 1e-3 && r[ps].ideal.ey < 1e-3); assert.ok(r[ps].ideal.aMAE < 1e-6); } });
  test('gürültüyle: koordinat hatası ≤ 1,5 mm, mesafe ≤ 1,5 mm, açı ≤ 1,5° (45–90°)', () => { for (const ps of [90, 75, 60, 45]) { const p = r[ps].plane; assert.ok(p.ex < 1.5 && p.ey < 1.5 && p.dMAE < 1.5 && p.aMAE < 1.5, JSON.stringify(p)); } });
  test('eğik açıda tek çizgi kalibrasyonu büyük hata verir (perspektif gerekli)', () => assert.ok(r[45].idealLine.ey > 20 * Math.max(r[45].plane.ey, 0.1)));
});

describe('R3 uçuş süresi (Balsalobre-Fernández 2014)', () => {
  const r = K.R3();
  test('240 fps: gözlemciler arası ve referansa ICC ≥ 0,99, yanlılık < 0,3 cm', () => { assert.ok(r[240].iccInter >= 0.99 && r[240].iccRef >= 0.99); assert.ok(Math.abs(r[240].biasCm) < 0.3); });
  test('fps düştükçe uyum sınırı genişler', () => assert.ok(r[30].loaCm > r[60].loaCm && r[60].loaCm > r[120].loaCm && r[120].loaCm > r[240].loaCm));
});

describe('R4 CMJ (Pueo 2020)', () => {
  const r = K.R4({ n: 60, fpsList: [240, 60] });
  test('yer değiştirme yöntemi: |yanlılık| < 0,3 cm, ICC > 0,99', () => { for (const f of [240, 60]) { assert.ok(Math.abs(r[f].hD.bias) < 0.3); assert.ok(r[f].hD.icc > 0.99); } });
  test('hız yöntemi filtre nedeniyle olduğundan düşük ölçer (bilinen sınırlılık)', () => assert.ok(r[240].hV.bias < 0));
});

describe('R5 yürüyüş açıları', () => {
  const r = K.R5({ landmarkMm: 0, observerBiasMm: 0 });
  test('hesap eşdeğerliği: KineLab açısı = bağımsız formül', () => assert.ok(r.equivMaxDiff < 1e-9));
  test('yalnız 2B izdüşüm: kalça/diz/gövde 3B\'ye LoA < 2°', () => { for (const j of ['hip', 'knee', 'trunk']) assert.ok(r[j].loaVs3D < 2, j); });
});

describe('R6 rijit açı (Grigg 2018)', () => {
  const r = K.R6({ dist: 3 });
  test('kol ≥ 150 px: RMSE ≤ 1°, kuramsal σ ile uyumlu', () => { for (const v of Object.values(r)) { assert.ok(v.rmse < 1); near(v.rmse, v.predSd, 0.35 * v.predSd); } });
});

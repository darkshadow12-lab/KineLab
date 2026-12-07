// Test yardımcıları: tarayıcı kodunu (util.js, analysis.js) DOM olmadan Node'da yükler.
const fs = require('fs'), vm = require('vm'), path = require('path');
class FakeBlob { constructor(parts, opt) { this.parts = parts; this.type = opt && opt.type; } }
function load() {
  const ctx = { console, Math, Blob: FakeBlob, document: {}, window: {}, TextEncoder, DataView, ArrayBuffer, Uint8Array };
  vm.createContext(ctx);
  const js = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
  vm.runInContext(js('util.js') + ';this.U={butterworth,derivative,homography,applyH,solveLinear,xlsxBlob,csvBlob,zipBlob,crc32,fmtTime,fmtNum,snapFps,Track,segDist,polyDist,pointInPoly,colName,xmlEsc,escapeHtml,clamp,dist}', ctx);
  vm.runInContext(js('tools.js') + ';this.T={angleBetween,refAngle,swimIncl}', ctx);
  vm.runInContext(js('player.js') + ';this.Player=Player', ctx);
  vm.runInContext(js('analysis.js') + ';this.A={raceSummary,raceSheets,autoRate,autoStrokeWindows,meanOf,sdOf,ropeShift,ropeSplits}', ctx);
  vm.runInContext(js('validation.js') + ';this.V={lgammaV,betaInc,fCdf,fInv,tInv,tP2,normInv,linFit,pairRows,iccAll,iccLabel,blandAltman,agreement,reliability,uncTime,uncScaleRel,uncDistance,uncSpeed,uncRate,uncAngle,uncIncl,uncOutOfPlane,uncHomographyMC,residualAnalysis,homographyLS,simCamera,seededRng,gaussRng,parseColumns,reliabilityRows}', ctx);
  return { U: ctx.U, A: ctx.A, T: ctx.T, V: ctx.V, Player: ctx.Player };
}
function blobBytes(b) {
  const fl = x => x instanceof FakeBlob ? x.parts.flatMap(fl) : [Buffer.from(x.buffer ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : x)];
  return Buffer.concat(fl(b));
}
// Deterministik rastgele sayı (testler tekrarlanabilir olsun)
function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
// Bağımsız referans: ikinci derece Butterworth alçak geçiren, çift yönlü, Winter düzeltmesiz; frekans cevabı analitik
const bwMag = (f, fc) => 1 / Math.sqrt(1 + Math.pow(f / fc, 4));
const eq = (a, b) => require('node:assert/strict').equal(JSON.stringify(a), JSON.stringify(b));
module.exports = { eq, load, blobBytes, rng, bwMag, FakeBlob };

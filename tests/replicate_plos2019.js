// Puig-Diví ve ark., PLoS ONE 2019 (Kinovea geçerlik çalışması) düzeneğinin benzetimi, KineLab kalibrasyon koduyla.
// Gerçek video yok: 800x555 mm köşe dikdörtgeni ile perspektif kalibrasyonu, 25 işaret, 1280x720, kamera 5 m, f≈2538 px.
const { load, rng } = require('./helpers'); const { U } = load();
const r = rng(11); const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const f = 640 / Math.tan(Math.atan(1.26 / 5)), D = 5000, cx = 640, cy = 360;
const proj = ([X, Y], persp) => { // düzlem merkezi (400,277.5); dikey eksen etrafında (90-persp)° döndür
  const a = (90 - persp) * Math.PI / 180, x = X - 400, y = 277.5 - Y;
  const xr = x * Math.cos(a), z = D + x * Math.sin(a);
  return [cx + f * xr / z, cy - f * y / z];
};
const corners = [[0, 0], [800, 0], [800, 555], [0, 555]];
function trial(persp, sigma) {
  const pts = Array.from({ length: 25 }, () => [Math.min(790, Math.max(10, 376 + 250 * gauss())), Math.min(545, Math.max(10, 227 + 186 * gauss()))]);
  const noisy = p => { const q = proj(p, persp); return [q[0] + sigma * gauss(), q[1] + sigma * gauss()]; };
  const H = U.homography(corners.map(noisy), corners); let ex = 0, ey = 0;
  pts.forEach(p => { const m = U.applyH(H, noisy(p)); ex += Math.abs(m[0] - p[0]); ey += Math.abs(m[1] - p[1]); });
  return [ex / 25, ey / 25];
}
const paper = { 90: [1.5, 0.8], 75: [3.4, 0.6], 60: [2.5, 1.2], 45: [5.2, 1.0] }; // Tablo 1: gözlemci/deneme ortalaması (yaklaşık)
for (const sigma of [0.5, 0.75, 1.0]) {
  console.log(`\nişaretleme gürültüsü σ=${sigma} px`);
  for (const p of [90, 75, 60, 45]) {
    let sx = 0, sy = 0; const N = 400; for (let i = 0; i < N; i++) { const [a, b] = trial(p, sigma); sx += a; sy += b; }
    console.log(`${p}°  KineLab benzetimi: X ${(sx / N).toFixed(2)} mm, Y ${(sy / N).toFixed(2)} mm   | makale: X ${paper[p][0]}, Y ${paper[p][1]}`);
  }
}

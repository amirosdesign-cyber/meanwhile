// Sanity check: contrast of interface ink against the blended backdrop tone across 24 h.
global.window = global; require('../js/config.js'); require('../js/palette.js');
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const Y = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
let worst = 99, wh = 0;
for (let h = 0; h < 24; h += 0.05) {
  const p = MW.Palette.sample(h, MW.CONFIG.ink), yi = Y(p.ink.map(v => v / 255));
  const yb = 0.6 * Y(p.A) + 0.4 * Y(p.B);
  const c = (Math.max(yi, yb) + 0.05) / (Math.min(yi, yb) + 0.05);
  if (c < worst) { worst = c; wh = h; }
}
console.log('worst ink/backdrop contrast', worst.toFixed(2), 'at', wh.toFixed(2), 'h UTC');

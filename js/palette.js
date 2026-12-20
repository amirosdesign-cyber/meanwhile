/* ------------------------------------------------------------------
   PALETTE — a continuous 24-hour colour system.
   Keyframes are interpolated in OKLab with a cyclic cubic Hermite spline,
   so there are no theme switches: every hour has its own colour state.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  /* ---- colour maths ------------------------------------------------ */
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const toLin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const toSrgb = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const clamp01 = x => Math.min(1, Math.max(0, x));

  function rgbToLab([r, g, b]) {
    r = toLin(r); g = toLin(g); b = toLin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function labToRgb([L, a, b]) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
    const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
    const s = Math.pow(L - 0.0894841775 * a - 1.2914855480 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(c => clamp01(toSrgb(clamp01(c))));
  }

  /* ---- keyframes (hours UTC) --------------------------------------
     A  cool / far-from-sun tone      B  body of the sky
     C  warm / sun-side tone          deep  shadow tone for glass + night dots
     light  luminous highlight        accent  mid-tone for the ring's colour band
     halo   atmosphere strength       night  0 = day … 1 = deep night                */
  const KEYS = [
    { h: 0.0,  A: '#05071b', B: '#0b1038', C: '#2d2c6e', deep: '#02030e', light: '#d0d9f2', warm: '#3c3580', accent: '#7388d6', halo: 0.34, night: 1.00 },
    { h: 3.0,  A: '#0a0b2a', B: '#171a4e', C: '#4a3a86', deep: '#04051a', light: '#d9d3ef', warm: '#57438a', accent: '#8d83d0', halo: 0.40, night: 0.90 },
    { h: 4.9,  A: '#5a5990', B: '#a387a9', C: '#e8a79b', deep: '#3a396f', light: '#f7e3e6', warm: '#e08c8a', accent: '#c98bb0', halo: 0.65, night: 0.48 },
    { h: 6.5,  A: '#b8a8d4', B: '#dba7ba', C: '#f6c5a1', deep: '#7b6a9c', light: '#fff0e8', warm: '#f2a58e', accent: '#d98aa8', halo: 0.85, night: 0.10 },
    { h: 9.0,  A: '#9fd4d8', B: '#d3e6dc', C: '#f8e0c6', deep: '#5e9ea6', light: '#fffaf0', warm: '#f7c4a4', accent: '#4cb0ad', halo: 0.85, night: 0.00 },
    { h: 12.0, A: '#7fcfc7', B: '#bfe4d3', C: '#f8e3c6', deep: '#4a9898', light: '#ffffff', warm: '#f5b79a', accent: '#33a89f', halo: 0.75, night: 0.00 },
    { h: 15.0, A: '#8ccfc6', B: '#cfe5cf', C: '#f6dfb8', deep: '#568f8c', light: '#fffaf0', warm: '#f4bf96', accent: '#3ea99e', halo: 0.80, night: 0.00 },
    { h: 17.4, A: '#8b7fae', B: '#efb48f', C: '#f6c071', deep: '#6a5a86', light: '#fff0dc', warm: '#ee8a5c', accent: '#e08b5b', halo: 0.90, night: 0.10 },
    { h: 19.0, A: '#5f4b88', B: '#ee8a70', C: '#f3b561', deep: '#49396c', light: '#ffe6cc', warm: '#ee6f55', accent: '#e9694f', halo: 1.00, night: 0.30 },
    { h: 20.8, A: '#2a2563', B: '#76457a', C: '#cf6c7d', deep: '#14113a', light: '#f1d6e0', warm: '#c25c7c', accent: '#d9708f', halo: 0.78, night: 0.68 },
    { h: 22.3, A: '#080b2c', B: '#111850', C: '#3a3f86', deep: '#03051a', light: '#d0d9f2', warm: '#3f4690', accent: '#7f95d8', halo: 0.46, night: 0.95 },
  ];
  const COLOR_FIELDS = ['A', 'B', 'C', 'deep', 'light', 'accent', 'warm'];
  const SCALARS = ['halo', 'night'];
  const vec = k => {
    const v = [];
    COLOR_FIELDS.forEach(f => v.push(...rgbToLab(hex(k[f]))));
    SCALARS.forEach(f => v.push(k[f]));
    return v;
  };
  const V = KEYS.map(vec), T = KEYS.map(k => k.h), N = KEYS.length;

  /* ---- cyclic Hermite interpolation ------------------------------ */
  function sampleVector(hour) {
    const t = ((hour % 24) + 24) % 24;
    let i = N - 1;
    for (let k = 0; k < N; k++) if (T[k] <= t) i = k;
    const at = j => {                       // unwrapped time / vector at cyclic index j relative to i
      const idx = ((j % N) + N) % N;
      const wraps = Math.floor(j / N);
      return [T[idx] + 24 * wraps, V[idx]];
    };
    const [tm, pm] = at(i - 1), [t0, p0] = at(i), [t1, p1] = at(i + 1), [t2, p2] = at(i + 2);
    const tt = t < t0 ? t + 24 : t;         // if t is before the first key, we are in the wrap segment
    const dt = t1 - t0, u = (tt - t0) / dt;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return p0.map((_, c) => {
      const m0 = (p1[c] - pm[c]) / (t1 - tm), m1 = (p2[c] - p0[c]) / (t2 - t0);
      return h00 * p0[c] + h10 * dt * m0 + h01 * p1[c] + h11 * dt * m1;
    });
  }

  const lumY = c => { const l = c.map(toLin); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const contrast = (a, b) => { const x = lumY(a), y = lumY(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  function sample(hour, inkCfg) {
    const v = sampleVector(hour);
    const out = {}, labs = {};
    COLOR_FIELDS.forEach((f, i) => { labs[f] = v.slice(i * 3, i * 3 + 3); out[f] = labToRgb(labs[f]); });
    const o = COLOR_FIELDS.length * 3;
    out.halo = clamp01(v[o]); out.night = clamp01(v[o + 1]);
    // Interface ink: whichever of the dark / light inks reads best on the backdrop tones where type sits
    // (A and B). The switch happens exactly where both choices are equally legible, over a very narrow window.
    const rgbInk = c => c.map(v => v / 255);
    const dark = rgbInk(inkCfg.dark), light = rgbInk(inkCfg.light);
    const yBg = 0.6 * lumY(out.A) + 0.4 * lumY(out.B);          // type mostly sits on the cool/far side
    const cr = c => { const y = lumY(c); return (Math.max(y, yBg) + 0.05) / (Math.min(y, yBg) + 0.05); };
    const cD = cr(dark), cL = cr(light);
    const t = smooth(-inkCfg.blend, inkCfg.blend, cD - cL);
    out.lum = 0.4 * labs.A[0] + 0.4 * labs.B[0] + 0.2 * labs.C[0];
    out.ink = inkCfg.light.map((c, i) => Math.round(c + (inkCfg.dark[i] - c) * t));
    return out;
  }

  MW.Palette = { sample, KEYS, labToRgb, rgbToLab, hex };
  if (typeof module !== 'undefined') module.exports = MW;
})(window.MW);

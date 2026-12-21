/* ------------------------------------------------------------------
   SKETCH — p5 glue: frame loop, camera, layout, wiring of all modules.
------------------------------------------------------------------- */
let mw = {};

function setup() {
  const C = MW.CONFIG;
  // Reduced motion: no autoplay, no idle drift, no floating, near-instant re-composition.
  MW.reducedMotion = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || new URLSearchParams(location.search).has('reduce');   // ?reduce=1 previews it
  if (MW.reducedMotion) {
    C.time.startPlaying = false; C.view.idleSpeed = 0; C.background.drift = 0; C.globe.bobAmplitude = 0;
    C.explore.transition = 0.6; C.explore.glideEase = 6;
  }
  const cnv = createCanvas(windowWidth, windowHeight, WEBGL);
  cnv.parent('stage');
  pixelDensity(Math.min(window.devicePixelRatio || 1, 2));
  noStroke();

  const q = new URLSearchParams(location.search);        // ?t=14.5 starts paused at that UTC hour (handy for stills)
  const start = q.has('t') ? parseFloat(q.get('t')) : MW.Time.nowUTCHours();
  mw.clock = new MW.Time.SimClock(C.time, start);
  if (q.has('t')) mw.clock.playing = false;
  else { mw.clock.playing = false; mw.clock.live = true; }          // the real UTC moment is the point of departure; it keeps pace with the real clock
  if (q.has('play')) { mw.clock.playing = q.get('play') === '1'; mw.clock.live = !mw.clock.playing && !q.has('t'); }

  mw.view = new MW.ViewController(C.view, C.globe);
  if (q.has('lon')) mw.view.yaw = -parseFloat(q.get('lon')) * Math.PI / 180;
  if (q.has('tilt')) mw.view.tilt = parseFloat(q.get('tilt'));
  if (q.has('zoom')) mw.view.zoom = mw.view.zoomTarget = parseFloat(q.get('zoom'));
  if (q.has('idle')) C.view.idleSpeed = parseFloat(q.get('idle'));
  mw.view.attach(cnv.elt);
  cnv.elt.style.cursor = 'grab';

  mw.ui = new MW.RingUI(mw.clock, C, mw.view);
  mw.renderer = new MW.GlobeRenderer(C.globe, C.background);
  mw.palH = start + C.view.initialLon / 15;
  mw.explorer = new MW.Explorer(mw);
  mw.radio = MW.RadioEmbed.wanted() ? new MW.RadioEmbed() : new MW.Radio();   // public site: the provider's embed; localhost: direct streams
  mw.togglePlay = () => mw.explorer.toggle();
  mw.pausePlayback = () => mw.explorer.pause();
  mw.view.onManual = () => mw.pausePlayback();           // rotating the globe by hand takes over from playback
  mw.isPlaying = () => (mw.explorer.active ? mw.explorer.tour : mw.clock.playing);
  mw.lastE = -1;
  MW.Corpus.load('data/corpus.json').then(c => { mw.corpus = c; mw.explorer.init(c); mw.explorer.layout(); })
    .catch(err => console.warn('Corpus not loaded (serve the folder over http, see README):', err));
  layout();
  window.MW.app = mw;                                    // handy for console experiments
}

function layout() {
  const C = MW.CONFIG;
  mw.ringR = C.ring.radiusFrac * Math.min(width, height);
  mw.baseGlobePx = mw.ringR * C.globe.ringFill;
  mw.lastE = -1;                                         // force the ring to re-lay out in draw()
  if (mw.explorer) mw.explorer.layout();
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); layout(); }

function draw() {
  const C = MW.CONFIG;
  const dt = Math.min(deltaTime / 1000, 0.05);
  const t = millis() / 1000;

  // --- state ---
  mw.clock.update(dt);
  mw.explorer.tick(dt);
  mw.radio.update(dt);
  // Composition: with a city selected, globe + ring glide left and shrink to make room for the photograph.
  const E = mw.explorer.e, S = (1 + (C.explore.compScale - 1) * E) * (1 - 0.2 * mw.explorer.dip);
  const gcx = width * mw.explorer.cxFrac, gcy = height / 2 + mw.explorer.cyOff;
  const ck = E + ':' + gcx.toFixed(2) + ':' + gcy.toFixed(2) + ':' + S.toFixed(3);
  if (ck !== mw.lastE) { mw.ui.layout(width, height, mw.ringR * S, gcx, gcy); mw.lastE = ck; }
  const globePx = mw.baseGlobePx * mw.view.zoom * S;
  mw.view.globePx = globePx;
  mw.view.update(dt);
  // Atmosphere follows *solar* conditions: the selected city's, or the centre of the visible hemisphere.
  // Rotating changes only this colour; the simulated UTC time is never touched.
  const solar = mw.explorer.solarHour(mw.clock.utc, mw.view);
  mw.palH += Math.atan2(Math.sin((solar - mw.palH) * Math.PI / 12), Math.cos((solar - mw.palH) * Math.PI / 12)) * 12 / Math.PI * (1 - Math.exp(-dt * C.explore.paletteLag));
  const pal = MW.Palette.sample(((mw.palH % 24) + 24) % 24, C.ink);

  // --- derived frame data (sun lives in the Earth frame; only the screen-space glow uses the view) ---
  const sunDir = MW.Time.sunDirection(mw.clock.utc);
  const sunView = MW.Time.toView(sunDir, mw.view.yaw, mw.view.tilt);
  const bob = Math.sin(t * C.globe.bobSpeed);
  const bobWorld = bob * C.globe.bobAmplitude;
  const f = {
    pal, sunDir, sunView, t, bob,
    yaw: mw.view.yaw, tilt: mw.view.tilt,
    w: width, h: height, pd: pixelDensity(), pxW: width * pixelDensity(), pxH: height * pixelDensity(),
    cx: gcx, cy: gcy - bobWorld * globePx, oy: mw.explorer.cyOff, globePx, bobWorld,
  };

  // --- camera: distance chosen so the globe's silhouette is exactly globePx wide ---
  const fov = C.globe.fov, tanHalf = Math.tan(fov / 2);
  const D = 1 / Math.sin(Math.atan(globePx * tanHalf / (height / 2)));
  // lens-shifted frustum: the globe keeps its exact (circular) geometry while its centre sits at gcx
  const near = D * 0.2, far = D * 3, top = near * tanHalf, W = 2 * top * width / height, sx = gcx / width, sy = gcy / height;
  frustum(-W * sx, W * (1 - sx), -2 * top * (1 - sy), 2 * top * sy, near, far);
  camera(0, 0, D, 0, 0, 0, 0, 1, 0);

  // --- render ---
  const gl = drawingContext;
  gl.disable(gl.DEPTH_TEST);
  mw.renderer.drawBackdrop(f);
  mw.renderer.drawGlobe(f);

  // --- interface ---
  mw.ui.update(pal);
  f.D = D; mw.explorer.render(f);
}

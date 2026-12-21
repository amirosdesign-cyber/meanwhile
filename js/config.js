/* ------------------------------------------------------------------
   MEANWHILE — visual & interaction parameters
   Everything you are likely to want to tweak lives here.
------------------------------------------------------------------- */
window.MW = window.MW || {};

MW.CONFIG = {
  // Simulated date: fixed equinox (sun declination = 0, day/night boundary passes through both poles)
  equinoxLabel: 'Equinox · 20 March',

  time: {
    startPlaying: true,
    playSpeed: 0.1,       // simulated hours per real second: 1 hour / 10 seconds (frame-rate independent: scaled by dt)
    scrubEase: 9,         // higher = snappier following of the ring knob
  },

  ring: {
    radiusFrac: 0.405,     // ring radius as a fraction of the shorter viewport side
    hitWidth: 54,         // px — grabbable band around the ring
    bandWidth: 2.4,       // px — width of the 24-hour colour band
  },

  globe: {
    ringFill: 0.80,       // default globe radius as a fraction of the ring radius
    zoomMin: 0.58,
    zoomMax: 1.5,
    fov: 0.46,            // vertical field of view, radians
    dotSize: 0.64,        // dot diameter as a fraction of lattice spacing
    bobAmplitude: 0.016,  // floating motion, in globe radii
    bobSpeed: 0.5,        // radians per second
    nightDotAlpha: 0.92,  // opacity of dots on the shadowed side (kept clearly visible at every hour)
    backDotAlpha: 0.055,  // opacity of dots seen through the glass (far hemisphere)
    terminator: [-0.07, 0.19], // smoothstep range of the day/night transition (cos of sun angle)
    cityLights: 1.0,      // strength of the stylized night-side city lights (0 = off)
  },

  view: {
    initialLon: -22,      // longitude facing the viewer at start (degrees)
    initialTilt: 0.30,    // radians the north pole leans toward the viewer
    restTilt: 0.30,       // tilt the camera drifts back to while idle
    tiltLimit: 1.22,      // radians
    dragGain: 1.0,        // 1 = surface under the pointer follows the pointer
    friction: 2.6,        // inertia decay per second (higher = stops sooner)
    idleDelay: 3.0,
    rockYaw: 0.262,       // radians (±15°): rocking about the selected city while a destination is open
    rockTilt: 0.03,       // radians: faint vertical nod
    rockPeriod: 12,       // seconds per cycle
    rockDelay: 3.0,       // seconds of stillness before the rocking resumes       // seconds of stillness before idle rotation fades in
    idleSpeed: 0.157,     // radians per second: one revolution in 40 s
    wheelZoom: 0.0016,
  },

  background: {
    grain: 0.032,         // film-grain / dithering amount
    halo: 1.0,            // atmospheric glow around the globe
    floor: 0.5,           // luminous pool of light beneath the globe
    drift: 1.0,           // speed of the slow colour drift
  },

  explore: {
    transition: 1.7,      // seconds, globe re-composition when a city is selected / closed
    compX: 0.285,         // globe centre (fraction of width) while a city is selected
    compScale: 0.8,       // globe + ring scale while a city is selected
    faceOffset: 0.62,     // radians: how far right of the globe's centre the selected city is turned
    dwellMin: 5,          // one photograph every 5 seconds while a city is playing
    dwellMax: 5,
    glideEase: 1.7, sideHysteresis: 0.25, sideMove: 2.3,       // how slowly the clock glides to a photograph's capture time (higher = quicker)
    paletteLag: 2.2,      // how quickly the atmosphere follows solar conditions (1/s; lower = slower)
  },

  ink: {                  // interface ink; chosen per-frame for best contrast on the backdrop
    dark:  [22, 26, 54],
    light: [253, 248, 238],
    blend: 0.10,          // contrast-ratio window over which the ink flips (small = crisp switch)
  },
};

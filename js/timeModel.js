/* ------------------------------------------------------------------
   TIME MODEL — pure functions + a small controller. No rendering here.
   Earth-fixed frame (p5 axes, y down):  lon/lat → (cos lat·sin lon, −sin lat, cos lat·cos lon)
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const RAD = Math.PI / 180;
  const wrap24 = h => ((h % 24) + 24) % 24;

  // Equinox model: declination 0, equation of time ignored.
  // At 12:00 UTC the sun is overhead at longitude 0; it moves west 15° per hour.
  function subsolarLongitude(hoursUTC) { return -(hoursUTC - 12) * 15; }   // degrees

  // Unit vector toward the sun in the Earth-fixed frame.
  function sunDirection(hoursUTC) {
    const lon = subsolarLongitude(hoursUTC) * RAD;
    return [Math.sin(lon), 0, Math.cos(lon)];
  }

  function lonLatToVec(lonDeg, latDeg) {
    const lon = lonDeg * RAD, lat = latDeg * RAD;
    return [Math.cos(lat) * Math.sin(lon), -Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  }

  // Same rotation order as the renderer: rotateX(-tilt) after rotateY(yaw).
  // Used only for screen-space things (background glow); the globe shader works in Earth space.
  function toView(v, yaw, tilt) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x = v[0] * cy + v[2] * sy, z = -v[0] * sy + v[2] * cy, y = v[1];
    const p = -tilt, cp = Math.cos(p), sp = Math.sin(p);
    return [x, y * cp - z * sp, y * sp + z * cp];
  }

  function nowUTCHours() {
    const d = new Date();
    return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 + d.getUTCMilliseconds() / 3.6e6;
  }

  function fmtHM(h) {
    const t = wrap24(h);
    const tot = Math.floor(t * 60 + 1e-6) % 1440, hh = Math.floor(tot / 60), mm = tot % 60;   // whole minutes: never "08:60"
    return [String(hh).padStart(2, '0'), String(mm).padStart(2, '0')];
  }

  // Simulated clock: `hours` (displayed, unwrapped) eases toward `target`.
  class SimClock {
    constructor(cfg, startHours) {
      this.cfg = cfg;
      this.hours = startHours;
      this.target = startHours;
      this.playing = cfg.startPlaying;
      this.scrubbing = false;
      this.live = false;                // true: the clock simply follows the real UTC time (1 s per second) until the visitor moves it
      this.ease = cfg.scrubEase;
    }
    update(dt) {
      if (this.scrubbing) this.live = false;
      if (this.live && !this.playing) this.target += dt / 3600;
      else if (this.playing && !this.scrubbing) this.target += this.cfg.playSpeed * dt;
      this.hours += (this.target - this.hours) * (1 - Math.exp(-dt * this.ease));
    }
    get utc() { return wrap24(this.hours); }
    // Move the target to the given clock time via the shortest path around the 24 h circle.
    setClockTime(h, immediate) {
      this.live = false;
      this.ease = this.cfg.scrubEase;
      const k = Math.round((this.target - h) / 24);
      this.target = h + 24 * k;
      if (immediate) this.hours = this.target;
    }
    // Slow, visible glide to a clock time (the daylight edge sweeps across the globe).
    // forward=true always runs later in time; otherwise the shortest way round.
    glideTo(h, forward, ease) {
      this.live = false;
      this.ease = ease;
      if (forward) { const d = (((h - this.target) % 24) + 24) % 24; this.target += d; }
      else { const k = Math.round((this.target - h) / 24); this.target = h + 24 * k; }
    }
    nudge(dh) { this.live = false; this.target += dh; }
    toggle() { this.live = false; this.playing = !this.playing; }
    // Return to the real current moment and follow it again.
    sync() { this.setClockTime(MW.Time.nowUTCHours()); this.live = true; }
  }

  MW.Time = { wrap24, subsolarLongitude, sunDirection, lonLatToVec, toView, nowUTCHours, fmtHM, SimClock };
})(window.MW);

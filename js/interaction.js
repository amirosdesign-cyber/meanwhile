/* ------------------------------------------------------------------
   VIEW CONTROLLER — drag-to-rotate with inertia, wheel / pinch zoom, idle drift.
   Owns only the *viewing angle*; it never touches simulated time.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  class ViewController {
    constructor(cfgView, cfgGlobe) {
      this.cfg = cfgView; this.gcfg = cfgGlobe;
      this.yaw = -cfgView.initialLon * Math.PI / 180;   // yaw = −(longitude facing the viewer)
      this.tilt = cfgView.initialTilt;
      this.vYaw = 0; this.vTilt = 0;
      this.zoom = 1; this.zoomTarget = 1;
      this.dragging = false;
      this.idleWeight = 0;
      this.lastInput = performance.now() / 1000;
      this.pointers = new Map();
      this.globePx = 300;      // set every frame by the sketch (used for drag gain)
      this.interacted = false;
      this.focus = null;       // {yaw,tilt,zoom}: when set, the camera glides there and user input is ignored
      this.focusSettled = false;
      this.rockOK = false; this.rockVec = null; this.hoverAny = false;   // set by the explorer while a destination is open
      this.rs = 0; this.phase = 0; this.rockYaw = 0; this.rockTilt = 0;  // gentle rocking around the selected city
      this.hoverHold = false;  // true while a destination marker is hovered
      this.holdIdle = false;   // true while a city is selected: the globe stays where the user left it
    }

    attach(el) {
      el.style.touchAction = 'none';
      el.addEventListener('pointerdown', e => this.down(e, el));
      el.addEventListener('pointermove', e => this.move(e));
      const up = e => this.up(e, el);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      window.addEventListener('wheel', e => this.wheel(e), { passive: false });
    }

    touch() { this.lastInput = performance.now() / 1000; this.interacted = true; }

    down(e, el) {
      if (this.focus) return;
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
      this.dragging = true; this.vYaw = this.vTilt = 0; this.touch();
      this.dragDist = 0; this.dragPaused = false;
      el.style.cursor = 'grabbing';
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch0 = Math.hypot(a.x - b.x, a.y - b.y); this.pinchZoom0 = this.zoomTarget;
      }
    }

    move(e) {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      const dtEv = Math.max((e.timeStamp - p.t) / 1000, 0.008);
      p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
      this.touch();
      if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch0 > 0) this.zoomTarget = clamp(this.pinchZoom0 * d / this.pinch0, this.gcfg.zoomMin, this.gcfg.zoomMax);
        return;
      }
      this.dragDist = (this.dragDist || 0) + Math.abs(dx) + Math.abs(dy);
      if (!this.dragPaused && this.dragDist > 6) { this.dragPaused = true; if (this.onManual) this.onManual(); }   // a real drag, not a click
      const g = this.cfg.dragGain / this.globePx;     // radians per pixel: surface follows the pointer
      this.yaw += dx * g;
      this.tilt += dy * g;
      // exponentially smoothed release velocity
      const k = 0.55;
      this.vYaw = this.vYaw * (1 - k) + (dx * g / dtEv) * k;
      this.vTilt = this.vTilt * (1 - k) + (dy * g / dtEv) * k;
      const vmax = 6;                                  // rad/s cap: a hard flick glides, it doesn't spin forever
      this.vYaw = Math.max(-vmax, Math.min(vmax, this.vYaw)); this.vTilt = Math.max(-vmax, Math.min(vmax, this.vTilt));
      this.lastMoveT = performance.now();
    }

    up(e, el) {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) {
        this.dragging = false; el.style.cursor = 'grab';
        if (performance.now() - (this.lastMoveT || 0) > 90) this.vYaw = this.vTilt = 0;  // held still before release
      } else this.pinch0 = 0;
      this.touch();
    }

    wheel(e) {
      if (this.focus) { e.preventDefault(); return; }
      if (e.target.closest && e.target.closest('button')) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const k = this.cfg.wheelZoom * (e.ctrlKey ? 3 : 1);
      this.zoomTarget = clamp(this.zoomTarget * Math.exp(-e.deltaY * unit * k), this.gcfg.zoomMin, this.gcfg.zoomMax);
      this.touch();
    }

    // While a destination is open the globe rocks about the selected city: ±15° of yaw over a 12 s cycle with a faint
    // nodding tilt. It slows to a stop while a marker is hovered, stands down for the user's own movement and resumes
    // around wherever they left the globe after 3 s. The motion is applied as increments, so it never fights the
    // camera: whatever angle the user (or the explorer) sets is the new centre of the rocking.
    rock(dt, now) {
      const c = this.cfg, amp = MW.reducedMotion ? 0 : c.rockYaw;
      let show = false;
      if (this.rockOK && this.rockVec && amp > 0) {
        const z = MW.Time.toView(this.rockVec, this.yaw, this.tilt)[2];
        show = z > 0.5;                                              // only while the selected city is comfortably in view
      }
      if (!show || now - this.lastInput < 0.12) { this.rockYaw = this.rockTilt = 0; this.phase = 0; if (!show) this.rs = 0; }
      const go = show && !this.dragging && !this.hoverAny && now - this.lastInput > c.rockDelay;
      this.rs += ((go ? 1 : 0) - this.rs) * (1 - Math.exp(-dt * (go ? 0.9 : 2.6)));
      this.phase = (this.phase + dt * 2 * Math.PI / c.rockPeriod * this.rs) % (2 * Math.PI);
      if (!show) return;
      const ny = amp * Math.sin(this.phase), nt = c.rockTilt * Math.sin(2 * this.phase);
      this.yaw += ny - this.rockYaw; this.tilt += nt - this.rockTilt;
      this.rockYaw = ny; this.rockTilt = nt;
    }

    update(dt) {
      const c = this.cfg;
      if (this.focus) {                                   // guided glide (global ⇄ local)
        const k = 1 - Math.exp(-dt * 2.3), f = this.focus;
        const dy = Math.atan2(Math.sin(f.yaw - this.yaw), Math.cos(f.yaw - this.yaw));
        this.yaw += dy * k; this.tilt += (f.tilt - this.tilt) * k; this.zoom += (f.zoom - this.zoom) * k;
        this.zoomTarget = this.zoom; this.vYaw = this.vTilt = 0;
        this.focusSettled = Math.abs(dy) + Math.abs(f.tilt - this.tilt) + Math.abs(f.zoom - this.zoom) < 0.01;
        return;
      }
      const now = performance.now() / 1000;
      if (!this.dragging) {
        this.yaw += this.vYaw * dt; this.tilt += this.vTilt * dt;
        const damp = Math.exp(-dt * c.friction);
        this.vYaw *= damp; this.vTilt *= damp;
      }
      // idle drift fades in after a pause and out immediately on touch
      // (a hovered marker eases the spin to a stop; leaving it eases it back)
      const idle = !this.holdIdle && !this.dragging && !this.hoverHold && now - this.lastInput > c.idleDelay;
      this.idleWeight += ((idle ? 1 : 0) - this.idleWeight) * (1 - Math.exp(-dt * (idle ? 0.8 : this.hoverHold ? 2.6 : 6)));
      this.yaw += c.idleSpeed * this.idleWeight * dt;
      this.tilt += (c.restTilt - this.tilt) * (1 - Math.exp(-dt * 0.25)) * this.idleWeight;
      this.rock(dt, now);
      // soft pitch limit
      const lim = c.tiltLimit;
      if (Math.abs(this.tilt) > lim) {
        this.tilt += (Math.sign(this.tilt) * lim - this.tilt) * (1 - Math.exp(-dt * 14));
        if (Math.sign(this.vTilt) === Math.sign(this.tilt)) this.vTilt = 0;
      }
      this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt * 7));
    }
  }

  MW.ViewController = ViewController;
})(window.MW);

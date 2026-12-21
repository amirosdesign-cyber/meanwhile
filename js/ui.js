/* ------------------------------------------------------------------
   INTERFACE — the circular 24-hour ring, time read-out and play control.
   12:00 UTC sits at the top (the sun at its highest), 00:00 at the bottom.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs = {}, parent) => {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const rad = h => (h - 12) / 24 * Math.PI * 2;                    // hour → angle from top, clockwise
  const pt = (cx, cy, r, h) => [cx + r * Math.sin(rad(h)), cy - r * Math.cos(rad(h))];
  const rgbCss = c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;

  class RingUI {
    constructor(clock, cfg, view) {
      this.clock = clock; this.cfg = cfg; this.view = view;
      this.svg = document.getElementById('ring');
      this.root = document.documentElement;
      this.m = { cx: 0, cy: 0, R: 100 };
      this.digits = {};
      this.lastMinute = -1;
      this.build();
      this.bindControls();
    }

    build() {
      const s = this.svg;
      s.innerHTML = '';
      this.gBand = el('g', { style: 'display:none' }, s);
      this.gTicks = el('g', { class: 'ticks' }, s);
      this.gLabels = el('g', { class: 'labels' }, s);
      this.hit = el('circle', { class: 'hit', fill: 'none', stroke: 'transparent' }, s);
      this.gPhotos = el('g', { class: 'photos' }, s);
      this.photos = [];
      this.gKnob = el('g', { class: 'knob' }, s);
      this.arc = el('path', { class: 'arc' }, s);
      this.gnomon = el('line', { class: 'gnomon' }, this.gKnob);
      this.knobHalo = el('circle', { class: 'halo', r: 13 }, this.gKnob);
      this.knobDot = el('circle', { class: 'dot', r: 6 }, this.gKnob);
      this.segs = [];
      for (let i = 0; i < 96; i++) this.segs.push(el('path', { fill: 'none', 'stroke-linecap': 'butt' }, this.gBand));
      this.segColors = this.segs.map((_, i) => rgbCss(MW.Palette.sample(i / 4 + 0.125, this.cfg.ink).accent));
      this.segs.forEach((p, i) => p.setAttribute('stroke', this.segColors[i]));
      this.labelEls = [0, 6, 12, 18].map(h => {
        const t = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, this.gLabels);
        t.textContent = String(h).padStart(2, '0');
        return { h, t };
      });
      this.tickEls = [];
      for (let h = 0; h < 24; h++) this.tickEls.push({ h, l: el('line', { class: h % 6 === 0 ? 'major' : h % 3 === 0 ? 'mid' : 'minor' }, this.gTicks) });
      this.hairline = el('circle', { class: 'hairline', fill: 'none' }, this.gTicks);
      this.bindRing();
    }

    layout(w, h, R, cx = w / 2, cy = h / 2) {
      this.m = { cx, cy, R };
      this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      this.svg.setAttribute('width', w); this.svg.setAttribute('height', h);
      this.hit.setAttribute('cx', cx); this.hit.setAttribute('cy', cy); this.hit.setAttribute('r', R);
      this.hit.setAttribute('stroke-width', this.cfg.ring.hitWidth);
      this.hairline.setAttribute('cx', cx); this.hairline.setAttribute('cy', cy); this.hairline.setAttribute('r', R - 3);
      const bw = this.cfg.ring.bandWidth;
      this.segs.forEach((p, i) => {
        const h0 = i / 4 - 0.02, h1 = (i + 1) / 4 + 0.02;
        const [x0, y0] = pt(cx, cy, R, h0), [x1, y1] = pt(cx, cy, R, h1);
        p.setAttribute('d', `M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}`);
        p.setAttribute('stroke-width', bw);
      });
      this.tickEls.forEach(({ h, l }) => {
        const len = h % 6 === 0 ? 17 : h % 3 === 0 ? 11 : 6;
        const [x0, y0] = pt(cx, cy, R - 7, h), [x1, y1] = pt(cx, cy, R - 7 - len, h);
        l.setAttribute('x1', x0); l.setAttribute('y1', y0); l.setAttribute('x2', x1); l.setAttribute('y2', y1);
      });
      this.labelEls.forEach(({ h, t }) => {
        const [x, y] = pt(cx, cy, R + 27, h);
        t.setAttribute('x', x); t.setAttribute('y', y);
      });
      this.positionPhotos();
      this.positionKnob(true);
    }


    /* ---- photographs of the selected city, as quiet points on the ring (UTC hour of each capture) ---- */
    setPhotos(list, onPick) {
      this.gPhotos.innerHTML = ''; this.photos = [];
      (list || []).forEach(p => {
        const g = el('g', { class: 'photo' }, this.gPhotos);
        g.style.pointerEvents = 'all'; g.style.cursor = 'pointer';
        el('circle', { r: 13, fill: 'transparent' }, g);
        el('circle', { r: 3.6, class: 'pd' }, g);
        const t = el('title', {}, g); t.textContent = p.label;
        g.addEventListener('pointerdown', e => e.stopPropagation());
        g.addEventListener('click', e => { e.stopPropagation(); onPick(p.rec); this.view.touch(); });
        this.photos.push({ g, hour: p.hour, id: p.rec.id });
      });
      this.positionPhotos();
    }
    setActivePhoto(id) { this.photos.forEach(p => p.g.classList.toggle('on', p.id === id)); }
    positionPhotos() {
      const { cx, cy, R } = this.m;
      this.photos.forEach(p => { const [x, y] = pt(cx, cy, R - 3, p.hour); p.g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`); });
    }

    positionKnob() {
      const { cx, cy, R } = this.m;
      const h = this.clock.utc;
      const [x, y] = pt(cx, cy, R, h);
      const [gx, gy] = pt(cx, cy, R - 20, h);
      const [ax, ay] = pt(cx, cy, R, h - 0.9), [bx, by] = pt(cx, cy, R, h + 0.9);
      this.arc.setAttribute('d', `M${ax.toFixed(2)},${ay.toFixed(2)} A${R},${R} 0 0 1 ${bx.toFixed(2)},${by.toFixed(2)}`);
      this.gKnob.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      this.gnomon.setAttribute('x1', 0); this.gnomon.setAttribute('y1', 0);
      this.gnomon.setAttribute('x2', (gx - x).toFixed(2)); this.gnomon.setAttribute('y2', (gy - y).toFixed(2));
    }

    /* ---- interaction: scrubbing the ring ---- */
    bindRing() {
      const h2 = e => {
        const { cx, cy } = this.m;
        const a = Math.atan2(e.clientX - cx, -(e.clientY - cy));      // from top, clockwise
        return 12 + a / (Math.PI * 2) * 24;
      };
      this.hit.style.pointerEvents = 'stroke';
      this.hit.addEventListener('pointerdown', e => {
        this.hit.setPointerCapture(e.pointerId);
        this.clock.scrubbing = true; this.svg.classList.add('scrubbing');
        if (MW.app && MW.app.pausePlayback) MW.app.pausePlayback();         // scrubbing is an explicit take-over
        this.clock.setClockTime(((h2(e) % 24) + 24) % 24);
        this.view.touch();
      });
      this.hit.addEventListener('pointermove', e => {
        if (!this.clock.scrubbing) return;
        this.clock.setClockTime(((h2(e) % 24) + 24) % 24); this.view.touch();
      });
      const end = () => { this.view.touch(); this.clock.scrubbing = false; this.svg.classList.remove('scrubbing'); };
      this.hit.addEventListener('pointerup', end);
      this.hit.addEventListener('pointercancel', end);
      this.hit.addEventListener('pointerenter', () => this.svg.classList.add('hover'));
      this.hit.addEventListener('pointerleave', () => this.svg.classList.remove('hover'));
    }

    /* ---- play / sync / keyboard ---- */
    bindControls() {
      this.playBtns = [...document.querySelectorAll('.playctl')]; this.speeds = [...document.querySelectorAll('.speed')];
      this.playBtns.forEach(b => b.addEventListener('click', () => { this.toggle(); this.view.touch(); }));
      this.syncBtn = document.getElementById('sync');
      this.syncBtn.addEventListener('click', () => (MW.app && MW.app.explorer ? MW.app.explorer.syncNow() : this.clock.sync()));
      window.addEventListener('keydown', e => {
        const local = document.body.classList.contains('city-mode');
        if (e.code === 'Space') { e.preventDefault(); this.toggle(); }
        else if (!local && e.code === 'ArrowRight') this.clock.nudge(0.25);
        else if (!local && e.code === 'ArrowLeft') this.clock.nudge(-0.25);
        else return;
        this.view.touch();
      });
      this.hmEl = document.getElementById('hm');
      this.nowEl = document.getElementById('now');
      this.hmEl.innerHTML = '<span class="d"></span><span class="d"></span><span class="c">:</span><span class="d"></span><span class="d"></span>';
      this.digitEls = this.hmEl.querySelectorAll('.d');
    }

    toggle() { (MW.app && MW.app.togglePlay) ? MW.app.togglePlay() : this.clock.toggle(); }

    /* ---- per-frame ---- */
    update(pal) {
      const ink = pal.ink.join(',');
      const st = this.root.style;
      st.setProperty('--ink', ink);
      st.setProperty('--ink-inv', (pal.ink[0] + pal.ink[1] + pal.ink[2] < 400 ? '253,248,238' : '22,26,54'));
      st.setProperty('--deep', pal.deep.map(v => Math.round(v * 255 * 0.42)).join(','));
      st.setProperty('--accent', rgbCss(pal.accent));
      this.positionKnob();
      this.svg.classList.toggle('playing', this.clock.playing);

      const [hh, mm] = MW.Time.fmtHM(this.clock.utc);
      const minute = hh + mm;
      if (minute !== this.lastMinute) {
        this.lastMinute = minute;
        [hh[0], hh[1], mm[0], mm[1]].forEach((c, i) => { this.digitEls[i].textContent = c; });
      }
      const playing = (MW.app && MW.app.isPlaying) ? MW.app.isPlaying() : this.clock.playing;
      if (playing !== this.wasPlaying) {
        this.wasPlaying = playing;
        this.playBtns.forEach(b => { b.classList.toggle('is-playing', playing); b.setAttribute('aria-label', playing ? 'Pause' : 'Play'); b.querySelector('.pl').textContent = playing ? 'Pause' : 'Play'; });
      }
      const local = document.body.classList.contains('city-mode');     // the rhythm changes with the view
      if (local !== this.wasLocal) { this.wasLocal = local; this.speeds.forEach(e => { e.textContent = local ? '5 seconds / photograph' : '1 hour / 10 seconds'; }); }

      // actual time — kept visibly separate from the simulated one
      const nowH = MW.Time.nowUTCHours();
      const [nh, nm] = MW.Time.fmtHM(nowH);
      const d = new Date(), pad = n => String(n).padStart(2, '0');
      const txt = `${nh}:${nm} UTC · ${pad(d.getHours())}:${pad(d.getMinutes())} local`;
      if (txt !== this.lastNow) { this.lastNow = txt; this.nowEl.textContent = txt; this.nowEl.title = (Intl.DateTimeFormat().resolvedOptions().timeZone || '') + ' (this browser)'; }
      document.body.classList.toggle('touched', this.view.interacted);
    }
  }

  MW.RingUI = RingUI;
})(window.MW);

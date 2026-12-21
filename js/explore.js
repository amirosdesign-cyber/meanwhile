/* ------------------------------------------------------------------
   EXPLORER — one continuous space. The globe is always there; selecting a city
   re-composes it (globe + ring glide left and shrink) and opens a window onto a
   real photograph beside it, tied to the city's marker by a hairline.

     moment : hold the simulated UTC instant; local clocks differ per city.
     hour   : hold the local hour; the world's instant (UTC) shifts per city.

   With no city selected Play runs global time. With a city selected Play walks
   through that city's photographs, gliding the clock (and so the light) to each
   capture hour.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = t => t * t * (3 - 2 * t);
  const $ = id => document.getElementById(id);
  const Z = () => MW.Zones;
  const NS = 'http://www.w3.org/2000/svg';

  class Explorer {
    constructor(app) {
      this.app = app;
      this.raw = 0; this.target = 0; this.e = 0;     // composition progress: 0 globe alone … 1 globe + photograph
      this.city = null; this.mode = 'moment';
      this.hover = null; this.markers = [];
      this.rec = null; this.forced = null;           // displayed photograph / one chosen explicitly (tour, ring point)
      this.tour = false; this.dwell = 0; this.loading = false;
      this.savedPlaying = false; this.lastKey = ''; this.front = null;
      this.side = 1; this.sx = 1;                    // which side the globe sits on (+1 left, −1 right), and its eased position
      this.pending = null;                           // a city change in flight: {city, side}
      this.tx = null;                                // a temporal re-composition in flight (same city, noon/midnight crossed)
      this.cyOff = 0; this.dip = 0; this.pdx = 0; this.pdy = 0;   // globe vertical offset (px), its recession (0..1), panel offset (px)
      this.open = false; this.rev = 0;               // photograph panel wanted open / how far it has emerged from its marker
      this.instant = false; this.recent = [];       // recent = cities already visited, newest last
      this.el = {
        city: $('city'), elsewhere: $('elsewhere'), frame: $('frame'), markers: $('markers'), tip: $('tip'),
        imgA: $('mediaA'), imgB: $('mediaB'),
        country: $('c-country'), name: $('c-city'), time: $('c-time'), meta: $('c-meta'),
        credit: $('c-credit'), link: $('link-path'), linkEnd: $('link-end'),
      };
    }

    get active() { return this.target === 1 && !!this.city; }
    get dest() { return this.pending ? this.pending.city : this.city; }          // the city the space is turning towards
    get cxFrac() { return 0.5 + (this.compX() - 0.5) * this.e * this.sx; }
    // globe centre while a city is open: the middle of the column the panel leaves free (panel width + a 40px gutter)
    compX() { const W = window.innerWidth, pw = this.el.city.offsetWidth; return pw ? (W - pw - 40) / (2 * W) : MW.CONFIG.explore.compX; }   // globe centre, fraction of width

    init(corpus) {
      this.corpus = corpus;
      corpus.cities.forEach(c => {
        const b = document.createElement('button');
        b.className = 'marker'; b.setAttribute('aria-label', c.name);
        b.innerHTML = '<i class="pulse"></i><i class="ring"></i><i class="dot"></i>';
        b.addEventListener('pointerenter', () => (this.hover = c));
        b.addEventListener('pointerleave', () => { if (this.hover === c) this.hover = null; });
        b.addEventListener('focus', () => (this.hover = c));
        b.addEventListener('blur', () => { if (this.hover === c) this.hover = null; });
        b.addEventListener('click', () => this.select(c.id));
        this.el.markers.appendChild(b);
        this.markers.push({ c, b });
      });
      this.el.tip.innerHTML = '<span class="n"></span><span class="t"></span>';
      this.tip = { n: this.el.tip.querySelector('.n'), t: this.el.tip.querySelector('.t'), city: null, txt: '' };
      $('back').addEventListener('click', () => this.leave());
      document.querySelectorAll('#modes button').forEach(b => b.addEventListener('click', () => this.setMode(b.dataset.mode)));
      $('elsewhere').addEventListener('click', () => this.elsewhere());
      window.addEventListener('keydown', e => {
        if (!this.active) return;
        if (e.code === 'Escape') this.leave();
        else if (e.code === 'ArrowRight') this.nextPhoto(1);
        else if (e.code === 'ArrowLeft') this.nextPhoto(-1);
        else if (e.code === 'KeyM') this.setMode(this.mode === 'moment' ? 'hour' : 'moment');
      });
      this.front = this.el.imgA;
      this.setMode('moment');
      const refit = () => this.fitFrame();
      window.addEventListener('resize', () => requestAnimationFrame(refit));
      if (document.fonts) document.fonts.ready.then(refit);
    }

    /* ---------- composition follows the local hour ---------- */
    // The 24-hour ring decides the arrangement: mornings (00–12) put the photograph on the left and the globe on the
    // right, afternoons and evenings (12–24) the other way round. A narrow dead band around noon and midnight keeps
    // the layout from flickering while the hour is scrubbed back and forth across a boundary.
    sideFor(hour, cur) {
      const B = MW.CONFIG.explore.sideHysteresis;
      if (hour >= 12 + B && hour < 24 - B) return 1;          // globe left, photograph right
      if (hour >= B && hour < 12 - B) return -1;              // globe right, photograph left
      return cur;                                             // inside a dead band: keep what we have
    }
    plainSide(hour) { return hour < 12 ? -1 : 1; }

    // Temporal move: the same place is simply re-composed. Globe and panel travel along opposite, gentle arcs
    // (the globe dips back and down, the panel rises forward) and pass each other without the photograph ever
    // closing; the globe turns with them so the city keeps facing the photograph, and the hairline stays attached.
    startTx(to) {
      const v = this.app.view, c = this.city, t = (-c.lon * Math.PI / 180 + MW.CONFIG.explore.faceOffset * to) - v.yaw;
      this.tx = { from: this.side, to, u: 0, yaw0: v.yaw, dyaw: Math.atan2(Math.sin(t), Math.cos(t)) };
      v.focus = null; v.holdIdle = true;
    }
    endTx() {
      if (!this.tx) return;
      const x = this.tx, v = this.app.view;
      this.side = x.to; this.sx = x.to; v.yaw = x.yaw0 + x.dyaw;
      this.setSide(); this.el.city.style.transform = ''; this.psc = 1;
      this.tx = null; this.cyOff = 0; this.dip = 0; this.pdx = 0; this.pdy = 0;
    }
    stepTx(dt) {
      const x = this.tx, X = MW.CONFIG.explore, v = this.app.view, H = window.innerHeight, W = window.innerWidth;
      x.u = Math.min(1, x.u + dt / X.sideMove);
      // One angle drives everything: globe and panel sit at opposite points of the same elliptical orbit around the
      // middle of the composition and travel half a turn together. The globe swings round the far side (higher,
      // smaller, behind); the photograph sweeps the near side (slightly larger, in front, always facing the viewer).
      const e = x.u * x.u * (3 - 2 * x.u), th = Math.PI * e, arc = Math.sin(th), cs = Math.cos(th);
      this.sx = x.from * cs;
      this.cyOff = -H * 0.075 * arc; this.dip = arc;
      v.yaw = x.yaw0 + x.dyaw * e;                                              // the globe turns on its axis as it travels
      // the left-hand layout carries a little extra top padding: ease it in/out so the swap of classes is invisible
      const half = 0, c = this.el.city, d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - W / 2);
      this.pdx = x.from * d * (cs - 1);
      this.pdy = H * 0.02 * arc + (x.from > 0 ? half * e : -half * e);
      this.psc = 1 + 0.035 * arc;
      this.el.city.style.transformOrigin = '50% 50%';
      this.el.city.style.transform = `translate(${this.pdx.toFixed(1)}px,${this.pdy.toFixed(1)}px) scale(${this.psc.toFixed(3)})`;
      if (x.u >= 1) this.endTx();
    }

    /* ---------- selection ---------- */
    select(id) { if (!this.active) this.enter(id); else this.goTo(id); }

    focusCity(c) {
      const v = this.app.view;
      v.focus = { yaw: -c.lon * Math.PI / 180 + MW.CONFIG.explore.faceOffset * (this.pending ? this.pending.side : this.side), tilt: clamp(c.lat * Math.PI / 180, -1.1, 1.1), zoom: v.zoomTarget };
      v.focusSettled = false; v.holdIdle = true;
    }

    enter(id) {
      const clock = this.app.clock;
      this.city = this.corpus.city(id);
      this.savedPlaying = clock.playing;
      this.tour = true;                                  // a destination always starts playing through its photographs
      clock.playing = false;
      this.target = 1; this.hover = null; this.recent = [id];
      if (this.app.radio) this.app.radio.setCity(id);
      this.endTx(); this.side = this.plainSide(Z().local(this.city.tz, MW.Time.wrap24(clock.target)).hours); this.sx = this.side; this.pending = null;
      this.focusCity(this.city);
      document.body.classList.add('city-mode');
      this.prepare(true);
      this.setSide();
    }
    leave() {
      if (!this.active) return;
      const clock = this.app.clock, v = this.app.view;
      this.endTx();
      if (this.app.radio) this.app.radio.setCity(null);
      this.target = 0; this.tour = false; this.forced = null; this.pending = null; this.open = false;
      // the world goes back to the present: the light glides to the real UTC time, then follows it
      clock.playing = false;
      clock.glideTo(MW.Time.nowUTCHours(), false, MW.CONFIG.explore.glideEase); clock.live = true;
      v.focus = null; v.holdIdle = false;                 // the camera stays exactly where the user left it
      document.body.classList.remove('city-mode');
      this.app.ui.setPhotos([], null);
    }

    arrival(dest) {            // what the clocks would read on arrival, per mode
      const clock = this.app.clock, utcNow = MW.Time.wrap24(clock.target);
      const cur = Z().local(this.city.tz, utcNow);
      if (this.mode === 'moment') return { utc: utcNow, local: Z().local(dest.tz, utcNow).hours };
      return { utc: Z().utcForLocal(dest.tz, cur.hours, utcNow), local: cur.hours };
    }
    // A different city: the panel folds back into its marker, the globe crosses to the other side while turning
    // towards the new city, and the new photograph emerges from the new marker on the opposite side.
    goTo(id) {
      if (!this.active) return;
      const cur = this.pending ? this.pending.city : this.city;
      if (cur.id === id) return;
      const dest = this.corpus.city(id);
      this.endTx();                                       // a geographic change always starts from a settled composition
      if (dest.id === this.city.id) {                     // changed mind: back to the committed city
        this.pending = null; this.focusCity(this.city); this.open = true;
        this.tour = true; this.forced = null; this.dwell = this.nextDwell();   // entering a destination always plays
        if (this.app.radio) this.app.radio.setCity(this.city.id);
        return;
      }
      const a = this.arrival(dest);
      if (this.mode === 'hour') this.app.clock.glideTo(a.utc, false, 3);   // the daylight edge sweeps the globe
      this.tour = true;                                   // a new city always starts playing
      this.pending = { city: dest, side: this.sideFor(a.local, this.pending ? this.pending.side : this.side) };
      this.recent.push(dest.id); this.recent = this.recent.slice(-4);
      if (this.app.radio) this.app.radio.setCity(dest.id);        // the station follows the destination, nothing else
      this.open = false; this.hover = null;
      this.focusCity(dest);
    }
    // Travel through space: pick another city whose photographs sit closest to the time we are holding
    // (the local hour it would show on arrival, in the active mode), favouring places not just visited.
    elsewhere() {
      if (!this.active || this.pending || !this.open) return;
      const circ = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };
      const away = this.recent.slice(-3);                      // not the last few places, unless there is nowhere else
      let pool = this.corpus.cities.filter(c => c.id !== this.city.id && away.indexOf(c.id) < 0);
      if (!pool.length) pool = this.corpus.cities.filter(c => c.id !== this.city.id);
      const opts = pool.map(c => {
        const h = this.arrival(c).local;
        const gap = Math.min(...this.corpus.byCity[c.id].map(r => circ(r.captureHour, h)));
        const fresh = this.recent.indexOf(c.id);               // -1 = not visited lately
        return { c, score: gap + (fresh < 0 ? 0 : 1.5 + fresh * 0.25) };
      }).sort((a, b) => a.score - b.score);
      const near = opts.filter(o => o.score <= opts[0].score + 0.75);   // near-ties: let chance choose
      this.goTo(near[Math.floor(Math.random() * near.length)].c.id);
    }
    setSide() { this.el.city.classList.toggle('left', this.side < 0); }
    setMode(m) {
      this.mode = m;
      document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    }

    /* ---------- city content ---------- */
    prepare(first) {
      const c = this.city, e = this.el;
      this.corpus.byCity[c.id].forEach(r => { const i = new Image(); i.src = r.media.url; });   // remote, this city only
      this.forced = null; this.rec = null; this.lastKey = ''; this.instant = true;
      e.country.textContent = c.country; e.name.textContent = c.name;
      const list = this.corpus.sorted(c.id).map(r => {
        r.utcHour = MW.Time.wrap24(Z().utcForLocal(c.tz, r.captureHour, this.app.clock.utc));
        return { rec: r, hour: r.utcHour, label: `${r.localCapture.time} · ${this.dateText(r)}` };
      });
      this.app.ui.setPhotos(list, rec => this.showPhoto(rec, false));
      this.dwell = this.nextDwell();
      this.updateCity(true);
      this.fitFrame();
    }
    // The photograph is always 4:3 and takes all the height the rest of the panel leaves. The caption block first reserves
    // the tallest entry of this destination, so the frame stays put while photographs change.
    fitFrame() {
      const root = this.el.city, f = this.el.frame, cr = this.el.credit, c = this.city;
      if (!c) return;
      const keep = cr.innerHTML, forced = this.forced;
      let tallest = 0;
      cr.style.minHeight = '0'; this.forced = null;
      this.corpus.byCity[c.id].forEach(r => { this.credit(r, (r.captureHour + 11) % 24); tallest = Math.max(tallest, cr.offsetHeight); });
      this.forced = forced; cr.innerHTML = keep; cr.style.minHeight = tallest + 'px';
      const cs = getComputedStyle(root);
      let used = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      [...root.children].forEach(ch => { if (ch === f) return; const s = getComputedStyle(ch); used += ch.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom); });
      const h = Math.floor(Math.max(120, Math.min(root.clientWidth * 0.75, root.clientHeight - used)));
      f.style.width = Math.floor(h * 4 / 3) + 'px'; f.style.height = h + 'px';
    }
    dateText(r) {
      return new Date(r.localCapture.date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    }

    // Show a specific photograph and glide the clock (and so the light) to its capture hour.
    showPhoto(rec, forward) {
      const c = this.city, X = MW.CONFIG.explore;
      this.forced = rec;
      this.app.clock.glideTo(rec.utcHour, forward, X.glideEase);
      this.dwell = this.nextDwell();
      this.updateCity(true);
    }
    nextDwell() { const X = MW.CONFIG.explore; return X.dwellMin + Math.random() * (X.dwellMax - X.dwellMin); }
    // SYNC: back to the real moment; inside a destination the walk stops and the photograph nearest the real local hour returns.
    syncNow() { if (this.active) { this.tour = false; this.forced = null; } this.app.clock.sync(); }
    pause() { if (this.active) this.tour = false; else this.app.clock.playing = false; }
    nextPhoto(dir) {
      const list = this.corpus.sorted(this.city.id);
      let i = list.indexOf(this.rec);
      if (i < 0) i = list.indexOf(this.corpus.pick(this.city.id, Z().local(this.city.tz, this.app.clock.utc).hours));
      this.showPhoto(list[(i + dir + list.length) % list.length], dir > 0);
    }
    toggle() {
      if (!this.active) { this.app.clock.toggle(); return; }
      this.tour = !this.tour;
      if (this.tour) this.dwell = 0.7;                   // set off almost at once
    }

    setMedia(rec) {
      if (!rec || rec === this.rec) return;
      this.rec = rec; this.loading = true;
      const back = this.front === this.el.imgA ? this.el.imgB : this.el.imgA;
      const done = () => { this.loading = false; };
      back.onload = () => {                                   // cross-fade only once the remote image has arrived
        done();
        if (this.rec !== rec) return;
        if (this.instant) this.el.frame.classList.add('cut');          // a new city: cut, don't dissolve
        back.classList.remove('kb'); void back.offsetWidth; back.classList.add('on', 'kb');
        this.front.classList.remove('on'); this.front = back;
        if (this.instant) { void this.el.frame.offsetWidth; this.el.frame.classList.remove('cut'); this.instant = false; }
      };
      back.onerror = done;
      back.src = rec.media.url;
    }

    credit(rec, hours) {
      const s = rec.source;
      let rel = '';
      if (!this.forced) {
        const d = this.corpus.offsetTo(rec, hours), ad = Math.abs(d);
        if (ad >= 10 / 60) {                                   // only when the gap is worth mentioning
          let hh = Math.floor(ad), mm = Math.round((ad - hh) * 60);
          if (mm === 60) { hh++; mm = 0; }
          const pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
          rel = `Photographed ${[hh && pl(hh, 'hour'), mm && pl(mm, 'minute')].filter(Boolean).join(' ')} ${d < 0 ? 'earlier' : 'later'}`;
        }
      }
      const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
      this.el.credit.innerHTML =
        (rec.place ? `<span class="place">${esc(rec.place)}</span>` : '') +
        (rec.caption ? `<span class="cap">${esc(rec.caption)}</span>` : '') +
        `<span class="shot">Photographed ${rec.localCapture.time} · ${this.dateText(rec)}</span>` +
        (rel ? `<span class="rel">${rel}</span>` : '') +
        `<a href="${s.pageUrl}" target="_blank" rel="noopener">${s.author} · ${s.license} · ${s.name} ↗</a>`;
    }

    updateCity(force) {
      const clock = this.app.clock, c = this.city, e = this.el;
      const L = Z().local(c.tz, clock.utc), minute = Z().hm(L.hours);
      // chosen for the selected time (where the clock is heading), so it does not flip while the light is still gliding there
      const rec = this.forced || this.corpus.pick(c.id, Z().local(c.tz, MW.Time.wrap24(clock.target)).hours);
      this.setMedia(rec);
      this.app.ui.setActivePhoto(rec.id);
      const key = rec.id + minute + (this.forced ? 'f' : '');
      if (!force && key === this.lastKey) return;
      this.lastKey = key;
      this.credit(rec, L.hours);
      e.time.textContent = minute;
      e.meta.innerHTML = `<b>${Z().fmtOffset(L.offset)} · ${Z().hm(clock.utc)} UTC</b>`;
    }

    layout() {}

    /* ---------- per-frame ---------- */
    // Palette hour (solar time): the selected city's, or the centre of the visible hemisphere.
    solarHour(utc, view) {
      if (this.active) return utc + this.dest.lon / 15;
      return utc + (-view.yaw * 180 / Math.PI) / 15;
    }

    tick(dt) {
      this.app.view.hoverHold = !!this.hover && !this.active;
      {
        const v0 = this.app.view, c0 = this.city;
        v0.hoverAny = !!this.hover;
        v0.rockOK = !!(this.active && c0 && this.open && this.rev > 0.95 && !this.pending && !this.tx && !v0.focus && !this.app.clock.scrubbing);
        v0.rockVec = c0 ? MW.Time.lonLatToVec(c0.lon, c0.lat) : null;
      }
      const X = MW.CONFIG.explore, clock = this.app.clock, v = this.app.view;
      this.raw = clamp(this.raw + (this.target ? dt : -dt) / X.transition, 0, 1);
      this.e = ease(this.raw);
      const root = this.el.city;
      root.style.visibility = this.raw > 0 ? 'visible' : 'hidden';

      // globe side: glides across (passing through the centre) when the selection alternates
      const tgt = this.pending ? this.pending.side : this.side;
      if (this.tx) this.stepTx(dt);
      else {
        this.sx += (tgt - this.sx) * (1 - Math.exp(-dt * 2.1));
        if (Math.abs(tgt - this.sx) < 0.0005) this.sx = tgt;
      }

      if (this.active) {
        if (v.focus && v.focusSettled) v.focus = null;        // hand the globe back to the user
        if (this.target === 1 && this.raw >= 0.72 && !this.pending) this.open = true;
        if (this.pending && this.rev <= 0.01) {               // panel has folded into its marker: swap content and side
          this.city = this.pending.city; this.side = this.pending.side;
          this.setSide(); this.prepare(false); this.pending.swapped = true;
        }
        if (this.pending && this.pending.swapped && Math.abs(this.side - this.sx) < 0.03 && !v.focus) { this.pending = null; this.open = true; }
        if (!this.pending && !this.tx && this.open && this.rev > 0.9) {   // crossing noon or midnight in the same city
          const want = this.sideFor(Z().local(this.city.tz, clock.utc).hours, this.side);
          if (want !== this.side) this.startTx(want);
        }
        if (clock.scrubbing) { this.tour = false; this.forced = null; }   // free scrubbing always wins
        if (this.tour && this.open && this.rev > 0.98 && !this.loading) {   // (a noon/midnight re-composition no longer holds the photograph back)   // the clock starts once the photograph is fully visible
           this.dwell -= dt; if (this.dwell <= 0) this.nextPhoto(1); }
        this.updateCity(false);
      } else if (this.raw === 0) this.city = null;

      // the photograph emerges from (and folds back into) its marker
      const want = this.open && this.active ? 1 : 0;
      this.rev = clamp(this.rev + (want ? dt / 1.35 : -dt / 0.62), 0, 1);
      root.classList.toggle('ready', want === 1 && this.rev > 0.12);
    }

    // Hover: just the city's name and the hour it would show there, set beside its marker.
    renderTip(act) {
      const el = this.el.tip, T = this.tip, hm = this.markers.find(m => m.c === this.hover);
      if (!hm) { el.classList.remove('on'); return; }
      const own = !act || hm.c === this.city;                     // the selected city shows its simulated time; others what arrival would read
      const hours = own ? Z().local(hm.c.tz, this.app.clock.utc).hours : this.arrival(hm.c).local;
      const txt = hm.c.name + '|' + Z().hm(hours);
      if (txt !== T.txt) { T.txt = txt; T.n.textContent = hm.c.name; T.t.innerHTML = `${Z().hm(hours)}<em> local</em>`; }
      el.style.transform = `translate(${(hm.x + 16).toFixed(1)}px,${(hm.y - 14).toFixed(1)}px)`;
      el.classList.add('on');
    }

    render(f) {
      const D = f.D, focal = (f.h / 2) / Math.tan(MW.CONFIG.globe.fov / 2), act = this.active;
      let selM = null, panelM = null;
      this.markers.forEach(m => {
        const v = MW.Time.lonLatToVec(m.c.lon, m.c.lat), w = MW.Time.toView(v, f.yaw, f.tilt);
        const facing = D * w[2] - 1, k = focal / (D - w[2]);
        m.x = f.cx + w[0] * k; m.y = f.h / 2 + f.oy + (w[1] + f.bobWorld) * k;
        m.a = sm(0.02, 0.22, facing);
        const sel = act && this.dest === m.c; if (sel) selM = m;
        if (m.c === this.city) panelM = m;          // the panel belongs to the committed city until it has folded away
        m.b.classList.toggle('sel', sel);
        m.b.style.transform = `translate(${m.x.toFixed(1)}px,${m.y.toFixed(1)}px)`;
        m.b.style.opacity = m.a.toFixed(3);
        m.b.style.pointerEvents = m.a > 0.5 ? 'auto' : 'none';
      });

      this.renderTip(act);

      // The photograph grows out of its marker: the frame scales from the marker's own position, and the
      // hairline always joins the marker to the frame's near edge.
      const fr = this.el.frame, city = this.el.city, link = this.el.link, end = this.el.linkEnd;
      const rv = this.rev, ev = 1 - Math.pow(1 - rv, 3);
      if (panelM && this.city && rv > 0.001) {
        const sc = this.psc || 1, ccx = city.offsetLeft + city.offsetWidth / 2, ccy = city.offsetTop + city.offsetHeight / 2;
        const bw = fr.offsetWidth * sc, bh = fr.offsetHeight * sc;
        const bx = ccx + (city.offsetLeft + fr.offsetLeft - ccx) * sc + this.pdx, by = ccy + (city.offsetTop + fr.offsetTop - ccy) * sc + this.pdy;
        const mx = panelM.x, my = panelM.y, s = 0.05 + 0.95 * ev;
        fr.style.transformOrigin = `${(mx - bx).toFixed(1)}px ${(my - by).toFixed(1)}px`;
        fr.style.transform = `scale(${s.toFixed(4)})`;
        fr.style.opacity = sm(0, 0.3, rv).toFixed(3);
        // the hairline meets the nearest point of the frame's edge; while the two pass each other it eases onto the
        // top or bottom edge instead of cutting across the photograph
        const midY = by + bh * 0.5, left = bx - 10, right = bx + bw + 10;
        const nearX = this.tx ? Math.min(right, Math.max(left, mx)) : (this.side > 0 ? left : right);
        let nearY = midY;
        if (this.tx) {
          const inside = sm(0, 70, Math.min(mx - left, right - mx));
          nearY = midY + ((my < midY ? by - 8 : by + bh + 8) - midY) * inside;
        }
        const fx = mx + (nearX - mx) * s, fy = my + (nearY - my) * s, dx = fx - mx;
        link.setAttribute('d', `M${mx.toFixed(1)},${my.toFixed(1)} C${(mx + dx * 0.55).toFixed(1)},${my.toFixed(1)} ${(fx - dx * 0.4).toFixed(1)},${fy.toFixed(1)} ${fx.toFixed(1)},${fy.toFixed(1)}`);
        link.style.strokeDashoffset = 0;
        link.style.opacity = (panelM.a * sm(0, 0.2, rv)).toFixed(3);
        end.setAttribute('cx', fx.toFixed(1)); end.setAttribute('cy', fy.toFixed(1));
        end.style.opacity = (panelM.a * sm(0.1, 0.4, rv)).toFixed(3);
      } else { fr.style.opacity = 0; link.style.opacity = 0; end.style.opacity = 0; }
    }
  }
  MW.Explorer = Explorer;
})(window.MW);

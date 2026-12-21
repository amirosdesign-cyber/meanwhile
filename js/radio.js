/* ------------------------------------------------------------------
   RADIO — a very small experiment: one live local station per destination (data/radio.json).
   The stream is played straight from the broadcaster's own URL in an <audio> element — nothing is stored or proxied.
   Silent by default; the speaker icon turns it on (that click also satisfies the browser's autoplay rule). Stations only
   change when the destination changes, never with photographs or simulated hours. Any failure falls back to silence.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const VOLUME = 0.16, FADE_OUT = 1.1, FADE_IN = 1.6;      // low level; seconds

  class Radio {
    constructor() {
      this.stations = {};
      this.enabled = true;                  // on by default; only the user's own mute (remembered) turns it off
      this.cityId = null;                   // destination currently open (null in the global view)
      this.voices = [];                     // {a: Audio, v: 0..1, to: 0..1, id}
      this.state = 'off';                   // off | loading | live | failed
      this.el = { btn: document.getElementById('radio'), label: document.getElementById('radio-label') };
      this.el.btn.addEventListener('click', () => this.toggle());
      try { if (localStorage.getItem('mw.radio') === '0') this.enabled = false; } catch (e) {}
      // Browsers keep audio locked until the first real gesture: if a station was refused for that reason, the next click or tap tries again
      document.addEventListener('pointerdown', () => { if (this.enabled && this.state === 'blocked') this.sync(); }, true);
      window.addEventListener('storage', e => { if (e.key === 'mw.radio') { this.enabled = e.newValue !== '0'; this.sync(); } });
      fetch('data/radio.json').then(r => r.json()).then(j => { this.stations = this.allowed(j.stations || {}); this.paint(); }).catch(() => {});
    }
    // The local prototype plays every listed station. A public deployment only plays stations whose broadcaster has
    // confirmed that embedded playback is permitted ("embedPermission": "confirmed" in data/radio.json).
    allowed(all) {
      const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
      if (local) return all;
      const ok = {};
      Object.keys(all).forEach(k => { if (all[k].embedPermission === 'confirmed') ok[k] = all[k]; });
      return ok;
    }
    station() { return this.cityId && this.stations[this.cityId] || null; }

    toggle() {
      this.enabled = !this.enabled;                                // an explicit choice, remembered from now on
      try { localStorage.setItem('mw.radio', this.enabled ? '1' : '0'); } catch (e) {}
      this.sync();
    }
    // The destination changed (or closed): fade the old station out and, if the radio is on, the new one in.
    setCity(id) { this.cityId = id; this.sync(); }

    sync() {
      const st = this.enabled ? this.station() : null;
      const cur = this.voices.find(v => v.to > 0);
      if (cur && (!st || cur.id !== st.url)) cur.to = 0;
      if (st && !(cur && cur.id === st.url)) this.start(st);
      if (!st && !cur) this.state = 'off';
      this.paint();
    }

    start(st) {
      const a = new Audio();
      a.preload = 'none'; a.volume = 0;
      const voice = { a, v: 0, to: 1, id: st.url };
      this.voices.push(voice); this.state = 'loading';
      const fail = why => {
        voice.to = 0; voice.dead = true;
        if (this.station() && this.station().url === st.url) { this.state = why === 'blocked' ? 'blocked' : 'failed'; this.paint(); }
      };
      a.addEventListener('playing', () => { if (voice.to > 0) { this.state = 'live'; this.paint(); } });
      a.addEventListener('error', fail);
      a.addEventListener('stalled', () => { if (!voice.heard) setTimeout(() => { if (!voice.heard && voice.to > 0 && a.readyState < 3) fail(); }, 9000); });
      a.addEventListener('timeupdate', () => { voice.heard = true; });
      a.src = st.url;
      const p = a.play();
      if (p && p.catch) p.catch(e => fail(e && e.name === 'NotAllowedError' ? 'blocked' : 'failed'));          // autoplay blocked or stream refused: stay silent
    }

    update(dt) {
      for (const s of this.voices) {
        const rate = s.to > s.v ? 1 / FADE_IN : 1 / FADE_OUT;
        s.v += Math.sign(s.to - s.v) * Math.min(Math.abs(s.to - s.v), dt * rate);
        s.a.volume = Math.max(0, Math.min(1, s.v * s.v)) * VOLUME;    // squared: a more even-sounding fade
      }
      this.voices = this.voices.filter(s => {
        if (s.to === 0 && s.v <= 0.001) { s.a.pause(); s.a.removeAttribute('src'); s.a.load(); return false; }
        return true;
      });
    }

    paint() {
      const st = this.station(), b = this.el.btn, l = this.el.label;
      b.style.display = st ? '' : 'none';
      b.classList.toggle('on', this.enabled && this.state !== 'failed');   // a refused (blocked) station still shows the speaker as on
      b.setAttribute('aria-pressed', this.enabled ? 'true' : 'false');
      b.setAttribute('aria-label', this.enabled ? 'Turn live radio off' : 'Turn live radio on');
      const state = !this.enabled ? 'muted' : ({ live: 'playing', loading: 'connecting', blocked: 'tap to listen', failed: 'unavailable' }[this.state] || 'connecting');
      l.innerHTML = st ? `<b>Live radio</b><i>${st.name}${st.place ? ' · ' + st.place : ''}</i><u>${state}</u>` : '';
      l.classList.toggle('on', !!st);
      l.setAttribute('role', 'status');
    }
  }
  MW.Radio = Radio;
})(window.MW);

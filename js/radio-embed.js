/* ------------------------------------------------------------------
   RADIO (public deployment) — the provider's own embeddable player.
   On a public site the stations are played through MyTUNEiN's official embed widget (an <iframe> they supply; their
   terms allow embedding the widget on any site). Nothing is stored or proxied, the widget keeps its own play / pause
   control and station name, and it only plays after the visitor has clicked a destination.
   Same two calls as js/radio.js (setCity / update), so the rest of the page does not know the difference.
   Localhost keeps using js/radio.js (direct streams, crossfades); add ?radio=embed to try this one locally.
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const BASE = 'https://mytunein.com/radio-widget-embed/';
  const STYLE = 's05';                          // the slimmest supported style: one flat line, ON AIR · station · Live radio
  // Supported options only: bg / accent colours, r=0 (square corners), t=0 (no song title), v=0 (no visualizer), l=0 (no listener count).
  // One restrained neutral that sits reasonably on both the day and the night palettes (warm grey, dark ink).
  function tones() { return { bg: 'cfcbc4', accent: '24273a' }; }

  class RadioEmbed {
    static wanted() {
      const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
      return !local || new URLSearchParams(location.search).get('radio') === 'embed';
    }
    constructor() {
      this.ids = {}; this.cityId = null; this.enabled = true;
      this.btn = document.getElementById('radio'); this.label = document.getElementById('radio-label');
      try { if (localStorage.getItem('mw.radio') === '0') this.enabled = false; } catch (e) {}
      this.btn.addEventListener('click', () => { this.enabled = !this.enabled; try { localStorage.setItem('mw.radio', this.enabled ? '1' : '0'); } catch (e) {} this.render(); });
      this.box = document.getElementById('radio-embed');
      // muting in one open tab mutes the others too
      window.addEventListener('storage', e => { if (e.key === 'mw.radio') { this.enabled = e.newValue !== '0'; this.render(); } });
      fetch('data/radio.json').then(r => r.json()).then(j => {
        Object.keys(j.stations || {}).forEach(k => { if (j.stations[k].mytunein) this.ids[k] = j.stations[k]; });
        this.render();
      }).catch(() => {});
    }
    setCity(id) { this.cityId = id; this.render(); }
    update() {}
    render() {
      const box = this.box, st = this.cityId && this.ids[this.cityId], btn = this.btn, l = this.label;
      const name = st ? (st.mytuneinName || st.name) : '';
      btn.style.display = st ? '' : 'none';
      btn.classList.toggle('on', !!st && this.enabled);
      btn.setAttribute('aria-pressed', this.enabled ? 'true' : 'false');
      btn.setAttribute('aria-label', this.enabled ? 'Turn live radio off' : 'Turn live radio on');
      // while the official player is showing it carries the station name and its own play / pause; otherwise say so here
      l.innerHTML = st && !this.enabled ? `<b>Live radio</b><i>${name}</i><u>muted</u>` : '';
      l.classList.toggle('on', !!st && !this.enabled);
      l.title = name;
      const cur = box.firstChild;
      if (!st || !this.enabled) { box.textContent = ''; box.style.display = 'none'; return; }
      const t = tones(), src = `${BASE}?station=${st.mytunein}&style=${STYLE}&bg=${t.bg}&accent=${t.accent}&r=0&t=0&v=0&l=0&a=1`;      // a=1: start as soon as it loads (the click that opened the destination allows it)
      if (cur && cur.getAttribute('src') === src) return;
      box.textContent = '';
      const f = document.createElement('iframe');
      f.src = src; f.width = '256'; f.height = '56'; f.allow = 'autoplay'; f.title = 'Live radio · ' + name;
      f.style.cssText = 'border:0;max-width:100%;display:block';
      box.appendChild(f); box.style.display = '';
    }
  }
  MW.RadioEmbed = RadioEmbed;
})(window.MW);

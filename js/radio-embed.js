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
  const STYLE = 's05', BG = '161a36';          // slim "on air" pill, in the interface's ink colour

  class RadioEmbed {
    static wanted() {
      const local = ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
      return !local || new URLSearchParams(location.search).get('radio') === 'embed';
    }
    constructor() {
      this.ids = {}; this.cityId = null;
      this.box = document.getElementById('radio-embed');
      fetch('data/radio.json').then(r => r.json()).then(j => {
        Object.keys(j.stations || {}).forEach(k => { if (j.stations[k].mytunein) this.ids[k] = j.stations[k]; });
        this.render();
      }).catch(() => {});
    }
    setCity(id) { this.cityId = id; this.render(); }
    update() {}
    render() {
      const box = this.box, st = this.cityId && this.ids[this.cityId];
      const cur = box.firstChild;
      if (!st) { box.textContent = ''; box.style.display = 'none'; return; }
      const src = `${BASE}?station=${st.mytunein}&style=${STYLE}&bg=${BG}&a=1`;      // a=1: start as soon as it loads (the click that opened the destination allows it)
      if (cur && cur.getAttribute('src') === src) return;
      box.textContent = '';
      const f = document.createElement('iframe');
      f.src = src; f.width = '250'; f.height = '52'; f.allow = 'autoplay'; f.title = 'Live radio · ' + (st.mytuneinName || st.name);
      f.style.cssText = 'border:0;max-width:100%;display:block';
      box.appendChild(f); box.style.display = '';
    }
  }
  MW.RadioEmbed = RadioEmbed;
})(window.MW);

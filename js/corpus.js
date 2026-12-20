/* ------------------------------------------------------------------
   CORPUS — loads data/corpus.json and answers "which record for this city at this local hour?"
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const circ = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

  class Corpus {
    constructor(json) {
      this.json = json;
      this.cities = json.cities;
      this.records = json.records;
      this.byCity = {};
      this.records.forEach(r => {
        const [h, m] = r.localCapture.time.split(':').map(Number);
        r.captureHour = h + m / 60;                              // local hour of the real capture
        (this.byCity[r.cityId] = this.byCity[r.cityId] || []).push(r);
      });
    }
    sorted(cityId) { return (this.byCity[cityId] || []).slice().sort((a, b) => a.captureHour - b.captureHour); }
    city(id) { return this.cities.find(c => c.id === id); }
    // The photograph whose real capture time is closest (circularly) to a local hour. Any number of records per city works.
    pick(cityId, localHour) {
      let best = null, bd = 99;
      for (const r of this.byCity[cityId] || []) { const d = circ(r.captureHour, localHour); if (d < bd) { bd = d; best = r; } }
      return best;
    }
    // signed hours from a local hour to the capture time, in (−12, 12]
    offsetTo(rec, localHour) { let d = (rec.captureHour - localHour) % 24; if (d > 12) d -= 24; if (d <= -12) d += 24; return d; }
    static async load(url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error('corpus ' + res.status);
      return new Corpus(await res.json());
    }
  }
  MW.Corpus = Corpus;
})(window.MW);

/* ------------------------------------------------------------------
   TIME ZONES — local time for any IANA zone on the *simulation date*
   (so daylight-saving rules are those in force on the day of the visit).
------------------------------------------------------------------- */
window.MW = window.MW || {};

(function (MW) {
  const _d = new Date();
  const SIM = [_d.getUTCFullYear(), _d.getUTCMonth(), _d.getUTCDate()];   // today (UTC): offsets and daylight saving are those in force now
  const wrap24 = MW.Time.wrap24;
  const cache = {};
  const fmt = tz => cache[tz] || (cache[tz] = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit' }));

  // UTC offset in hours at the given UTC hour of today
  function offsetHours(tz, utcH) {
    const ms = Date.UTC(SIM[0], SIM[1], SIM[2]) + wrap24(utcH) * 3.6e6;
    const p = {};
    fmt(tz).formatToParts(new Date(ms)).forEach(x => (p[x.type] = x.value));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 3.6e6;
  }
  // { hours (0–24 local), offset, dayShift (−1 | 0 | +1 relative to the simulation date) }
  function local(tz, utcH) {
    const off = offsetHours(tz, utcH), t = wrap24(utcH) + off;
    return { hours: wrap24(t), offset: off, dayShift: Math.floor(t / 24) };
  }
  // The UTC hour at which the given zone shows the given local hour (offset is constant on the sim date)
  function utcForLocal(tz, localH, nearUtcH) { return wrap24(localH - offsetHours(tz, nearUtcH)); }

  function hm(h) { const [a, b] = MW.Time.fmtHM(h); return `${a}:${b}`; }
  function fmtOffset(off) {
    const s = off < 0 ? '−' : '+', a = Math.abs(off), h = Math.floor(a), m = Math.round((a - h) * 60);
    return `UTC${s}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
  }
  function dayLabel(dayShift) {
    return new Date(Date.UTC(SIM[0], SIM[1], SIM[2] + dayShift)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  }

  MW.Zones = { offsetHours, local, utcForLocal, hm, fmtOffset, dayLabel };
})(window.MW);

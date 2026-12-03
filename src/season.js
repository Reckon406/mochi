// Seasons by the real date in Darby (or ?season=spring|summer|fall|winter). Changes tree colours, snow cover, critters.
export function seasonOf(date = new Date(), override = '') {
  const o = String(override || '').toLowerCase(); if (['spring', 'summer', 'fall', 'winter'].includes(o)) return o; if (o === 'autumn') return 'fall';
  const m = date.getMonth(); // 0 = Jan
  return m <= 1 || m === 11 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'fall';
}
export const GREENS = [0x5f9a3e, 0x4f8a36, 0x6fae48, 0x3f7a30];
export const SPRING = [0x8cc65a, 0x9fd06a, 0x7bbb4e, 0xb5dc84];
export const BARE = [0x8a7a68, 0x7a6a58, 0x9a8a78, 0x6a5a48];
// pick a canopy palette for a tree whose autumn colours are `fall`
export function canopy(season, fall) { return season === 'fall' ? fall : season === 'summer' ? GREENS : season === 'spring' ? SPRING : BARE; }
// The real calendar (viewer's local date), with ?date=YYYY-MM-DD and ?day=fri overrides for previews.
// Drives the date-tied touches: Friday campfire night, Saturday market, December decorations, late-October
// jack-o'-lanterns, Mochi's Nov 5 birthday, spring ducklings, autumn leaf fall, winter river ice.
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function calendar(params = new URLSearchParams(location.search)) {
  let d = new Date(); const q = params.get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) { const [y, m, dd] = q.split('-').map(Number); d = new Date(y, m - 1, dd, d.getHours(), d.getMinutes()); }
  let dow = d.getDay(); const dq = String(params.get('day') || '').toLowerCase().slice(0, 3); if (DOW.includes(dq)) dow = DOW.indexOf(dq); else if (/^[0-6]$/.test(dq)) dow = +dq;
  const m = d.getMonth(), day = d.getDate();
  return { date: d, month: m, day, dow, friday: dow === 5, saturday: dow === 6,
    birthday: m === 10 && day === 5, // Mochi's birthday: his world's first commit was 2026-11-05
    patch: m === 11 || m <= 1 ? 'snowman' : m <= 4 ? 'strawberry' : m <= 8 ? 'sunflower' : 'pumpkin', // what grows at the old pumpkin patch: pumpkins only in Oct–Nov
    december: m === 11, halloween: m === 9 && day >= 15, ducklings: m === 3 || m === 4, leafFall: m >= 8 && m <= 10, winterIce: m === 11 || m <= 1 };
}

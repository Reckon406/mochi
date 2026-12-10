// Built-in ACE-Step ambient bed. Kept out of state.json because Mochi overwrites state,
// and these are not songs he "wrote". See CREDITS.md.
export const SOUNDTRACK = {
  day: [
    { id: 'bed-day-01', file: 'day-01-sunny-porch.mp3', title: 'sunny porch', mood: 'cozy' },
    { id: 'bed-day-02', file: 'day-02-garden-stroll.mp3', title: 'garden stroll', mood: 'happy' },
    { id: 'bed-day-03', file: 'day-03-lakeside.mp3', title: 'lakeside', mood: 'chill' },
    { id: 'bed-day-04', file: 'day-04-cottage-windows.mp3', title: 'cottage windows', mood: 'cozy' },
    { id: 'bed-day-05', file: 'day-05-meadow-breeze.mp3', title: 'meadow breeze', mood: 'happy' },
  ],
  evening: [
    { id: 'bed-evening-01', file: 'evening-01-dusk-piano.mp3', title: 'dusk piano', mood: 'chill' },
  ],
  night: [
    { id: 'bed-night-01', file: 'night-01-starry-piano.mp3', title: 'starry piano', mood: 'chill' },
    { id: 'bed-night-02', file: 'night-02-moonlit-pads.mp3', title: 'moonlit pads', mood: 'chill' },
    { id: 'bed-night-03', file: 'night-03-island-lullaby.mp3', title: 'island lullaby', mood: 'chill' },
    { id: 'bed-night-04', file: 'night-04-midnight-still.mp3', title: 'midnight still', mood: 'chill' },
  ],
};

export function fileUrl(file) {
  return './music/' + String(file).split('/').map(encodeURIComponent).join('/'); // 'mochi/x.mp3' keeps its folder
}

// Mochi's own tracks: an auto-maker workflow (.github/workflows/mochi-music.yml) writes mp3s into public/music/mochi/
// and a manifest.json. They are mixed into the matching time-of-day playlist; the newest one of each playlist goes
// first, the rest are spread between the built-in tracks. Failing to load the manifest is fine: built-ins only.
const SLOTS = ['day', 'evening', 'night'];
const BUILTIN = {}; for (const k of SLOTS) BUILTIN[k] = SOUNDTRACK[k].slice();
export function mixMochiTracks(manifest) {
  const tracks = Array.isArray(manifest?.tracks) ? manifest.tracks : [];
  const out = { day: [], evening: [], night: [] };
  for (const t of tracks) {
    if (!t || typeof t.file !== 'string' || !/^[\w.-]+\.mp3$/i.test(t.file) || !SLOTS.includes(t.slot)) continue;
    out[t.slot].push({ id: t.id || t.file, file: 'mochi/' + t.file, title: String(t.title || 'untitled').slice(0, 60), mood: t.mood || 'chill', mochi: true, created: t.created || '' });
  }
  for (const k of SLOTS) {
    const mine = out[k].sort((a, b) => String(b.created).localeCompare(String(a.created))); // newest first
    const base = BUILTIN[k], merged = [];
    if (mine.length) merged.push(mine.shift()); // newest plays first so it is actually heard
    const gap = Math.max(1, Math.ceil(base.length / (mine.length + 1)));
    let m = 0;
    base.forEach((b, i) => { merged.push(b); if ((i + 1) % gap === 0 && m < mine.length) merged.push(mine[m++]); });
    while (m < mine.length) merged.push(mine[m++]);
    SOUNDTRACK[k].length = 0; SOUNDTRACK[k].push(...merged);
  }
  return out;
}
export async function loadMochiTracks(fetchImpl = fetch) {
  try {
    const r = await fetchImpl('./music/mochi/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    return mixMochiTracks(await r.json());
  } catch (e) { return null; }
}

// Hysteresis so sunrise/sunset does not flicker between playlists.
// Enter night at night >= 0.55, leave night only when night <= 0.35.
// Evening when golden is high and we are not fully in night.
export function playlistForSky(sky = {}, prev = null) {
  const night = Number(sky.night) || 0;
  const golden = Number(sky.golden) || 0;
  const from = prev || (night >= 0.55 ? 'night' : golden > 0.4 ? 'evening' : 'day');
  if (from === 'night') {
    if (night >= 0.35) return 'night';
    if (golden > 0.35) return 'evening';
    return 'day';
  }
  if (from === 'evening') {
    if (night >= 0.55) return 'night';
    if (golden >= 0.25 || (night > 0.2 && night < 0.55)) return 'evening';
    return 'day';
  }
  if (night >= 0.55) return 'night';
  if (golden > 0.4 && night < 0.55) return 'evening';
  return 'day';
}

export function nextIndex(listName, i) {
  const n = (SOUNDTRACK[listName] || []).length || 1;
  return (((i || 0) + 1) % n);
}

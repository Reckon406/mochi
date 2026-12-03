// Built-in ACE-Step ambient bed. Kept out of state.json because Mochi overwrites state,
// and these are not songs he "wrote". See CREDITS.md.
export const SOUNDTRACK = {
  day: [
    { id: 'bed-day-01', file: 'day-01-sunny-porch.mp3', title: 'sunny porch', mood: 'cozy' },
    { id: 'bed-day-02', file: 'day-02-garden-stroll.mp3', title: 'garden stroll', mood: 'happy' },
    { id: 'bed-day-03', file: 'day-03-lakeside.mp3', title: 'lakeside', mood: 'chill' },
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
  return './music/' + encodeURIComponent(file);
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

import { isBeat, kitUrl, steps16, bassNotes, chordBars } from './beatkit.js';
import { SOUNDTRACK, playlistForSky, nextIndex, fileUrl, loadMochiTracks } from './soundtrack.js';
// Mochi's music. Default ambient bed is the ACE-Step day/evening/night playlists in soundtrack.js
// (files in public/music/). STATE.music = { songs: [{ id, title, mood, bpm?, key?, notes?, file? }], playing?: id }
// Songs without `file` are generated live with Web Audio from the song itself (title seeds the melody, mood picks scale/tempo/sound),
// so every song he "writes" sounds different but stays the same each time. `file` = ./music/<file> (mp3/ogg) if he ever makes a real track.
// kind:'beat' songs (Mochi Beats) play with bundled CC0 drum + instrument samples via smplr Sampler — not synth bleeps.
// Picking a written song or Beat pauses the ambient bed; when that song ends, the bed returns.
//
// IMPORTANT: reuse noise buffers and disconnect nodes on ended. Creating a fresh AudioBuffer + graph per drum hit used to
// pile up for ~one song (~60s) and freeze the tab on real machines.
const MOODS = {
  happy: { scale: [0, 2, 4, 7, 9], bpm: 112, wave: 'triangle', prog: [0, 5, 3, 4], bright: 1 },
  chill: { scale: [0, 2, 3, 5, 7, 9, 10], bpm: 78, wave: 'sine', prog: [0, 3, 6, 4], bright: 0.5 },
  sad: { scale: [0, 2, 3, 5, 7, 8, 10], bpm: 70, wave: 'sine', prog: [0, 5, 2, 6], bright: 0.35 },
  spooky: { scale: [0, 1, 3, 5, 6, 8, 10], bpm: 92, wave: 'square', prog: [0, 1, 0, 5], bright: 0.4 },
  hype: { scale: [0, 2, 4, 5, 7, 9, 10], bpm: 132, wave: 'sawtooth', prog: [0, 6, 3, 4], bright: 0.8 },
  cozy: { scale: [0, 2, 4, 5, 7, 9, 11], bpm: 88, wave: 'triangle', prog: [0, 3, 4, 3], bright: 0.55 },
  epic: { scale: [0, 2, 3, 5, 7, 8, 10], bpm: 100, wave: 'sawtooth', prog: [0, 5, 6, 4], bright: 0.7 },
};
const ALIAS = { joy: 'happy', silly: 'happy', confident: 'hype', angry: 'hype', rage: 'hype', majestic: 'epic', brave: 'epic', lonely: 'sad', cold: 'sad', sleepy: 'chill', calm: 'chill', witch: 'spooky', halloween: 'spooky', warm: 'cozy', home: 'cozy' };
export function moodOf(s = '') { const m = String(s).toLowerCase(); for (const k in MOODS) if (m.includes(k)) return k; for (const k in ALIAS) if (m.includes(k)) return ALIAS[k]; return 'chill'; }
const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const KEYS = { c: 48, 'c#': 49, db: 49, d: 50, 'd#': 51, eb: 51, e: 52, f: 53, 'f#': 54, gb: 54, g: 55, 'g#': 56, ab: 56, a: 57, 'a#': 58, bb: 58, b: 59 };
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngOf(seed) { let a = seed || 1; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function parseNotes(str) { // "C4 E4 G4 - A4 ." -> midi or null(rest)
  return String(str || '').trim().split(/[\s,]+/).filter(Boolean).slice(0, 64).map((t) => { const m = t.toLowerCase().match(/^([a-g])([#b]?)(\d)?$/); if (!m) return null; return 12 * ((m[3] ? +m[3] : 4) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); });
}

// a song -> a deterministic 8-bar arrangement
export function compose(song) {
  const mood = MOODS[moodOf(song.mood || song.title)]; const r = rngOf(hash((song.id || '') + '|' + (song.title || '')));
  const root = KEYS[String(song.key || '').toLowerCase()] ?? 48 + Math.floor(r() * 7); const bpm = Math.max(50, Math.min(170, +song.bpm || mood.bpm + Math.round((r() - 0.5) * 12)));
  const sc = mood.scale; const deg = (d, oct = 0) => root + 12 * (oct + Math.floor(d / sc.length)) + sc[((d % sc.length) + sc.length) % sc.length];
  const motif = parseNotes(song.notes);
  const mel = []; let d = Math.floor(r() * 3) + 2;
  for (let i = 0; i < 32; i++) { // 8 bars x 4 beats, eighth-note grid via `half`
    if (motif.length) { mel.push(motif[i % motif.length]); continue; }
    if (r() < 0.22) { mel.push(null); continue; } d += Math.round((r() - 0.5) * 3.2); d = Math.max(0, Math.min(sc.length * 2, d)); mel.push(deg(d, 1));
  }
  const prog = mood.prog.map((p) => (p + Math.floor(r() * 2)) % sc.length);
  return { bpm, root, mood, prog, mel, deg, swing: r() < 0.5 ? 0.08 : 0, drums: mood.bpm > 85 || r() < 0.4 };
}

function mkNoise(ctx, dur) {
  const len = Math.max(1, Math.ceil(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  return buf;
}
// Real sampled instruments (General MIDI soundfonts via smplr, FluidR3_GM from its CDN). Lazy-loaded after the first click;
// if anything fails we keep using the synth. smplr reuses decoded buffers and cleans up its own voices.
const LEAD = { cozy: 'banjo', happy: 'banjo', chill: 'acoustic_grand_piano', sad: 'acoustic_grand_piano', epic: 'fiddle', hype: 'fiddle', spooky: 'harmonica' };
function drop(...nodes) { for (const n of nodes) { try { n.disconnect(); } catch { /* already gone */ } } }

export function createMusic(state, settings) {
  const songs = (state.music && Array.isArray(state.music.songs) ? state.music.songs : []).filter((s) => s && (s.title || s.file));
  let ctx = null, master, musicBus, sfxBus, ambBus, cur = Math.max(0, songs.findIndex((s) => s.id && s.id === state.music?.playing)), timer = null, audioEl = null, onChange = () => {}, started = false;
  let noise = null; // shared one-shot noise buffers (created once per AudioContext)
  let liveNodes = 0; // approx in-flight sources (for ?debug=1)
  let SF = null, inst = null; const leads = new Map(); // sampled instruments (null until loaded)
  let kitP = null, kit = null, libFn = null; // CC0 Mochi Beats kit (decoded AudioBuffers)
  let beatPlaying = false, beatSrcs = [];
  // ACE-Step ambient bed (separate from audioEl, which is only for a song.file on a written track)
  let bedMode = true, bedList = 'day', bedIndex = { day: 0, evening: 0, night: 0 };
  let bedEl = null, bedFade = null, skyHint = null, prefetchKey = null, prefetchAltKey = null;
  loadMochiTracks(); // tracks Mochi makes on his own (public/music/mochi/manifest.json); silently built-ins only if missing
  function loadSamples() {
    if (SF || !ctx) return; SF = import('smplr').then(({ Soundfont }) => {
      const mk = (instrument, volume) => { const x = Soundfont(ctx, { instrument, kit: 'FluidR3_GM', destination: musicBus, volume }); return x.ready.then(() => x); };
      return Promise.all([mk('acoustic_guitar_steel', 90), mk('acoustic_bass', 105)]).then(([guitar, bass]) => { inst = { guitar, bass, mk }; });
    }).catch((e) => { console.warn('samples failed, using synth', e); inst = null; });
  }
  // Load kit samples ourselves (fetch + decode). smplr Sampler used to "succeed" with empty
  // buffers when a sample failed, so new beats looked queued but played silence, then either
  // sat quiet for 8 bars or skipped. Synth fallback below means they always make sound.
  function loadKit() {
    if (kitP || !ctx) return kitP;
    const load = async (file) => {
      const url = new URL(kitUrl(file), document.baseURI).href;
      const res = await fetch(url);
      if (!res.ok) throw new Error(file + ' ' + res.status);
      return await ctx.decodeAudioData(await res.arrayBuffer());
    };
    kitP = Promise.all([
      load('kick.ogg'), load('snare.ogg'), load('hat.ogg'), load('clap.ogg'),
      load('bass-c.ogg'), load('piano-c2.ogg'), load('piano-c3.ogg'), load('piano-c4.ogg'),
    ]).then(([kick, snare, hat, clap, bass, p2, p3, p4]) => {
      kit = { drums: { kick, snare, hat, clap }, bass, keys: { 48: p2, 60: p3, 72: p4 } };
      return kit;
    }).catch((e) => { console.warn('mochi beats kit failed, using synth', e); kit = null; return null; });
    return kitP;
  }
  function stopBeatSrcs() {
    const t = ctx?.currentTime || 0;
    for (const n of beatSrcs) {
      try { n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(Math.max(0.0001, n.g.gain.value), t); n.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03); n.src.stop(t + 0.04); } catch {}
    }
    beatSrcs.length = 0;
  }
  function playBuf(buf, t, dur, { rate = 1, vel = 0.7 } = {}) {
    if (!buf || !ctx) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const g = ctx.createGain(); const v = Math.max(0.0001, vel);
    g.gain.setValueAtTime(v, t);
    const end = t + Math.max(0.04, dur || buf.duration / Math.max(0.05, rate));
    g.gain.setValueAtTime(v, Math.max(t, end - 0.04)); g.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(g); g.connect(musicBus); src.start(t); src.stop(end + 0.02);
    beatSrcs.push({ src, g }); track(src); src.onended = () => { drop(src, g); liveNodes = Math.max(0, liveNodes - 1); };
  }
  function nearestKey(midi) {
    let best = 48; for (const r of [48, 60, 72]) if (Math.abs(r - midi) < Math.abs(best - midi)) best = r; return best;
  }
  function beatHit(kind, t, dur, vel127, midi) {
    const vel = Math.max(0.04, Math.min(1, (vel127 || 100) / 127));
    if (kit) {
      if (kind === 'kick' || kind === 'snare' || kind === 'hat' || kind === 'clap') { playBuf(kit.drums[kind], t, dur, { vel: vel * (kind === 'hat' ? 0.45 : 0.85) }); return; }
      if (kind === 'bass' && midi != null) { playBuf(kit.bass, t, dur, { rate: Math.pow(2, (midi - 48) / 12), vel: vel * 0.8 }); return; }
      if (kind === 'key' && midi != null) { const root = nearestKey(midi); playBuf(kit.keys[root], t, dur, { rate: Math.pow(2, (midi - root) / 12), vel: vel * 0.4 }); return; }
    }
    if (kind === 'kick') kick(t);
    else if (kind === 'snare') noiseHit(t, 0.12, 0.18, 1500);
    else if (kind === 'hat') noiseHit(t, 0.04, 0.06, 7000);
    else if (kind === 'clap') noiseHit(t, 0.1, 0.14, 2000);
    else if (kind === 'bass' && midi != null) tone(mtof(midi), t, dur, { wave: 'triangle', vol: 0.15, cutoff: 520 });
    else if (kind === 'key' && midi != null) tone(mtof(midi), t, dur, { wave: 'sine', vol: 0.05, cutoff: 1800, attack: 0.02 });
  }
  function lead(mood) { // per-mood melody instrument, loaded on demand, cached
    if (!inst) return null; const name = LEAD[mood] || 'acoustic_grand_piano';
    if (!leads.has(name)) { leads.set(name, null); inst.mk(name, 85).then((x) => leads.set(name, x)).catch(() => {}); }
    return leads.get(name);
  }
  function note(x, midi, t, dur, vel) { // play a sample, count it in liveNodes until it ends
    try { liveNodes++; let done = false; const end = () => { if (!done) { done = true; liveNodes = Math.max(0, liveNodes - 1); } };
      x.start({ note: midi, time: t, duration: dur, velocity: vel, onEnded: end }); setTimeout(end, (t - ctx.currentTime + dur + 3) * 1000); } catch { /* ignore */ }
  }
  function ensure() {
    if (ctx) return ctx; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination); musicBus = ctx.createGain(); sfxBus = ctx.createGain(); ambBus = ctx.createGain();
    const comp = ctx.createDynamicsCompressor(); musicBus.connect(comp); comp.connect(master); sfxBus.connect(master); ambBus.connect(master);
    noise = { hit: mkNoise(ctx, 0.12), tick: mkNoise(ctx, 0.04), short: mkNoise(ctx, 0.05), long: mkNoise(ctx, 0.55), spray: mkNoise(ctx, 0.6) };
    applyLevels(); // river fades in over ~2.5s on first start instead of starting at full volume
    ambBus.gain.cancelScheduledValues(ctx.currentTime); ambBus.gain.setValueAtTime(0, ctx.currentTime); ambBus.gain.linearRampToValueAtTime(ambLevel(), ctx.currentTime + 2.5);
    river(); loadSamples(); loadKit(); return ctx;
  }
  function ambLevel() { const s = settings.get(); return s.sfx * (s.river ?? 0.3) * 0.35; } // river default = 30% of the old level
  function fileVol() { const s = settings.get(); return s.mute ? 0 : s.master * s.music; }
  function applyLevels() {
    if (!ctx) return; const s = settings.get(); master.gain.value = s.mute ? 0 : s.master; musicBus.gain.value = s.music * 0.55; sfxBus.gain.value = s.sfx;
    const amb = ambLevel(); ambBus.gain.cancelScheduledValues(ctx.currentTime); ambBus.gain.setTargetAtTime(amb, ctx.currentTime, 0.08);
    const v = fileVol();
    if (audioEl) audioEl.volume = v;
    if (!bedFade && bedEl) bedEl.volume = v; // mid-fade, the rAF tick reads fileVol() so sliders still apply
  }
  function releaseAudio(el) {
    if (!el) return;
    try { el.onended = null; el.onerror = null; el.pause(); el.removeAttribute('src'); el.load(); } catch {}
  }
  function bedTrack(list, i) {
    const tracks = SOUNDTRACK[list || bedList] || SOUNDTRACK.day;
    if (!tracks.length) return null;
    const idx = ((i ?? bedIndex[list || bedList] ?? 0) % tracks.length + tracks.length) % tracks.length;
    return tracks[idx];
  }
  function makeAudio(file) {
    const el = new Audio(fileUrl(file)); el.preload = 'auto'; return el;
  }
  function prefetch(file, alt) {
    if (!file) return;
    if (prefetchKey === file || prefetchAltKey === file) return;
    if (alt) prefetchAltKey = file; else prefetchKey = file;
    // Warm HTTP / SW cache only. A second unplayed Audio() would also GET the file in some browsers
    // and would not actually download in headless Chrome. Play later with makeAudio (cache hit).
    fetch(fileUrl(file), { cache: 'force-cache' }).catch(() => {});
  }
  function prefetchUpcoming() {
    const list = SOUNDTRACK[bedList] || [];
    if (list.length > 1) {
      const nxt = bedTrack(bedList, nextIndex(bedList, bedIndex[bedList] || 0));
      if (nxt) prefetch(nxt.file, false);
    }
    // near dusk/dawn, also warm the first track of the playlist we would switch to
    if (skyHint && (skyHint.golden > 0.3 || (skyHint.night > 0.25 && skyHint.night < 0.7))) {
      const other = playlistForSky(skyHint, bedList);
      if (other !== bedList) {
        const f = bedTrack(other, bedIndex[other] || 0);
        if (f) prefetch(f.file, true);
      }
    }
  }
  function crossfade(outEl, inEl) {
    if (bedFade?.raf) cancelAnimationFrame(bedFade.raf);
    bedEl = inEl; inEl.volume = 0;
    const dur = 2500, t0 = performance.now();
    bedFade = { outEl, inEl };
    const tick = (now) => {
      if (!bedFade || bedFade.inEl !== inEl) return;
      const p = Math.min(1, (now - t0) / dur), v = fileVol();
      try { inEl.volume = v * p; } catch {}
      try { if (outEl) outEl.volume = v * (1 - p); } catch {}
      if (p < 1) bedFade.raf = requestAnimationFrame(tick);
      else { bedFade = null; if (outEl && outEl !== bedEl) releaseAudio(outEl); }
    };
    bedFade.raf = requestAnimationFrame(tick);
    inEl.play().catch(() => {});
  }
  function stopBed() {
    if (bedFade?.raf) cancelAnimationFrame(bedFade.raf);
    bedFade = null;
    releaseAudio(bedEl); bedEl = null;
    prefetchKey = null; prefetchAltKey = null;
  }
  function startBed({ fade = false } = {}) {
    if (!settings.get().musicOn) return;
    bedMode = true;
    const track = bedTrack();
    if (!track) return;
    const el = makeAudio(track.file);
    el.loop = false;
    el.onended = () => { if (bedEl === el || bedFade?.outEl === el) { bedIndex[bedList] = nextIndex(bedList, bedIndex[bedList] || 0); startBed({ fade: true }); } };
    el.onerror = () => { console.warn('soundtrack failed', track.file); };
    el.addEventListener('playing', () => prefetchUpcoming(), { once: true });
    if (fade && bedEl && bedEl !== el) crossfade(bedEl, el);
    else { releaseAudio(bedEl); bedEl = el; el.volume = fileVol(); el.play().catch(() => {}); }
    onChange(track);
    if (el.readyState >= 2) prefetchUpcoming();
  }
  function nextBed() {
    bedIndex[bedList] = nextIndex(bedList, bedIndex[bedList] || 0);
    startBed({ fade: true });
  }
  function afterUserSong() {
    stopSong();
    startBed({ fade: true });
  }
  function updateSky(sky) {
    if (!sky) return;
    skyHint = sky;
    const next = playlistForSky(sky, bedList);
    if (next === bedList) {
      if (bedMode && bedEl && !bedEl.paused) prefetchUpcoming();
      return;
    }
    bedList = next;
    if (bedMode && started && settings.get().musicOn && !audioEl && !beatPlaying && !timer) startBed({ fade: true });
  }
  function river() { // soft filtered-noise river ambience (one looping buffer, forever)
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 3; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; src.connect(f); f.connect(ambBus); src.start();
  }
  function track(src) {
    liveNodes++; // the caller's onended handler decrements
  }
  function tone(freq, t, dur, { wave = 'triangle', vol = 0.2, bus = musicBus, cutoff = 2400, attack = 0.01 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = wave; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(f); f.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
    track(o); o.onended = () => { drop(o, f, g); liveNodes = Math.max(0, liveNodes - 1); };
  }
  function noiseHit(t, dur, vol, hp, bus = musicBus) {
    const buf = dur <= 0.045 ? noise.tick : dur <= 0.08 ? noise.short : dur <= 0.2 ? noise.hit : dur <= 0.55 ? noise.long : noise.spray;
    const s = ctx.createBufferSource(); s.buffer = buf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; const g = ctx.createGain();
    // envelope so reused longer buffers still die on time
    const end = t + dur;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, end);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(end + 0.02);
    track(s); s.onended = () => { drop(s, f, g); liveNodes = Math.max(0, liveNodes - 1); };
  }
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.25);
    track(o); o.onended = () => { drop(o, g); liveNodes = Math.max(0, liveNodes - 1); };
  }

  function playSong(i) {
    stopBed(); stopSong(); if (!songs.length || !ensure()) return; bedMode = false; cur = ((i % songs.length) + songs.length) % songs.length; const song = songs[cur];
    const f = typeof song.file === 'string' && /^[\w.-]+\.(mp3|ogg|wav|m4a)$/i.test(song.file) ? song.file : null;
    if (isBeat(song)) playBeat(song);
    else if (f) { audioEl = new Audio('./music/' + encodeURIComponent(f)); audioEl.onended = () => afterUserSong(); audioEl.onerror = () => { audioEl = null; generate(song); }; applyLevels(); audioEl.play().catch(() => generate(song)); }
    else generate(song);
    onChange(song);
  }
  function generate(song) {
    const A = compose(song); const beat = 60 / A.bpm; const loops = 3; let bar = 0; const total = 8 * loops;
    const sched = () => { // schedule one bar ahead
      if (bar >= total) { timer = setTimeout(() => afterUserSong(), beat * 1000); return; }
      const t0 = Math.max(ctx.currentTime + 0.05, sched.next || 0); const b8 = bar % 8; const chordDeg = A.prog[Math.floor(b8 / 2) % A.prog.length];
      const moodName = moodOf(song.mood || song.title); const L = inst && lead(moodName);
      if (inst) { // sampled band: strummed guitar, bass line, mood lead
        const ch = [A.deg(chordDeg) - 12, A.deg(chordDeg), A.deg(chordDeg + 2), A.deg(chordDeg + 4), A.deg(chordDeg) + 12];
        const pat = A.bpm > 100 ? [1, 0, 1, 1, 0, 1, 1, 1] : A.bpm > 80 ? [1, 0, 1, 1, 0, 1, 1, 0] : [1, 0, 0, 1, 0, 0, 1, 0];
        pat.forEach((on, k) => { if (!on) return; const t = t0 + k * beat / 2 + (k % 2 ? A.swing * beat : 0); const down = k % 2 === 0;
          (down ? ch : [...ch].reverse()).forEach((m, s) => note(inst.guitar, m, t + s * 0.012, beat * 0.9, down ? 70 : 50)); });
        const bn = A.deg(chordDeg) - 12; note(inst.bass, bn, t0, beat * 1.7, 95); note(inst.bass, (bar % 2 ? bn + 7 : bn), t0 + beat * 2, beat * 1.7, 85);
        for (let k = 0; k < 4; k++) { const n = A.mel[(b8 * 4 + k) % A.mel.length]; const t = t0 + k * beat + (k % 2 ? A.swing * beat : 0); if (n != null && bar >= 1) { if (L) note(L, n, t, beat * 0.95, 80); else tone(mtof(n), t, beat * 0.9, { wave: 'triangle', vol: 0.09 }); } }
      } else {
      [0, 2, 4].forEach((k) => tone(mtof(A.deg(chordDeg + k)), t0, beat * 3.8, { wave: 'sine', vol: 0.05, cutoff: 900 + 1200 * A.mood.bright, attack: 0.2 }));
        tone(mtof(A.deg(chordDeg) - 12), t0, beat * 1.8, { wave: 'triangle', vol: 0.14, cutoff: 500 }); tone(mtof(A.deg(chordDeg) - 12), t0 + beat * 2, beat * 1.8, { wave: 'triangle', vol: 0.11, cutoff: 500 });
        for (let k = 0; k < 4; k++) { const n = A.mel[(b8 * 4 + k) % A.mel.length]; const t = t0 + k * beat + (k % 2 ? A.swing * beat : 0); if (n != null && bar >= 1) tone(mtof(n), t, beat * 0.9, { wave: A.mood.wave, vol: A.mood.wave === 'sawtooth' || A.mood.wave === 'square' ? 0.05 : 0.11, cutoff: 1500 + 2500 * A.mood.bright }); }
      }
      if (A.drums && bar >= 2) for (let k = 0; k < 4; k++) { const t = t0 + k * beat; if (k % 2 === 0) kick(t); else noiseHit(t, 0.12, inst ? 0.1 : 0.18, 1500); noiseHit(t + beat / 2, 0.04, inst ? 0.035 : 0.06, 7000); }
      sched.next = t0 + 4 * beat; bar++; timer = setTimeout(sched, Math.max(10, (sched.next - ctx.currentTime - 0.15) * 1000));
    };
    sched();
  }
  function playBeat(song) {
    const bpm = Math.max(60, Math.min(160, +song.bpm || 96));
    const stepDur = 60 / bpm / 4; // 16 steps = 1 bar of 16th notes
    const kicks = steps16(song.drums?.kick), snares = steps16(song.drums?.snare), hats = steps16(song.drums?.hat), claps = steps16(song.drums?.clap);
    const bass = bassNotes(song.bass), chords = chordBars(song.chords);
    const loops = 8; let bar = 0;
    const sched = () => {
      if (bar >= loops) { timer = setTimeout(() => afterUserSong(), stepDur * 16 * 1000); return; }
      const t0 = Math.max(ctx.currentTime + 0.05, sched.next || 0);
      for (let i = 0; i < 16; i++) {
        const t = t0 + i * stepDur;
        if (kicks[i]) beatHit('kick', t, 0.4, 110);
        if (snares[i]) beatHit('snare', t, 0.35, 100);
        if (hats[i]) beatHit('hat', t, 0.18, 70);
        if (claps[i]) beatHit('clap', t, 0.3, 90);
        if (bass[i] != null) beatHit('bass', t, stepDur * 1.8, 100, bass[i]);
        if (i % 4 === 0) (chords[Math.floor(i / 4) % chords.length] || []).forEach((m, s) => beatHit('key', t + s * 0.018, stepDur * 3.5, 72, m));
      }
      sched.next = t0 + 16 * stepDur; bar++;
      timer = setTimeout(sched, Math.max(10, (sched.next - ctx.currentTime - 0.2) * 1000));
    };
    beatPlaying = true;
    if (!ensure()) { beatPlaying = false; return; }
    loadKit(); // samples fill in as they land; first hits use the synth so the beat isn't silent on first play
    sched();
  }
  function stopSong() { beatPlaying = false; clearTimeout(timer); timer = null; stopBeatSrcs(); if (inst) { try { inst.guitar.stop(); inst.bass.stop(); leads.forEach((x) => x?.stop()); } catch {} } if (audioEl) { audioEl.pause(); audioEl = null; } }
  // little synth chirps for SFX
  function sfx(kind) { if (!ensure() || settings.get().sfx <= 0) return; const t = ctx.currentTime + 0.01;
    if (kind === 'hop') { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.09); o.frequency.exponentialRampToValueAtTime(1100, t + 0.16); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.25); track(o); o.onended = () => { drop(o, g); liveNodes = Math.max(0, liveNodes - 1); }; }
    else if (kind === 'click') tone(1200, t, 0.06, { wave: 'sine', vol: 0.12, bus: sfxBus });
    else if (kind === 'step') noiseHit(t, 0.05, 0.05, 2500, sfxBus);
    else if (kind === 'sizzle') noiseHit(t, 0.5, 0.08, 4000, sfxBus);
    else if (kind === 'hoot') { [0, 0.35, 0.55].forEach((d, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(i ? 360 : 330, t + d); o.frequency.exponentialRampToValueAtTime(300, t + d + 0.25); g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.3); o.connect(g); g.connect(sfxBus); o.start(t + d); o.stop(t + d + 0.35); track(o); o.onended = () => { drop(o, g); liveNodes = Math.max(0, liveNodes - 1); }; }); }
    else if (kind === 'clang') { [880, 1320, 1760].forEach((f) => tone(f, t, 0.5, { wave: 'square', vol: 0.05, bus: sfxBus, cutoff: 5000 })); }
    else if (kind === 'spray') noiseHit(t, 0.6, 0.12, 2000, sfxBus);
    else if (kind === 'bang') { noiseHit(t, 0.22, 0.2, 300, sfxBus); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18); g.gain.setValueAtTime(0.28, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.25); o.onended = () => { o.disconnect(); g.disconnect(); }; }
    else if (kind === 'ping') { tone(2350, t, 0.55, { wave: 'sine', vol: 0.09, bus: sfxBus, cutoff: 8000 }); tone(3520, t, 0.3, { wave: 'sine', vol: 0.04, bus: sfxBus, cutoff: 8000 }); }
    else if (kind === 'tink') { tone(1650, t, 0.18, { wave: 'triangle', vol: 0.08, bus: sfxBus, cutoff: 6000 }); noiseHit(t, 0.05, 0.05, 5000, sfxBus); }
    else if (kind === 'clay') noiseHit(t, 0.12, 0.12, 6000, sfxBus);
    else if (kind === 'thunk') { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.09); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.16); track(o); o.onended = () => { drop(o, g); liveNodes = Math.max(0, liveNodes - 1); }; noiseHit(t, 0.04, 0.06, 1800, sfxBus); }
    else if (kind === 'chop') { tone(330, t, 0.09, { wave: 'triangle', vol: 0.2, bus: sfxBus, cutoff: 1500 }); tone(165, t, 0.14, { wave: 'sine', vol: 0.16, bus: sfxBus, cutoff: 900 }); noiseHit(t, 0.06, 0.09, 1100, sfxBus); } // axe bites wood: woody knock + chip crackle
    else if (kind === 'clink') { tone(2200, t, 0.16, { wave: 'triangle', vol: 0.1, bus: sfxBus, cutoff: 7000 }); tone(1480, t, 0.22, { wave: 'sine', vol: 0.08, bus: sfxBus, cutoff: 5000 }); noiseHit(t, 0.04, 0.12, 4200, sfxBus); } // pickaxe on rock: bright metallic ping + grit
    else if (kind === 'clonk') { tone(240, t, 0.1, { wave: 'square', vol: 0.05, bus: sfxBus, cutoff: 900 }); noiseHit(t, 0.08, 0.1, 700, sfxBus); } // a glancing miss on the rock
    else if (kind === 'pluck') { tone(880, t, 0.08, { wave: 'sine', vol: 0.1, bus: sfxBus, cutoff: 4000 }); tone(1320, t + 0.05, 0.1, { wave: 'sine', vol: 0.08, bus: sfxBus, cutoff: 4000 }); } // foraging: a little pop as a berry comes off
    else if (kind === 'crack') { noiseHit(t, 0.3, 0.1, 2600, sfxBus); noiseHit(t + 0.09, 0.12, 0.08, 1600, sfxBus); tone(520, t, 0.2, { wave: 'sawtooth', vol: 0.03, bus: sfxBus, cutoff: 1400 }); } // timber! the trunk splinters
    else if (kind === 'thud') { noiseHit(t, 0.35, 0.16, 140, sfxBus); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.32); g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.45); track(o); o.onended = () => { drop(o, g); liveNodes = Math.max(0, liveNodes - 1); }; } // the tree hits the ground
  }
  // looping bush-plane engine (prop rumble + band-passed noise)
  let eng = null;
  function engine(on, rpm = 0.6) {
    if (!ensure() || settings.get().sfx <= 0) { if (!on && eng) { try { eng.src.stop(); eng.osc.stop(); } catch {} eng = null; } return; }
    const t = ctx.currentTime;
    if (!on) {
      if (!eng) return;
      try { eng.gain.gain.cancelScheduledValues(t); eng.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); } catch {}
      const nodes = eng; eng = null;
      setTimeout(() => { try { nodes.src.stop(); nodes.osc.stop(); } catch {} }, 400);
      return;
    }
    if (!eng) {
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 90; bp.Q.value = 0.65;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 70;
      const og = ctx.createGain(); og.gain.value = 0.035;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      src.connect(bp); bp.connect(g); osc.connect(og); og.connect(g); g.connect(sfxBus);
      src.start(); osc.start();
      eng = { src, osc, bp, gain: g };
    }
    const vol = 0.07 + 0.1 * Math.max(0, Math.min(1, rpm));
    eng.gain.gain.cancelScheduledValues(t); eng.gain.gain.linearRampToValueAtTime(vol, t + 0.2);
    eng.osc.frequency.setTargetAtTime(55 + rpm * 80, t, 0.15);
    eng.bp.frequency.setTargetAtTime(80 + rpm * 180, t, 0.15);
  }
    // browsers only allow audio after a user gesture
  const kick0 = () => { if (started) return; started = true; if (!ensure()) return; ctx.resume(); if (settings.get().musicOn) startBed(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => addEventListener(e, kick0, { once: true, passive: true }));
  function suspend() { clearTimeout(timer); timer = null; engine(false); try { ctx?.suspend?.(); } catch {} if (audioEl) try { audioEl.pause(); } catch {} if (bedEl) try { bedEl.pause(); } catch {} }
  function resume() {
    if (!ctx) return;
    try { ctx.resume(); } catch {}
    const s = settings.get();
    if (!s.musicOn || !started) return;
    if (timer || audioEl || beatPlaying) {
      if (audioEl && audioEl.paused) audioEl.play().catch(() => {});
      return;
    }
    if (bedEl) { if (bedEl.paused) bedEl.play().catch(() => {}); return; }
    startBed();
  }
  return {
    songs, get started() { return started; }, get current() { return (bedMode && bedTrack()) || songs[cur] || null; },
    get playing() { return !!(timer || audioEl || beatPlaying || (bedEl && !bedEl.paused) || bedFade); },
    get liveNodes() { return liveNodes; },
    sync(st) {
      const next = [], seen = new Set();
      const add = (x) => { if (!x || !(x.title || x.file || isBeat(x))) return; const id = x.id || x.title; if (seen.has(id)) return; seen.add(id); next.push(x); };
      for (const x of (st?.music?.songs || [])) add(x);
      for (const x of (st?.beats || [])) add(x);
      songs.splice(0, songs.length, ...next);
      if (cur >= songs.length) cur = Math.max(0, songs.length - 1);
      libFn?.(songs);
    },
    playId(id) { const i = songs.findIndex((x) => x.id === id || x.title === id); if (i >= 0) { started = true; ctx?.resume(); playSong(i); } },
    next() { started = true; ctx?.resume(); if (bedMode || !(timer || audioEl || beatPlaying)) nextBed(); else playSong(cur + 1); },
    play(i = cur) { started = true; ctx?.resume(); playSong(i); }, stop() { stopSong(); stopBed(); onChange(null); },
    suspend, resume, engine, update: updateSky,
    onChange(fn) { onChange = fn; }, onLibrary(fn) { libFn = fn; }, applyLevels, sfx,
    setEnabled(on) { if (!on) { stopSong(); stopBed(); onChange(null); return; } if (started && !this.playing) startBed(); },
  };
}

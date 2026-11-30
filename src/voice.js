// Swappable in-browser voice for Mochi's *chat replies only*.
// Default backend: Piper WASM en_US-ryan-medium + the round-4 #1 warm EQ (no pitch shift).
// Lazy-loaded on first spoken reply and cached in the Cache API. Failures stay silent (text already shows).

import { createPiperRyanBackend } from './voices/piper-ryan.js';

export const MAX_CHARS = 320;
const PEAK = 0.89; // ~-1.1 dBFS, same as the approved sample

// Round 4 #1 warm EQ (Web Audio biquads). Applied in an OfflineAudioContext so playback and export match.
export const WARM_EQ = [
  { type: 'highpass', frequency: 70, Q: 0.707 },
  { type: 'lowshelf', frequency: 180, gain: 3 },
  { type: 'peaking', frequency: 250, gain: 1.5, Q: 0.9 },
  { type: 'peaking', frequency: 3000, gain: -3, Q: 1.1 },
  { type: 'peaking', frequency: 4500, gain: -2.5, Q: 1.3 },
  { type: 'peaking', frequency: 6500, gain: -3.5, Q: 2.0 },
  { type: 'highshelf', frequency: 10000, gain: -1 },
];

export function stripSpeakText(s) {
  return String(s ?? '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Emoji_Modifier_Base}\uFE0F\u200D\u20E3]/gu, '')
    .replace(/[\uFFFD]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function clipSpeakText(s, max = MAX_CHARS) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return ((sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,:;]+$/, '') + '…');
}

function peakNormalize(pcm, peak = PEAK) {
  let m = 0;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i]);
    if (a > m) m = a;
  }
  if (m < 1e-6) return pcm;
  const g = peak / m;
  if (Math.abs(g - 1) < 0.01) return pcm;
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * g;
  return out;
}

function applyBiquad(ctx, input, spec) {
  const n = ctx.createBiquadFilter();
  n.type = spec.type;
  if (spec.frequency != null) n.frequency.value = spec.frequency;
  if (spec.Q != null) n.Q.value = spec.Q;
  if (spec.gain != null) n.gain.value = spec.gain;
  input.connect(n);
  return n;
}

export async function applyWarmEq(pcm, sampleRate, eq = WARM_EQ) {
  if (!pcm || !pcm.length) return pcm;
  const Ctor = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctor) return peakNormalize(pcm);
  const ctx = new Ctor(1, pcm.length, sampleRate);
  const buf = ctx.createBuffer(1, pcm.length, sampleRate);
  buf.getChannelData(0).set(pcm);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  let node = src;
  for (const spec of eq) node = applyBiquad(ctx, node, spec);
  node.connect(ctx.destination);
  src.start(0);
  const rendered = await ctx.startRendering();
  return peakNormalize(rendered.getChannelData(0).slice());
}

export function encodeWav(pcm, sampleRate) {
  const n = pcm.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const view = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); w(36, 'data'); view.setUint32(40, n * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++, o += 2) {
    const x = pcm[i];
    const s = x <= -1 ? -32768 : x >= 1 ? 32767 : (x * 32767) | 0;
    view.setInt16(o, s, true);
  }
  return new Uint8Array(buf);
}

/**
 * @param {ReturnType<import('./settings.js').createSettings>} settings
 * @param {{ backend?: { load: Function, synthesize: Function, info?: Function } }} [opts]
 */
export function createVoice(settings, { backend } = {}) {
  const engine = backend || createPiperRyanBackend();
  let gen = 0;
  let ctx = null, gain = null, current = null;
  let loadPromise = null;

  function level() {
    const s = settings.get();
    if (s.mute || !s.voiceOn) return 0;
    return Math.max(0, Math.min(1, (s.voice ?? 0.8) * (s.master ?? 0.7)));
  }

  function ensureCtx() {
    if (ctx) return ctx;
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio is unavailable');
    ctx = new Ctor();
    gain = ctx.createGain();
    gain.gain.value = level();
    gain.connect(ctx.destination);
    return ctx;
  }

  function applyGain() {
    if (!gain || !ctx) return;
    const v = level();
    try { gain.gain.setTargetAtTime(v, ctx.currentTime, 0.04); } catch { gain.gain.value = v; }
  }

  function halt() {
    if (!current) return;
    try { current.onended = null; current.stop(); } catch {}
    try { current.disconnect(); } catch {}
    current = null;
  }

  function stop() { gen += 1; halt(); }

  // Call from a user gesture (chat submit) so the AudioContext can resume after the network wait.
  function prepare() {
    try { const c = ensureCtx(); c.resume?.(); applyGain(); } catch {}
  }

  async function preload() {
    if (!loadPromise) {
      loadPromise = engine.load().catch((e) => { loadPromise = null; throw e; });
    }
    return loadPromise;
  }

  async function render(text) {
    const clean = clipSpeakText(stripSpeakText(text));
    if (!clean) return null;
    await preload();
    const { pcm, sampleRate } = await engine.synthesize(clean);
    if (!pcm || !pcm.length) return null;
    const out = await applyWarmEq(pcm, sampleRate);
    return { pcm: out, sampleRate, text: clean };
  }

  async function speak(text) {
    const my = ++gen;
    const s = settings.get();
    if (!s.voiceOn || s.mute || (s.voice ?? 0.8) <= 0 || (s.master ?? 0.7) <= 0) return;
    try {
      const rendered = await render(text);
      if (my !== gen) return; // stale-line cutoff
      if (!rendered) return;
      const c = ensureCtx();
      try { await c.resume(); } catch {}
      if (my !== gen) return;
      halt();
      applyGain();
      const buf = c.createBuffer(1, rendered.pcm.length, rendered.sampleRate);
      buf.getChannelData(0).set(rendered.pcm);
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      current = src;
      src.onended = () => { if (current === src) current = null; };
      src.start(0);
    } catch (e) {
      console.warn('mochi voice fell back to text only:', e?.message || e);
    }
  }

  async function renderToWav(text) {
    const rendered = await render(text);
    if (!rendered) return null;
    return encodeWav(rendered.pcm, rendered.sampleRate);
  }

  settings.on((_s, patch) => {
    if (!patch) return;
    if ('voice' in patch || 'master' in patch || 'mute' in patch || 'voiceOn' in patch) applyGain();
    if (patch.voiceOn === false || patch.mute === true) stop();
  });

  return {
    speak, stop, prepare, preload, renderToWav, render,
    strip: stripSpeakText, clip: clipSpeakText,
    get generation() { return gen; },
    info: () => ({ backend: engine.info?.() || { id: engine.id }, maxChars: MAX_CHARS, eq: WARM_EQ, peak: PEAK }),
  };
}

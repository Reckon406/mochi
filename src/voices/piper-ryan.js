// Piper WASM backend: en_US-ryan-medium (round 4 #1 scales). Swappable: createVoice({ backend }).
// Assets are lazy-fetched and stored in the Cache API (the 61 MB ONNX is not in the repo).

const CACHE = 'mochi-voice-v1';
const PHONEMIZE_BASE = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/';
const ORT_VER = '1.18.0';
const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
const HF_MODEL = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/ryan/medium/en_US-ryan-medium.onnx';

// Round 4 #1 inference (native pitch; slightly slower, default noise_w).
export const RYAN_MEDIUM = {
  id: 'en_US-ryan-medium',
  sampleRate: 22050,
  espeak: 'en-us',
  noiseScale: 0.5,
  lengthScale: 1.05,
  noiseW: 0.333,
  sentenceSilence: 0.32,
};

export function localModelUrl() {
  try { return new URL('voices/en_US-ryan-medium.onnx', document.baseURI).href; } catch { return './voices/en_US-ryan-medium.onnx'; }
}

export async function cachedFetch(url, { timeout = 180000 } = {}) {
  const ac = new AbortController();
  const to = setTimeout(() => ac.abort(), timeout);
  try {
    let cache = null;
    try { cache = await caches.open(CACHE); const hit = await cache.match(url); if (hit) return hit; } catch {}
    const r = await fetch(url, { signal: ac.signal, mode: 'cors' });
    if (r.ok && cache) { try { await cache.put(url, r.clone()); } catch {} }
    return r;
  } finally { clearTimeout(to); }
}

async function cachedBuffer(url) {
  const r = await cachedFetch(url);
  if (!r || !r.ok) throw new Error(`voice fetch ${r ? r.status : 'fail'} ${url}`);
  return r.arrayBuffer();
}

async function loadScript(src) {
  if ([...document.scripts].some((s) => s.src === src)) {
    await new Promise((r) => setTimeout(r, 0));
    return;
  }
  await new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('failed to load ' + src));
    document.head.appendChild(el);
  });
}

async function loadOrt() {
  if (!globalThis.ort) await loadScript(ORT_BASE + 'ort.min.js');
  const ort = globalThis.ort;
  if (!ort) throw new Error('onnxruntime-web did not load');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.simd = true;
  ort.env.wasm.wasmPaths = ORT_BASE;
  return ort;
}

async function loadPhonemizeFactory() {
  if (typeof globalThis.createPiperPhonemize === 'function') return globalThis.createPiperPhonemize;
  await loadScript(PHONEMIZE_BASE + 'piper_phonemize.js');
  const fn = globalThis.createPiperPhonemize;
  if (typeof fn !== 'function') throw new Error('piper phonemizer did not load');
  return fn;
}

function isLocalDev() {
  try { return /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i.test(location.hostname); } catch { return false; }
}

async function resolveModelBuffer() {
  // public/voices/*.onnx is gitignored and is not shipped to GitHub Pages.
  // Production always fetches from Hugging Face (Cache API on repeat visits).
  // Local dev may use a copy under public/voices first so we don't hit the network.
  const urls = isLocalDev() ? [localModelUrl(), HF_MODEL] : [HF_MODEL];
  let last = null;
  for (const url of urls) {
    try {
      const buf = await cachedBuffer(url);
      if (buf && buf.byteLength > 1_000_000) return { buf, url, bytes: buf.byteLength };
    } catch (e) { last = e; }
  }
  throw last || new Error('Piper ryan-medium model unavailable');
}

async function phonemize(text, espeak) {
  const factory = await loadPhonemizeFactory();
  const wasmUrl = PHONEMIZE_BASE + 'piper_phonemize.wasm';
  const dataUrl = PHONEMIZE_BASE + 'piper_phonemize.data';
  // Warm the Cache API (Emscripten still fetches the URL; the browser HTTP cache + this help repeat visits).
  try { await Promise.all([cachedFetch(wasmUrl), cachedFetch(dataUrl)]); } catch {}
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, v) => { if (done) return; done = true; fn(v); };
    const timer = setTimeout(() => finish(reject, new Error('phonemize timed out')), 25000);
    factory({
      print(data) {
        try {
          const j = JSON.parse(data);
          if (j && Array.isArray(j.phoneme_ids)) { clearTimeout(timer); finish(resolve, j.phoneme_ids); }
        } catch {}
      },
      printErr(msg) { if (typeof msg === 'string' && /fatal|error:/i.test(msg)) console.warn('piper phonemize:', msg); },
      locateFile(url) {
        if (String(url).endsWith('.wasm')) return wasmUrl;
        if (String(url).endsWith('.data')) return dataUrl;
        return PHONEMIZE_BASE + url;
      },
    }).then((mod) => {
      try {
        mod.callMain(['-l', espeak, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
        // If print already fired, we're done. If callMain returned without print, wait for the timer.
      } catch (e) { if (!done) { clearTimeout(timer); finish(reject, e); } }
    }).catch((e) => { clearTimeout(timer); finish(reject, e); });
  });
}

function splitSentences(text) {
  const parts = String(text).split(/(?<=[.!?])(?:\s+|$)/).map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts : [String(text).trim()].filter(Boolean);
}

function concatWithSilence(chunks, sr, silenceSec) {
  const gap = Math.max(0, Math.round(sr * silenceSec));
  let n = 0;
  for (let i = 0; i < chunks.length; i++) n += chunks[i].length + (i < chunks.length - 1 ? gap : 0);
  const out = new Float32Array(n);
  let o = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], o); o += chunks[i].length;
    if (i < chunks.length - 1) o += gap;
  }
  return out;
}

function i64(arr) { return BigInt64Array.from(arr, (n) => BigInt(n)); }

/**
 * @returns {{ load: () => Promise<void>, synthesize: (text: string) => Promise<{ pcm: Float32Array, sampleRate: number }>, info: () => object }}
 */
export function createPiperRyanBackend() {
  const cfg = RYAN_MEDIUM;
  let session = null;
  let ort = null;
  let modelInfo = { url: '', bytes: 0 };
  let loadPromise = null;

  async function load() {
    if (session) return;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      const [ortMod, model] = await Promise.all([loadOrt(), resolveModelBuffer()]);
      ort = ortMod;
      modelInfo = { url: model.url, bytes: model.bytes };
      session = await ort.InferenceSession.create(model.buf, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      // Warm phonemizer wasm/.data in parallel-ish after model is ready (first speak still creates the instance).
      try { await Promise.all([cachedFetch(PHONEMIZE_BASE + 'piper_phonemize.wasm'), cachedFetch(PHONEMIZE_BASE + 'piper_phonemize.data'), loadPhonemizeFactory()]); } catch {}
    })();
    try { await loadPromise; } catch (e) { loadPromise = null; throw e; }
  }

  async function infer(ids) {
    if (!ids || !ids.length) return new Float32Array(0);
    const feeds = {
      input: new ort.Tensor('int64', i64(ids), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', i64([ids.length]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([cfg.noiseScale, cfg.lengthScale, cfg.noiseW]), [3]),
    };
    const out = await session.run(feeds);
    const tens = out.output || out[Object.keys(out)[0]];
    const data = tens.data;
    return data instanceof Float32Array ? data : Float32Array.from(data);
  }

  async function synthesize(text) {
    await load();
    const sentences = splitSentences(text);
    const chunks = [];
    for (const s of sentences) {
      const ids = await phonemize(s, cfg.espeak);
      const pcm = await infer(ids);
      if (pcm && pcm.length) chunks.push(pcm);
    }
    const pcm = concatWithSilence(chunks, cfg.sampleRate, cfg.sentenceSilence);
    return { pcm, sampleRate: cfg.sampleRate };
  }

  return {
    id: cfg.id,
    load,
    synthesize,
    info: () => ({ ...cfg, model: modelInfo }),
  };
}

export const VOICE_ASSET_URLS = {
  phonemizeJs: PHONEMIZE_BASE + 'piper_phonemize.js',
  phonemizeWasm: PHONEMIZE_BASE + 'piper_phonemize.wasm',
  phonemizeData: PHONEMIZE_BASE + 'piper_phonemize.data',
  ortJs: ORT_BASE + 'ort.min.js',
  ortWasm: ORT_BASE,
  modelHf: HF_MODEL,
};

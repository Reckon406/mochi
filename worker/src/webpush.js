// mochi-brain Web Push: free native browser push (VAPID, RFC 8292 + RFC 8291 aes128gcm) using only Web Crypto.
// Runs alongside the ntfy phone pings (notify.js); nothing here replaces or disables ntfy.
// Secrets: VAPID_PUBLIC_KEY (base64url uncompressed P-256 point, 87 chars), VAPID_PRIVATE_KEY (base64url 32-byte scalar d,
// or a JWK JSON string), VAPID_SUBJECT (mailto:... or https://...). Set with `wrangler secret put`, never in front-end code.

export const PUSH_SUBS_KEY = 'pushSubs';
export const PUSH_SUBS_CAP = 500;
export const WORLD_URL = 'https://reckon406.github.io/mochi/';
const te = new TextEncoder();

// ── base64url ──
export function b64uEncode(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64uDecode(str) {
  let s = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('bad base64url');
  while (s.length % 4) s += '=';
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const concat = (...arrs) => { const n = arrs.reduce((a, x) => a + x.length, 0); const o = new Uint8Array(n); let p = 0; for (const a of arrs) { o.set(a, p); p += a.length; } return o; };

// ── config ──
export function vapidPublicKey(env) {
  const k = String(env?.VAPID_PUBLIC_KEY || '').trim();
  if (!k) return null;
  try { const b = b64uDecode(k); return b.length === 65 && b[0] === 4 ? b64uEncode(b) : null; } catch { return null; }
}
export function webPushEnabled(env) {
  return !!vapidPublicKey(env) && !!String(env?.VAPID_PRIVATE_KEY || '').trim() && String(env?.WEBPUSH_ENABLED || '1') !== '0';
}
function vapidSubject(env) {
  const s = String(env?.VAPID_SUBJECT || '').trim();
  return /^(mailto:|https:\/\/)/.test(s) ? s : 'mailto:mochiworld406@gmail.com';
}
async function importVapidPrivate(env) {
  const raw = String(env.VAPID_PRIVATE_KEY || '').trim();
  const pub = b64uDecode(vapidPublicKey(env));
  let jwk;
  if (raw.startsWith('{')) { const j = JSON.parse(raw); jwk = { kty: 'EC', crv: 'P-256', x: j.x, y: j.y, d: j.d }; }
  else jwk = { kty: 'EC', crv: 'P-256', x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), d: b64uEncode(b64uDecode(raw)) };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

// ── RFC 8292 VAPID ──
export async function vapidAuthHeader(env, endpoint, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const header = b64uEncode(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64uEncode(te.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapidSubject(env) })));
  const unsigned = header + '.' + claims;
  const key = await importVapidPrivate(env);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(unsigned)));
  return 'vapid t=' + unsigned + '.' + b64uEncode(sig) + ', k=' + vapidPublicKey(env);
}

// ── RFC 8291 aes128gcm ──
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
// opts (tests only): { salt, asKeyPair } to reproduce the RFC 8291 Appendix A vector.
export async function encryptPayload(uaPublicB64, authB64, plaintext, opts = {}) {
  const uaPublic = typeof uaPublicB64 === 'string' ? b64uDecode(uaPublicB64) : uaPublicB64;
  const authSecret = typeof authB64 === 'string' ? b64uDecode(authB64) : authB64;
  const pt = typeof plaintext === 'string' ? te.encode(plaintext) : plaintext;
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('bad p256dh');
  if (authSecret.length !== 16) throw new Error('bad auth');
  if (pt.length > 3993) throw new Error('payload too big');
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const as = opts.asKeyPair || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  // IKM = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, 32)
  const keyInfo = concat(te.encode('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdh, keyInfo, 32);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, concat(te.encode('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdf(salt, ikm, concat(te.encode('Content-Encoding: nonce'), new Uint8Array([0])), 12);
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const record = concat(pt, new Uint8Array([2])); // single (last) record: padding delimiter 0x02
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, record));
  const rs = new Uint8Array(4); new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

// ── subscriptions ──
const PUSH_HOSTS = [
  /(^|\.)fcm\.googleapis\.com$/i, /(^|\.)android\.googleapis\.com$/i,
  /(^|\.)push\.services\.mozilla\.com$/i, /(^|\.)push\.apple\.com$/i,
  /(^|\.)notify\.windows\.com$/i, /(^|\.)wns\.windows\.com$/i,
];
export function validateSubscription(body) {
  const s = body && typeof body === 'object' ? (body.subscription && typeof body.subscription === 'object' ? body.subscription : body) : null;
  if (!s) return { ok: false, error: 'missing subscription' };
  const endpoint = String(s.endpoint || '');
  if (!endpoint || endpoint.length > 1024) return { ok: false, error: 'bad endpoint' };
  let u; try { u = new URL(endpoint); } catch { return { ok: false, error: 'bad endpoint' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'endpoint must be https' };
  if (!PUSH_HOSTS.some((rx) => rx.test(u.hostname))) return { ok: false, error: 'unknown push service' };
  const p256dh = String(s.keys?.p256dh || ''), auth = String(s.keys?.auth || '');
  try {
    const p = b64uDecode(p256dh); if (p.length !== 65 || p[0] !== 4) return { ok: false, error: 'bad keys.p256dh' };
    const a = b64uDecode(auth); if (a.length !== 16) return { ok: false, error: 'bad keys.auth' };
  } catch { return { ok: false, error: 'bad keys' }; }
  return { ok: true, sub: { endpoint, keys: { p256dh: b64uEncode(b64uDecode(p256dh)), auth: b64uEncode(b64uDecode(auth)) } } };
}
export function validEndpointOnly(body) {
  const e = String((body && (body.endpoint || body.subscription?.endpoint)) || '');
  try { const u = new URL(e); return u.protocol === 'https:' && e.length <= 1024 ? e : null; } catch { return null; }
}
export function upsertSub(list, sub, now = Date.now(), cap = PUSH_SUBS_CAP) {
  const arr = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.endpoint === 'string' && x.endpoint !== sub.endpoint);
  const prev = (Array.isArray(list) ? list : []).find((x) => x && x.endpoint === sub.endpoint);
  const rec = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, at: prev?.at || now, updated: now };
  // frequency + per-day counters survive re-subscribes (the app re-sends its subscription on every toggle-on)
  const f = isPushFreq(sub.freq) ? parseFreq(sub.freq) : prev?.freq;
  if (isPushFreq(f)) rec.freq = f;
  for (const k of ['evDay', 'evCount', 'lastSentAt']) if (prev && prev[k] !== undefined) rec[k] = prev[k];
  arr.push(rec);
  arr.sort((a, b) => (a.at || 0) - (b.at || 0));
  return arr.length > cap ? arr.slice(arr.length - cap) : arr; // prune oldest
}
export function removeSub(list, endpoint) {
  const arr = Array.isArray(list) ? list : [];
  const out = arr.filter((x) => x && x.endpoint !== endpoint);
  return { list: out, removed: arr.length - out.length };
}

// ── sending ──
export async function sendWebPush(env, sub, payload, { ttl = 86400, urgency = 'normal', fetchFn = fetch, timeout = 10000 } = {}) {
  try {
    const body = await encryptPayload(sub.keys.p256dh, sub.keys.auth, typeof payload === 'string' ? payload : JSON.stringify(payload));
    const authz = await vapidAuthHeader(env, sub.endpoint);
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), timeout);
    const r = await fetchFn(sub.endpoint, {
      method: 'POST', signal: ac.signal,
      headers: { Authorization: authz, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: urgency },
      body,
    }).finally(() => clearTimeout(to));
    return { ok: r.status >= 200 && r.status < 300, status: r.status, gone: r.status === 404 || r.status === 410 };
  } catch (e) { return { ok: false, status: 0, gone: false, error: String(e?.message || e) }; }
}

// send to every stored subscriber; drops subscriptions the push service says are gone (404/410). Returns counts + survivors.
export async function broadcastWebPush(env, subs, payload, opts = {}) {
  const list = Array.isArray(subs) ? subs : [];
  const res = { total: list.length, ok: 0, failed: 0, pruned: 0 };
  if (!webPushEnabled(env) || !list.length) return { ...res, list, skipped: !webPushEnabled(env) ? 'VAPID keys not set' : 'no subscribers' };
  const keep = [];
  const shouldSend = typeof opts.shouldSend === 'function' ? opts.shouldSend : null;
  // opts.shouldSend(sub) -> false keeps that subscriber but skips the send (used for per-subscriber frequency)
  const targets = [], skipped = [];
  for (const s of list) (shouldSend && !shouldSend(s) ? skipped : targets).push(s);
  res.skipped = skipped.length;
  for (const s of skipped) keep.push(s);
  for (let i = 0; i < targets.length; i += 10) {
    const chunk = targets.slice(i, i + 10);
    const rs = await Promise.all(chunk.map((s) => sendWebPush(env, s, payload, opts)));
    rs.forEach((r, k) => { if (r.gone) { res.pruned++; opts.onResult?.(chunk[k], r); } else { keep.push(chunk[k]); if (r.ok) res.ok++; else res.failed++; opts.onResult?.(chunk[k], r); } });
  }
  return { ...res, list: keep };
}

// ── notification frequency (per subscription) ──
// all        = every event batch + the 7 PM recap (today's behaviour; default for existing subscribers)
// highlights = big-moment event batches (songs, beats, paintings, disc, juniper, goals, treehouse) + the 7 PM recap;
//              skips batches made only of smaller stuff (big fish, gazette, biscuit)
// few        = at most FEW_EVENT_MAX event batches per MT day + the 7 PM recap
// daily      = only the 7 PM daily recap
export const PUSH_FREQS = ['all', 'highlights', 'few', 'daily'];
export const DEFAULT_FREQ = 'all';
export const FEW_EVENT_MAX = 2;
export const HIGHLIGHT_KINDS = ['song', 'beat', 'art', 'disc', 'crush', 'goal', 'treehouse'];

// returns the preset if valid, otherwise null
export function parseFreq(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return PUSH_FREQS.includes(s) ? s : null;
}
export const isPushFreq = (v) => parseFreq(v) !== null;
export const subFreq = (s) => parseFreq(s?.freq) || DEFAULT_FREQ;

// read an optional freq from a request body: { present, ok, freq }
export function readFreq(body) {
  if (!body || typeof body !== 'object' || body.freq === undefined || body.freq === null) return { present: false, ok: true };
  const f = parseFreq(body.freq);
  return f ? { present: true, ok: true, freq: f } : { present: true, ok: false, error: 'freq must be one of: ' + PUSH_FREQS.join(', ') };
}

export function setSubFreq(list, endpoint, freq) {
  const arr = Array.isArray(list) ? list : [];
  let found = false;
  const out = arr.map((x) => { if (x && x.endpoint === endpoint) { found = true; return { ...x, freq }; } return x; });
  return { list: out, found };
}

export function freqCounts(list) {
  const c = Object.fromEntries(PUSH_FREQS.map((f) => [f, 0]));
  for (const s of Array.isArray(list) ? list : []) if (s) c[subFreq(s)]++;
  return c;
}

// should this subscriber get this push? kind: 'event' | 'recap' | 'test'. date = MT date string.
export function wantsPush(sub, kind, { kinds = [], date = null } = {}) {
  if (kind === 'test') return true;
  const f = subFreq(sub);
  if (kind === 'recap' || f === 'all') return true;
  if (f === 'daily') return false;
  if (kind !== 'event') return true;
  if (f === 'highlights') return (kinds || []).some((k) => HIGHLIGHT_KINDS.includes(k));
  if (f === 'few') return !(sub.evDay === date && (sub.evCount || 0) >= FEW_EVENT_MAX);
  return true;
}

// count a delivered event batch against the 'few' daily cap
export function noteEventSent(sub, date, now = Date.now()) {
  if (subFreq(sub) !== 'few') return sub;
  return { ...sub, evDay: date, evCount: (sub.evDay === date ? (sub.evCount || 0) : 0) + 1, lastSentAt: now };
}

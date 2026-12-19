// node --test test/webpush.test.mjs — offline; mocks fetch; never contacts a real push service.
import { register } from 'node:module';
register('./loader/cf.mjs', import.meta.url);
import test from 'node:test';
import assert from 'node:assert/strict';
import { b64uEncode, b64uDecode, encryptPayload, vapidAuthHeader, validateSubscription, upsertSub, removeSub, broadcastWebPush, webPushEnabled, PUSH_SUBS_KEY } from '../src/webpush.js';

const te = new TextEncoder(), td = new TextDecoder();
const clean = (s) => s.replace(/\s+/g, '');

async function vapidEnv() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { env: { VAPID_PUBLIC_KEY: b64uEncode(pub), VAPID_PRIVATE_KEY: jwk.d, VAPID_SUBJECT: 'mailto:mochiworld406@gmail.com' }, kp, jwk };
}
async function subscriber() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { kp, pub, auth, sub: (endpoint) => ({ endpoint, keys: { p256dh: b64uEncode(pub), auth: b64uEncode(auth) } }) };
}
// independent receiver-side decryption (RFC 8291), from the subscriber's private key
async function decrypt(body, ua, auth) {
  const salt = body.slice(0, 16), idlen = body[20], asPublic = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.kp.privateKey, 256));
  const hkdf = async (salt, ikm, info, len) => { const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8)); };
  const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const ikm = await hkdf(auth, ecdh, cat(te.encode('WebPush: info\0'), ua.pub, asPublic), 32);
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const rec = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  assert.equal(rec[rec.length - 1], 2, 'padding delimiter 0x02');
  return td.decode(rec.slice(0, -1));
}

test('RFC 8291 Appendix A test vector matches byte-for-byte', async () => {
  const ua_pub = clean('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcx aOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4');
  const as_pub = clean('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIg Dll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const as_priv = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
  const p = b64uDecode(as_pub);
  const publicKey = await crypto.subtle.importKey('raw', p, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  const privateKey = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: as_priv, x: b64uEncode(p.slice(1, 33)), y: b64uEncode(p.slice(33, 65)) }, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const out = await encryptPayload(ua_pub, 'BTBZMqHH6r4Tts7J_aSIgg', b64uDecode('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'), { salt: b64uDecode('DGv6ra1nlYgDCS1FRnbzlw'), asKeyPair: { publicKey, privateKey } });
  const expected = clean('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIg Dll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.equal(b64uEncode(out), expected);
});

test('aes128gcm payload decrypts back to plaintext with an independent subscriber keypair', async () => {
  for (const msg of [JSON.stringify({ title: 'mochi made a new song 🎶', body: 'hi corey! come listen', url: './', tag: 'mochi-event' }), 'plain text', 'x'.repeat(3000)]) {
    const ua = await subscriber();
    const body = await encryptPayload(b64uEncode(ua.pub), b64uEncode(ua.auth), msg);
    assert.equal(new DataView(body.buffer, body.byteOffset).getUint32(16), 4096);
    assert.equal(body[20], 65);
    assert.equal(await decrypt(body, ua, ua.auth), msg);
  }
  // wrong auth secret must fail
  const ua = await subscriber();
  const body = await encryptPayload(b64uEncode(ua.pub), b64uEncode(ua.auth), 'secret');
  await assert.rejects(decrypt(body, ua, crypto.getRandomValues(new Uint8Array(16))));
});

test('VAPID JWT structure, claims and ES256 signature verify', async () => {
  const { env, kp, jwk } = await vapidEnv();
  const now = Date.now();
  const h = await vapidAuthHeader(env, 'https://fcm.googleapis.com/fcm/send/abc123', now);
  const m = h.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/);
  assert.ok(m, h);
  assert.deepEqual(JSON.parse(td.decode(b64uDecode(m[1]))), { typ: 'JWT', alg: 'ES256' });
  const c = JSON.parse(td.decode(b64uDecode(m[2])));
  assert.equal(c.aud, 'https://fcm.googleapis.com');
  assert.equal(c.sub, 'mailto:mochiworld406@gmail.com');
  assert.ok(c.exp > now / 1000 && c.exp <= now / 1000 + 24 * 3600);
  const sig = b64uDecode(m[3]); assert.equal(sig.length, 64);
  assert.equal(m[4], env.VAPID_PUBLIC_KEY);
  const vk = await crypto.subtle.importKey('raw', b64uDecode(m[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, sig, te.encode(m[1] + '.' + m[2])), true);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, sig, te.encode(m[1] + '.' + m[2] + 'x')), false);
  // JWK-form private key also works
  const h2 = await vapidAuthHeader({ ...env, VAPID_PRIVATE_KEY: JSON.stringify(jwk) }, 'https://updates.push.services.mozilla.com/wpush/v2/x');
  assert.match(h2, /^vapid t=/);
  assert.equal(webPushEnabled({}), false);
  assert.equal(webPushEnabled(env), true);
  assert.equal(webPushEnabled({ ...env, WEBPUSH_ENABLED: '0' }), false);
});

test('subscription validation', async () => {
  const ua = await subscriber();
  const ok = validateSubscription(ua.sub('https://fcm.googleapis.com/wp/abc'));
  assert.equal(ok.ok, true);
  assert.equal(validateSubscription({ subscription: ua.sub('https://updates.push.services.mozilla.com/wpush/v2/z') }).ok, true);
  assert.equal(validateSubscription(ua.sub('https://web.push.apple.com/QBc')).ok, true);
  assert.equal(validateSubscription(ua.sub('http://fcm.googleapis.com/wp/abc')).ok, false);
  assert.equal(validateSubscription(ua.sub('https://evil.example.com/x')).ok, false);
  assert.equal(validateSubscription(ua.sub('https://fcm.googleapis.com.evil.com/x')).ok, false);
  assert.equal(validateSubscription({ endpoint: 'https://fcm.googleapis.com/wp/a', keys: { p256dh: 'AAAA', auth: ua.sub('x').keys.auth } }).ok, false);
  assert.equal(validateSubscription({ endpoint: 'https://fcm.googleapis.com/wp/a', keys: { p256dh: b64uEncode(ua.pub), auth: 'AAAA' } }).ok, false);
  assert.equal(validateSubscription(null).ok, false);
});

test('subscription add / dedupe / remove / cap', () => {
  const mk = (i, at) => ({ endpoint: 'https://fcm.googleapis.com/wp/' + i, keys: { p256dh: 'p', auth: 'a' }, ...(at ? { at } : {}) });
  let list = [];
  list = upsertSub(list, mk(1), 1000);
  list = upsertSub(list, mk(2), 2000);
  list = upsertSub(list, { ...mk(1), keys: { p256dh: 'p2', auth: 'a2' } }, 3000);
  assert.equal(list.length, 2);
  assert.equal(list.find((s) => s.endpoint.endsWith('/1')).keys.p256dh, 'p2');
  let r = removeSub(list, 'https://fcm.googleapis.com/wp/2');
  assert.equal(r.removed, 1); assert.equal(r.list.length, 1);
  assert.equal(removeSub(r.list, 'https://fcm.googleapis.com/wp/nope').removed, 0);
  let big = [];
  for (let i = 0; i < 500; i++) big = upsertSub(big, mk(i), 10000 + i);
  big = upsertSub(big, mk('new'), 99999);
  assert.equal(big.length, 500);
  assert.equal(big.some((s) => s.endpoint.endsWith('/0')), false, 'oldest pruned');
  assert.equal(big.some((s) => s.endpoint.endsWith('/new')), true);
});

// ── DO-level integration ──
const { MochiBrain } = await import('../src/index.js');
const worker = (await import('../src/index.js')).default;
function mkDO(env) {
  const store = new Map();
  const ctx = { storage: { get: async (k) => store.get(k), put: async (k, v) => store.set(k, JSON.parse(JSON.stringify(v))), delete: async (k) => store.delete(k) } };
  const b = Object.create(MochiBrain.prototype); b.ctx = ctx; b.env = env; b.burst = new Map(); b.persona = () => 'you are mochi.'; b.gemini = async () => null;
  return { b, store };
}
const req = (body) => new Request('https://brain/x', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

test('DO subscribe / unsubscribe / admin status', async () => {
  const { env } = await vapidEnv();
  const ua = await subscriber();
  let { b, store } = mkDO({});
  let r = await (await b.pushSubscribe(req(ua.sub('https://fcm.googleapis.com/wp/1')), 'ip')).json();
  assert.equal(r.ok, false, 'refuses when VAPID not configured');
  ({ b, store } = mkDO(env));
  r = await (await b.pushSubscribe(req(ua.sub('https://fcm.googleapis.com/wp/1')), 'ip')).json();
  assert.equal(r.ok, true); assert.equal(r.subscribers, 1);
  r = await (await b.pushSubscribe(req(ua.sub('https://fcm.googleapis.com/wp/1')), 'ip')).json();
  assert.equal(r.subscribers, 1, 'dedupe');
  const bad = await b.pushSubscribe(req({ endpoint: 'https://evil.example/x' }), 'ip');
  assert.equal(bad.status, 400);
  r = await b.admin(req({ push: 'status' }));
  assert.deepEqual({ enabled: r.push.enabled, subscribers: r.push.subscribers }, { enabled: true, subscribers: 1 });
  r = await (await b.pushUnsubscribe(req({ endpoint: 'https://fcm.googleapis.com/wp/1' }), 'ip')).json();
  assert.equal(r.removed, 1); assert.equal(store.get(PUSH_SUBS_KEY).length, 0);
  r = await b.admin(req({ push: 'bogus' }));
  assert.ok(r.error);
});

test('worker routes: /push/key CORS + enabled flag', async () => {
  const { env } = await vapidEnv();
  let res = await worker.fetch(new Request('https://w/push/key', { headers: { origin: 'https://reckon406.github.io' } }), env);
  let j = await res.json();
  assert.equal(res.status, 200); assert.equal(j.enabled, true); assert.equal(j.publicKey, env.VAPID_PUBLIC_KEY);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://reckon406.github.io');
  res = await worker.fetch(new Request('https://w/push/key', { headers: { origin: 'https://reckon406.github.io' } }), {});
  j = await res.json(); assert.equal(j.enabled, false); assert.equal(j.publicKey, null);
  res = await worker.fetch(new Request('https://w/push/subscribe', { method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}' }), env);
  assert.equal(res.status, 403);
  res = await worker.fetch(new Request('https://w/push/subscribe', { method: 'OPTIONS', headers: { origin: 'https://reckon406.github.io' } }), env);
  assert.equal(res.status, 204);
});

test('broadcast: sends encrypted pushes, prunes 404/410, keeps others', async () => {
  const { env } = await vapidEnv();
  const uas = [await subscriber(), await subscriber(), await subscriber(), await subscriber()];
  const codes = [201, 410, 404, 500];
  const seen = [];
  const fetchFn = async (url, init) => { seen.push({ url: String(url), init }); return new Response('', { status: codes[+String(url).slice(-1)] }); }; // status keyed by endpoint (sends run in parallel)
  const subs = uas.map((u, i) => u.sub('https://fcm.googleapis.com/wp/' + i));
  const r = await broadcastWebPush(env, subs, { title: 't', body: 'b' }, { fetchFn });
  assert.deepEqual({ total: r.total, ok: r.ok, failed: r.failed, pruned: r.pruned }, { total: 4, ok: 1, failed: 1, pruned: 2 });
  assert.deepEqual(r.list.map((s) => s.endpoint), ['https://fcm.googleapis.com/wp/0', 'https://fcm.googleapis.com/wp/3']);
  const s0 = seen.find((c) => c.url.endsWith("/0"));
  assert.equal(s0.init.method, 'POST');
  assert.match(s0.init.headers.Authorization, /^vapid t=/);
  assert.equal(s0.init.headers['Content-Encoding'], 'aes128gcm');
  assert.ok(s0.init.headers.TTL);
  assert.deepEqual(JSON.parse(await decrypt(new Uint8Array(s0.init.body), uas[0], uas[0].auth)), { title: 't', body: 'b' });
  const off = await broadcastWebPush({}, subs, { title: 't' }, { fetchFn });
  assert.equal(off.skipped, 'VAPID keys not set'); assert.equal(seen.length, 4);
});

// notifyTick integration: event batch + 7pm recap go to ntfy AND web push
function notifySetup(env, subs, { ntfyStatus = 200 } = {}) {
  const { b, store } = mkDO(env);
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    url = String(url); calls.push({ url, init });
    if (url.includes('manifest.json')) return new Response(JSON.stringify({ tracks: [] }), { status: 200 });
    if (url.startsWith('https://ntfy.sh/')) return new Response('{}', { status: ntfyStatus });
    const i = subs.findIndex((s) => s.endpoint === url);
    return new Response('', { status: i >= 0 && subs[i].gone ? 410 : 201 });
  };
  store.set(PUSH_SUBS_KEY, subs);
  store.set('notify', { v: 1, init: true, day: null, sentToday: 0, eventsToday: 0, lastRecapDate: null, queue: [], seen: { disc: false, crush: 'stranger', goals: [], paper: null, fishN: 0, fishLast: null, treehouse: 0, caps50: false, pet: '' }, sent: [], tracks: [], petPingDate: null });
  return { b, store, calls };
}
const Lfound = { caps: 3, mood: 'happy', world: { gaming: { found: true }, crush: { stage: 'stranger' } }, goals: [], diary: [], log: [] };

test('event batch: ntfy still sent, web push sent alongside, 410 pruned', async () => {
  const { env } = await vapidEnv();
  const ua1 = await subscriber(), ua2 = await subscriber();
  const subs = [ua1.sub('https://fcm.googleapis.com/wp/a'), { ...ua2.sub('https://fcm.googleapis.com/wp/b'), gone: true }];
  const { b, store, calls } = notifySetup({ ...env, NTFY_TOPIC: 'test-topic-123' }, subs);
  const rep = await b.notifyTick(Lfound, {}, { date: '2026-12-21', hour: 12 }, { gemini: 0 });
  assert.deepEqual(rep.sent, ['event'], JSON.stringify(rep));
  assert.equal(calls.filter((c) => c.url.startsWith('https://ntfy.sh/')).length, 1);
  const pushes = calls.filter((c) => c.url.startsWith('https://fcm.googleapis.com/'));
  assert.equal(pushes.length, 2);
  const p1 = pushes.find((c) => c.url.endsWith('/a'));
  const payload = JSON.parse(await decrypt(new Uint8Array(p1.init.body), ua1, ua1.auth));
  assert.match(payload.title, /game disc/);
  assert.match(payload.body, /game disc/);
  assert.equal(payload.tag, 'mochi-event');
  assert.deepEqual(rep.event.webpush, { ok: 1, failed: 0, pruned: 1, total: 2 });
  assert.equal(store.get(PUSH_SUBS_KEY).length, 1);
});

test('daily 7pm recap goes to web push too', async () => {
  const { env } = await vapidEnv();
  const ua1 = await subscriber();
  const { b, calls } = notifySetup({ ...env, NTFY_TOPIC: 'test-topic-123' }, [ua1.sub('https://fcm.googleapis.com/wp/a')]);
  const rep = await b.notifyTick({ ...Lfound, world: { gaming: { found: false }, crush: { stage: 'stranger' } } }, {}, { date: '2026-12-21', hour: 19, weather: 'clear', season: 'winter' }, { gemini: 0 });
  assert.ok(rep.sent.includes('recap'), JSON.stringify(rep));
  assert.equal(calls.filter((c) => c.url.startsWith('https://ntfy.sh/')).length, 1);
  const pushes = calls.filter((c) => c.url.startsWith('https://fcm.googleapis.com/'));
  assert.equal(pushes.length, 1);
  const p1 = pushes.find((c) => c.url.endsWith('/a'));
  const payload = JSON.parse(await decrypt(new Uint8Array(p1.init.body), ua1, ua1.auth));
  assert.equal(payload.tag, 'mochi-recap');
  assert.ok(payload.body.length > 5);
});

test('ntfy unchanged when no web push subscribers / no VAPID', async () => {
  const { b, calls } = notifySetup({ NTFY_TOPIC: 'test-topic-123' }, []);
  const rep = await b.notifyTick(Lfound, {}, { date: '2026-12-21', hour: 12 }, { gemini: 0 });
  assert.deepEqual(rep.sent, ['event']);
  assert.equal(calls.filter((c) => c.url.startsWith('https://ntfy.sh/')).length, 1);
  assert.equal(rep.event.webpush, undefined);
  const off = notifySetup({}, []);
  const r2 = await off.b.notifyTick(Lfound, {}, { date: '2026-12-21', hour: 12 }, { gemini: 0 });
  assert.equal(r2.skipped, 'NTFY_TOPIC not set');
});

test('admin push test sends to subscribers', async () => {
  const { env } = await vapidEnv();
  const ua1 = await subscriber();
  const subs = [ua1.sub('https://fcm.googleapis.com/wp/a')];
  const { b, calls } = notifySetup(env, subs);
  const r = await b.admin(req({ push: 'test' }));
  assert.deepEqual(r.push, { enabled: true, total: 1, ok: 1, failed: 0, pruned: 0 });
  assert.equal(calls.filter((c) => c.url.startsWith('https://fcm')).length, 1);
});

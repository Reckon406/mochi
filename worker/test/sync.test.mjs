// node --test test/sync.test.mjs — offline save-sync tests (in-memory DO storage mock).
import { register } from 'node:module';
register('./loader/cf.mjs', import.meta.url);
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSyncCode, normalizeSyncCode, validateSnapshot, SYNC_ALPHABET, SYNC_MAX_BYTES } from '../src/sync.js';
const worker = (await import('../src/index.js')).default;
const { MochiBrain } = await import('../src/index.js');

function mkEnv() {
  const store = new Map();
  const storage = {
    get: async (k) => store.get(k),
    put: async (k, v) => { store.set(k, JSON.parse(JSON.stringify(v))); },
    delete: async (k) => store.delete(k),
    list: async ({ prefix } = {}) => new Map([...store].filter(([k]) => !prefix || k.startsWith(prefix))),
  };
  const brain = Object.create(MochiBrain.prototype); brain.ctx = { storage }; brain.env = {}; brain.burst = new Map();
  const env = { BRAIN: { idFromName: () => 'mochi', get: () => ({ fetch: (url, init) => brain.fetch(new Request(url, init)) }) } };
  return { env, store };
}
const O = 'https://reckon406.github.io';
const call = async (env, method, path, body, origin = O) => {
  const init = { method, headers: { origin } };
  if (body !== undefined) { init.body = typeof body === 'string' ? body : JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  const res = await worker.fetch(new Request('https://mochi-brain.example' + path, init), env);
  let j = null; try { j = await res.json(); } catch {}
  return { status: res.status, j, headers: res.headers };
};

test('code generation: XXXX-XXXX from unambiguous alphabet', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const c = generateSyncCode();
    assert.match(c, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    for (const ch of c.replace('-', '')) { assert.ok(SYNC_ALPHABET.includes(ch)); assert.ok(!'01IO'.includes(ch)); }
    seen.add(c);
  }
  assert.ok(seen.size > 1990, 'codes are varied');
});

test('code normalization', () => {
  assert.equal(normalizeSyncCode('abcd-efgh'), 'ABCD-EFGH');
  assert.equal(normalizeSyncCode(' abcdefgh '), 'ABCD-EFGH');
  assert.equal(normalizeSyncCode('ab cd_ef gh'), 'ABCD-EFGH');
  assert.equal(normalizeSyncCode('ABCD-EFGH'), 'ABCD-EFGH');
  assert.equal(normalizeSyncCode('ABC0-EFGH'), null, '0 not allowed');
  assert.equal(normalizeSyncCode('ABCI-EFGH'), null, 'I not allowed');
  assert.equal(normalizeSyncCode('ABC'), null);
  assert.equal(normalizeSyncCode(null), null);
});

test('snapshot validation', () => {
  assert.equal(validateSnapshot({ data: { 'mochi.skills.v1': '{}' } }).ok, true);
  assert.equal(validateSnapshot({}).ok, true, 'empty create allowed');
  assert.equal(validateSnapshot([]).status, 400);
  assert.equal(validateSnapshot({ data: ['a'] }).status, 400);
  assert.equal(validateSnapshot({ data: { a: 1 } }).status, 400);
  assert.equal(validateSnapshot({ data: { a: 'x'.repeat(SYNC_MAX_BYTES) } }).status, 413);
});

test('create → get → put roundtrip', async () => {
  const { env } = mkEnv();
  const c = await call(env, 'POST', '/sync/create', { data: { 'mochi.skills.v1': '{"xp":10}', mochi_theme: 'dark' } });
  assert.equal(c.status, 200); assert.equal(c.j.ok, true); assert.match(c.j.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(c.headers.get('access-control-allow-origin'), O);
  const g = await call(env, 'GET', '/sync/' + c.j.code);
  assert.equal(g.status, 200); assert.deepEqual(g.j.data, { 'mochi.skills.v1': '{"xp":10}', mochi_theme: 'dark' }); assert.equal(g.j.updatedAt, c.j.updatedAt);
  const g2 = await call(env, 'GET', '/sync/' + c.j.code.toLowerCase().replace('-', ''));
  assert.equal(g2.status, 200); assert.equal(g2.j.code, c.j.code, 'loose code accepted');
  await new Promise((r) => setTimeout(r, 3));
  const p = await call(env, 'PUT', '/sync/' + c.j.code, { data: { 'mochi.skills.v1': '{"xp":99}' } });
  assert.equal(p.status, 200); assert.ok(p.j.updatedAt > c.j.updatedAt);
  const g3 = await call(env, 'GET', '/sync/' + c.j.code);
  assert.deepEqual(g3.j.data, { 'mochi.skills.v1': '{"xp":99}' });
});

test('empty create then put', async () => {
  const { env } = mkEnv();
  const c = await call(env, 'POST', '/sync/create');
  assert.equal(c.status, 200);
  const g = await call(env, 'GET', '/sync/' + c.j.code); assert.deepEqual(g.j.data, {});
});

test('unknown code → 404, invalid code/body → 400, oversized → 413', async () => {
  const { env } = mkEnv();
  assert.equal((await call(env, 'GET', '/sync/ZZZZ-ZZZZ')).status, 404);
  assert.equal((await call(env, 'PUT', '/sync/ZZZZ-ZZZZ', { data: {} })).status, 404);
  assert.equal((await call(env, 'GET', '/sync/NOPE')).status, 400);
  assert.equal((await call(env, 'GET', '/sync/ABC0-EFGH')).status, 400);
  assert.equal((await call(env, 'POST', '/sync/create', '{not json')).status, 400);
  assert.equal((await call(env, 'POST', '/sync/create', { data: { a: 5 } })).status, 400);
  const c = await call(env, 'POST', '/sync/create', { data: {} });
  assert.equal((await call(env, 'PUT', '/sync/' + c.j.code, { data: { a: { b: 1 } } })).status, 400);
  const big = { data: { 'mochi.big': 'x'.repeat(SYNC_MAX_BYTES + 10) } };
  assert.equal((await call(env, 'POST', '/sync/create', big)).status, 413);
  assert.equal((await call(env, 'PUT', '/sync/' + c.j.code, big)).status, 413);
  const g = await call(env, 'GET', '/sync/' + c.j.code); assert.deepEqual(g.j.data, {}, 'oversized put did not overwrite');
});

test('CORS preflight allows PUT; foreign origin PUT blocked', async () => {
  const { env } = mkEnv();
  const pre = await worker.fetch(new Request('https://x/sync/ABCD-EFGH', { method: 'OPTIONS', headers: { origin: O } }), env);
  assert.equal(pre.status, 204); assert.match(pre.headers.get('access-control-allow-methods'), /PUT/);
  const bad = await call(env, 'PUT', '/sync/ABCD-EFGH', { data: {} }, 'https://evil.example');
  assert.equal(bad.status, 403);
});

test('rate limit on create', async () => {
  const { env } = mkEnv();
  let last;
  for (let i = 0; i < 6; i++) last = await call(env, 'POST', '/sync/create', { data: {} });
  assert.equal(last.status, 429);
});

test('admin {"sync":"status"} counts slots, needs admin token', async () => {
  const { env } = mkEnv(); env.ADMIN_TOKEN = 'adm';
  await call(env, 'POST', '/sync/create', { data: {} });
  await call(env, 'POST', '/sync/create', { data: {} });
  const noauth = await worker.fetch(new Request('https://x/admin', { method: 'POST', body: '{"sync":"status"}', duplex: 'half' }), env);
  assert.equal(noauth.status, 401);
  const res = await worker.fetch(new Request('https://x/admin', { method: 'POST', body: '{"sync":"status"}', headers: { authorization: 'Bearer adm' }, duplex: 'half' }), env);
  const j = await res.json();
  assert.equal(res.status, 200); assert.equal(j.sync.slots, 2);
});

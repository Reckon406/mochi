import { register } from 'node:module';
register('./loader/cf.mjs', import.meta.url);
const { MochiBrain } = await import('../src/index.js');
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), init });
  if (String(url).includes('manifest.json')) return new Response(JSON.stringify({ tracks: [{ id: 'a', title: 'chilly golden hour', created: '2026-12-16T16:10-07:00' }] }), { status: 200 });
  return new Response(JSON.stringify({ id: 'em_1', status: 'about_to_send' }), { status: 201 });
};
const bd = () => calls.filter((c) => c.url.startsWith('https://api.buttondown.com'));
let fails = 0;
const check = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' ' + extra)); if (!cond) fails++; };
const mk = (env) => { const store = new Map(); const ctx = { storage: { get: async (k) => store.get(k), put: async (k, v) => store.set(k, JSON.parse(JSON.stringify(v))), delete: async (k) => store.delete(k) } }; const b = Object.create(MochiBrain.prototype); b.ctx = ctx; b.env = env; b.persona = () => 'you are mochi.'; b.gemini = async () => null; return { b, store }; };
const L = { mood: 'happy', caps: 3, diary: [{ date: '2026-12-19', text: 'a nice day, saw a damn cool bird' }], world: {} };
const d = { gemini: 0 };
const sun = { date: '2026-12-20', hour: 19 };

let { b } = mk({});
let r = await b.buttondownTick(L, {}, sun, d);
check('no key -> no-op', r.skipped === 'BUTTONDOWN_API_KEY not set' && bd().length === 0, JSON.stringify(r));

({ b } = mk({ BUTTONDOWN_API_KEY: 'secret-k' }));
r = await b.buttondownTick(L, {}, { date: '2026-12-19', hour: 19 }, d);
check('saturday -> outside window', r.skipped === 'outside weekly window' && bd().length === 0, JSON.stringify(r));
r = await b.buttondownTick(L, {}, sun, d);
check('sunday 7pm -> sends once', r.res?.ok === true && bd().length === 1, JSON.stringify(r));
const c0 = bd()[0]; const body0 = JSON.parse(c0.init.body);
check('request shape', c0.url === 'https://api.buttondown.com/v1/emails' && c0.init.headers.Authorization === 'Token secret-k' && body0.status === 'about_to_send');
check('PG scrub in sent body', !/damn/.test(body0.body) && /chilly golden hour/.test(body0.body), body0.body);
for (let i = 0; i < 5; i++) r = await b.buttondownTick(L, {}, { date: '2026-12-20', hour: 19 }, d);
check('later sunday ticks -> deduped', r.skipped === 'already sent this week' && bd().length === 1, JSON.stringify(r));
r = await b.buttondownTick(L, {}, { date: '2026-12-21', hour: 10 }, d);
check('monday catch-up -> deduped', r.skipped === 'already sent this week' && bd().length === 1, JSON.stringify(r));
r = await b.buttondownTick(L, {}, { date: '2026-12-23', hour: 12 }, d, { admin: 'send' });
check('admin send same week -> deduped', r.skipped === 'already sent this week' && bd().length === 1, JSON.stringify(r));
r = await b.buttondownTick(L, {}, sun, d, { admin: 'preview' });
check('admin preview -> no send', r.preview === true && bd().length === 1, JSON.stringify(r));
r = await b.buttondownTick(L, {}, { date: '2026-12-27', hour: 19 }, d);
check('next sunday -> sends new issue', r.res?.ok === true && bd().length === 2, JSON.stringify(r));

// failure + retries
({ b } = mk({ BUTTONDOWN_API_KEY: 'secret-k' }));
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { if (String(url).includes('buttondown')) { calls.push({ url: String(url), init }); return new Response('nope', { status: 500 }); } return realFetch(url, init); };
const before = bd().length;
r = await b.buttondownTick(L, {}, sun, d);
check('failed send not marked sent', r.res?.ok === false, JSON.stringify(r));
r = await b.buttondownTick(L, {}, sun, d);
check('immediate retry blocked by retry gap', r.skipped === 'retry gap', JSON.stringify(r));
globalThis.fetch = realFetch;
const st = await b.ctx.storage.get('buttondown'); st.lastAttemptAt = Date.now() - 31 * 60000; await b.ctx.storage.put('buttondown', st);
r = await b.buttondownTick(L, {}, sun, d);
check('retry after gap succeeds', r.res?.ok === true, JSON.stringify(r));
r = await b.buttondownTick(L, {}, sun, d);
check('then deduped', r.skipped === 'already sent this week');
console.log(fails ? fails + ' FAILED' : 'ALL DO CHECKS PASSED');
process.exit(fails ? 1 : 0);

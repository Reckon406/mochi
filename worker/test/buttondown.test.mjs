// node --test test/  — mocks fetch + env; never touches the real Buttondown API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sendButtondown, weeklySkipReason, newBdState, weekFacts, templateWeekly, cleanBody, weekKeyOf, dowOf, inWeeklyWindow, BUTTONDOWN_URL } from '../src/buttondown.js';

const calls = [];
let reply = { status: 201, json: { id: 'em_test', status: 'about_to_send' } };
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), init });
  return new Response(JSON.stringify(reply.json), { status: reply.status, headers: { 'content-type': 'application/json' } });
};
const bdCalls = () => calls.filter((c) => c.url.startsWith('https://api.buttondown.com'));

test('no-op when BUTTONDOWN_API_KEY is missing or empty', async () => {
  calls.length = 0;
  for (const env of [{}, { BUTTONDOWN_API_KEY: '' }, { BUTTONDOWN_API_KEY: '   ' }]) {
    const r = await sendButtondown(env, { subject: 's', body: 'b' });
    assert.equal(r.ok, false); assert.match(r.skipped, /not set/);
    assert.equal(weeklySkipReason(env, newBdState(), { date: '2026-12-20', hour: 19 }), 'BUTTONDOWN_API_KEY not set');
  }
  assert.equal(weeklySkipReason({ BUTTONDOWN_API_KEY: 'k', BUTTONDOWN_ENABLED: '0' }, newBdState(), { date: '2026-12-20', hour: 19 }), 'BUTTONDOWN_ENABLED=0');
  assert.equal(bdCalls().length, 0);
});

test('sends correct URL, headers and body when key is present', async () => {
  calls.length = 0;
  const r = await sendButtondown({ BUTTONDOWN_API_KEY: 'test-key-123' }, { subject: "mochi's weekly island recap", body: 'hi friends!\n\nlove, mochi' });
  assert.equal(r.ok, true); assert.equal(r.id, 'em_test');
  const c = bdCalls()[0];
  assert.equal(c.url, BUTTONDOWN_URL); assert.equal(c.url, 'https://api.buttondown.com/v1/emails');
  assert.equal(c.init.method, 'POST');
  assert.equal(c.init.headers.Authorization, 'Token test-key-123');
  assert.equal(c.init.headers['Content-Type'], 'application/json');
  const b = JSON.parse(c.init.body);
  assert.deepEqual(Object.keys(b).sort(), ['body', 'status', 'subject']);
  assert.equal(b.status, 'about_to_send'); assert.equal(b.body, 'hi friends!\n\nlove, mochi');
  calls.length = 0;
  await sendButtondown({ BUTTONDOWN_API_KEY: 'k' }, { subject: 's', body: 'b', draft: true });
  assert.equal(JSON.parse(bdCalls()[0].init.body).status, 'draft');
});

test('PG scrub removes swears, emails, phones, links, html; keeps the island link and line breaks', async () => {
  const dirty = 'today i said shit and damn\nmail me at bob@example.com or 406-555-1234\nsee https://evil.example/x <b>bold</b>\n\n\n\ncome visit the island: https://reckon406.github.io/mochi/';
  const t = cleanBody(dirty);
  assert.doesNotMatch(t, /shit|damn|bob@example|555-1234|evil\.example|<b>/);
  assert.match(t, /\*\*\*/);
  assert.match(t, /come visit the island: https:\/\/reckon406\.github\.io\/mochi\//);
  assert.ok(t.includes('\n'));
  assert.doesNotMatch(cleanBody('---\nfrontmatter: x\n---\nhi'), /^---/);
  calls.length = 0;
  await sendButtondown({ BUTTONDOWN_API_KEY: 'k' }, { subject: 'fuck this', body: dirty });
  const b = JSON.parse(bdCalls()[0].init.body);
  assert.doesNotMatch(b.subject + b.body, /fuck|shit|damn|bob@example/);
});

test('weekly template from real-ish state is PG and structured', () => {
  const L = { mood: 'giddy', caps: 12, diary: [{ date: '2026-12-15', text: 'fished a lot' }, { date: '2026-12-18', text: 'painted stuff ok' }, { date: '2026-12-01', text: 'old' }],
    fishLog: [{ species: 'rainbow trout', inches: 14, date: '2026-12-16' }], beats: [{ title: 'cocoa dreams', date: '2026-12-16' }],
    art: [{ title: 'mug', file: '2026-12-17-mug-1.jpg' }], world: { pet: { mood: 'purring' }, crush: { stage: 'friend' } } };
  const F = weekFacts(L, {}, { date: '2026-12-20', weather: 'snowy', season: 'winter' }, [{ title: 'chilly golden hour', created: '2026-12-16T16:10-07:00' }]);
  assert.equal(F.from, '2026-12-14'); assert.equal(F.diary.length, 2); assert.deepEqual(F.songs, ['chilly golden hour']);
  const body = cleanBody(templateWeekly(F));
  assert.match(body, /## from my diary/); assert.match(body, /chilly golden hour/); assert.match(body, /cocoa dreams/);
  assert.doesNotMatch(body, /\bold\b/); assert.match(body, /reckon406\.github\.io\/mochi/);
});

test('schedule: Sunday 7pm MT window, Monday catch-up, storage dedupe per week', () => {
  const env = { BUTTONDOWN_API_KEY: 'k' };
  assert.equal(dowOf('2026-12-20'), 0); assert.equal(weekKeyOf('2026-12-17'), '2026-12-13'); assert.equal(weekKeyOf('2026-12-21'), '2026-12-20'); assert.equal(weekKeyOf('2026-12-20'), '2026-12-20');
  assert.equal(inWeeklyWindow({ date: '2026-12-20', hour: 19 }), true);
  assert.equal(inWeeklyWindow({ date: '2026-12-20', hour: 18 }), false);
  assert.equal(inWeeklyWindow({ date: '2026-12-17', hour: 19 }), false);
  assert.equal(inWeeklyWindow({ date: '2026-12-21', hour: 9 }), true);
  const S = newBdState();
  const sun = { date: '2026-12-20', hour: 19 };
  assert.equal(weeklySkipReason(env, S, sun), null);
  // simulate a successful send
  S.lastWeek = '2026-12-20';
  assert.equal(weeklySkipReason(env, S, sun), 'already sent this week');
  assert.equal(weeklySkipReason(env, S, { date: '2026-12-20', hour: 19 }), 'already sent this week');
  assert.equal(weeklySkipReason(env, S, { date: '2026-12-21', hour: 10 }), 'already sent this week');
  assert.equal(weeklySkipReason(env, S, { date: '2026-12-23', hour: 12 }, { admin: 'send' }), 'already sent this week');
  assert.equal(weeklySkipReason(env, S, { date: '2026-12-23', hour: 12 }, { admin: 'send', force: true }), null);
  assert.equal(weeklySkipReason(env, S, { date: '2026-12-27', hour: 19 }), null); // next Sunday is a new issue
  // failed attempts: retry gap + max attempts
  const F = { ...newBdState(), attempts: { '2026-12-20': 1 }, lastAttemptAt: Date.now() - 5 * 60000 };
  assert.equal(weeklySkipReason(env, F, sun), 'retry gap');
  F.lastAttemptAt = Date.now() - 31 * 60000;
  assert.equal(weeklySkipReason(env, F, sun), null);
  F.attempts['2026-12-20'] = 3;
  assert.equal(weeklySkipReason(env, F, sun), 'max attempts reached this week');
});

// Durable Object integration checks live in test/do-harness.mjs (node test/do-harness.mjs), since index.js imports 'cloudflare:workers'.

test('full diary entries (no mid-word cuts) and all paintings, in template and Gemini prompt', async () => {
  const { weeklyPrompt } = await import('../src/buttondown.js');
  const long = 'today i painted a very sparkly picture for juniper and then i sat by the campfire for a long time thinking about how nice the snow looked on the trees across the river while biscuit purred beside me and the squirrel complained about the cold wind again and again until bedtime finally came around for everyone on the island tonight.';
  assert.ok(long.length > 320);
  const art = Array.from({ length: 12 }, (_, i) => ({ title: 'painting number ' + (i + 1), file: '2026-12-1' + (2 + (i % 7)) + '-p' + i + '.jpg' }));
  const L = { mood: 'happy', caps: 5, diary: [{ date: '2026-12-16', text: long }], art, world: {} };
  const F = weekFacts(L, {}, { date: '2026-12-18', weather: 'cloudy', season: 'winter' }, []);
  const body = cleanBody(templateWeekly(F));
  assert.ok(body.includes(long), 'template keeps the full diary entry');
  for (const a of art) assert.ok(body.includes('"' + a.title + '"'), 'lists ' + a.title);
  const prompt = weeklyPrompt('you are mochi.', F);
  assert.ok(prompt.includes(long), 'gemini prompt gets the full diary entry');
  assert.ok(prompt.includes('painting number 12'), 'gemini prompt gets all paintings');
});

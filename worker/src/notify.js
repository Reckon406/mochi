// mochi-brain phone pings: free ntfy.sh push notifications to Corey's phone (no Grok Bot usage involved).
// Runs at the end of every 5-min brain tick. Pure helpers live here; the Durable Object (index.js) owns storage + Gemini.
// The ntfy topic comes from the NTFY_TOPIC secret (wrangler secret put NTFY_TOPIC), never from front-end code.
// ntfy topics are public-by-name, so every message is kept PG and free of private info (visitor chats are never included).

export const WORLD_URL = 'https://reckon406.github.io/mochi/';
export const MANIFEST_URL = 'https://reckon406.github.io/mochi/music/mochi/manifest.json';
export const DAILY_MAX = 6;          // max pushes per MT day (recap included)
export const EVENT_MAX = 4;          // of those, at most 4 event pings (keeps room for the 7pm recap)
export const RECAP_HOUR = 19;        // daily recap window: 7:00-7:59pm MT
export const QUEUE_MAX_AGE = 20 * 3600 * 1000; // overnight events survive until morning

export const isQuiet = (hour) => hour >= 22 || hour < 8;
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

// ── PG / privacy scrub for anything that goes out to ntfy ──
const BAD = /\b(fuck|shit|bitch|damn|ass|dick|porn|sex|nude|kill)\w*/i;
export function clean(s, max = 400) {
  let t = String(s || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '')
    .replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (BAD.test(t)) t = t.replace(new RegExp(BAD.source, 'gi'), '***');
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t;
}

export function newNotifyState() {
  return { v: 1, init: false, day: null, sentToday: 0, eventsToday: 0, lastRecapDate: null, queue: [], seen: {}, sent: [], tracks: null, petPingDate: null };
}

// snapshot of everything the brain tracks that can be a "notable" event
export function snapshot(L, base = {}) {
  const fish = [...(base.fishLog || []), ...(L.fishLog || [])];
  return {
    disc: !!L.world?.gaming?.found,
    crush: String(L.world?.crush?.stage || 'stranger'),
    goals: (L.goals || []).filter((g) => g.done).map((g) => String(g.text)),
    paper: L.world?.paper ? L.world.paper.date + '|' + L.world.paper.headline : null,
    fishN: fish.length,
    fishLast: fish.length ? fishKey(fish[fish.length - 1]) : null,
    treehouse: N((base.treehouse || L.treehouse)?.stage, 0),
    caps50: N(L.caps) >= 50,
    pet: String(L.world?.pet?.mood || ''),
  };
}
const fishKey = (f) => f.date + '|' + f.species + '|' + f.inches;

const isBigFish = (f) => N(f?.inches) >= 18 || (/bull trout/i.test(String(f?.species || '')) && N(f?.inches) >= 16);

// compare previous snapshot with the current one -> list of notable events (each {kind, key, fact, title, tags})
export function diffEvents(prev, L, base = {}, ctx = {}) {
  const cur = snapshot(L, base);
  const ev = [];
  if (!prev) return { cur, ev };
  if (!prev.disc && cur.disc) ev.push({ kind: 'disc', key: 'disc', fact: 'found the lost game disc for grand theft avocado vi!', title: 'mochi found the game disc!', tags: 'video_game,kiwi_bird' });
  const order = ['stranger', 'friend', 'crush', 'dating'];
  if (order.indexOf(cur.crush) > order.indexOf(prev.crush)) ev.push({ kind: 'crush', key: 'crush:' + cur.crush, fact: 'juniper and mochi are now "' + cur.crush + '" (was "' + prev.crush + '")', title: cur.crush === 'dating' ? 'mochi and juniper are dating!!' : "juniper is now mochi's " + cur.crush + '!', tags: 'heart,kiwi_bird' });
  for (const g of cur.goals) if (!(prev.goals || []).includes(g)) ev.push({ kind: 'goal', key: 'goal:' + g, fact: 'finished a goal: ' + g, title: 'mochi finished a goal!', tags: 'trophy,kiwi_bird' });
  if (!prev.caps50 && cur.caps50) ev.push({ kind: 'goal', key: 'caps50', fact: 'reached 50 shiny bottle caps in the cap museum', title: 'mochi hit 50 caps!', tags: 'trophy,kiwi_bird' });
  if (cur.treehouse > N(prev.treehouse)) ev.push({ kind: 'treehouse', key: 'treehouse:' + cur.treehouse, fact: 'the treehouse grew to stage ' + cur.treehouse, title: 'mochi upgraded the treehouse!', tags: 'hammer,kiwi_bird' });
  const fish = [...(base.fishLog || []), ...(L.fishLog || [])];
  if (fish.length && cur.fishLast !== prev.fishLast) {
    let fresh = [];
    if (fish.length > N(prev.fishN)) fresh = fish.slice(N(prev.fishN));
    else { const i = fish.map(fishKey).lastIndexOf(prev.fishLast); fresh = i >= 0 ? fish.slice(i + 1) : []; }
    const big = fresh.filter(isBigFish).sort((a, b) => N(b.inches) - N(a.inches))[0];
    if (big) ev.push({ kind: 'fish', key: 'fish:' + fishKey(big) + ':' + fish.length, fact: 'caught a big ' + N(big.inches) + ' inch ' + big.species + (big.kept === false ? ' (catch and release)' : ''), title: 'mochi caught a big one!', tags: 'fishing_pole_and_fish,kiwi_bird' });
  }
  if (cur.paper && prev.paper && cur.paper !== prev.paper) {
    const p = L.world.paper;
    ev.push({ kind: 'paper', key: 'paper:' + cur.paper, fact: 'new bitterroot kiwi gazette issue: "' + String(p.headline || '').toLowerCase() + '"' + (p.stories?.[0]?.title ? ', with a story about ' + String(p.stories[0].title).toLowerCase() : ''), title: 'new bitterroot kiwi gazette!', tags: 'newspaper,kiwi_bird' });
  }
  // biscuit the cat: at most one cat ping per day, only when he gets extra cute
  if (cur.pet && cur.pet !== prev.pet && ['purring', 'playful', 'zoomies'].includes(cur.pet) && ctx.petPingDate !== ctx.date) {
    ev.push({ kind: 'pet', key: 'pet:' + ctx.date, fact: 'biscuit the cat is ' + cur.pet, title: 'biscuit update', tags: 'cat,kiwi_bird' });
  }
  if (ctx.beat?.title) ev.push({ kind: 'beat', key: 'beat:' + (ctx.beat.id || ctx.beat.title), fact: 'made a new beat on the laptop in mochi beats called "' + ctx.beat.title + '"' + (ctx.beat.mood ? ' (' + ctx.beat.mood + ')' : ''), title: 'mochi made a new beat: ' + clean(ctx.beat.title, 50), tags: 'musical_note,kiwi_bird' });
  if (ctx.art?.title) ev.push({ kind: 'art', key: 'art:' + (ctx.art.file || ctx.art.title), fact: 'painted a new picture called "' + ctx.art.title + '"', title: 'mochi painted: ' + clean(ctx.art.title, 50), tags: 'art,kiwi_bird' });
  return { cur, ev };
}

export function trackEvents(prevIds, tracks) {
  if (!Array.isArray(prevIds) || !Array.isArray(tracks)) return [];
  const seen = new Set(prevIds);
  return tracks.filter((t) => t && t.id && !seen.has(t.id)).map((t) => ({
    kind: 'song', key: 'song:' + t.id,
    fact: 'made a brand new song called "' + (t.title || t.id) + '"' + (t.style ? ' (' + t.style + ' style)' : '') + (t.slot ? ', for the ' + t.slot + ' playlist' : ''),
    title: 'mochi made a new song: ' + clean(t.title || t.id, 50), tags: 'musical_notes,kiwi_bird',
  }));
}

export async function fetchManifest(url = MANIFEST_URL) {
  try {
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 8000);
    const r = await fetch(url + '?t=' + Date.now(), { signal: ac.signal, headers: { 'user-agent': 'mochi-brain/1.0' } }).finally(() => clearTimeout(to));
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j?.tracks) ? j.tracks : null;
  } catch { return null; }
}

// ── message text ──
const TEMPLATES = {
  song: (f) => 'hi corey! i ' + f + '. come listen on the island! 🎶',
  beat: (f) => 'corey!! i ' + f + ". it's a bop. probably.",
  art: (f) => 'hi corey, i ' + f + '. come see it at my stall?',
  fish: (f) => 'COREY. i ' + f + '!! my wings are still shaking',
  disc: () => 'corey!! i found the game disc!! it was by the tree the whole time. gaming time',
  crush: (f) => 'corey... ' + f + '. i am being SO normal about this (i am not)',
  goal: (f) => 'guess what corey! i ' + f + '. tiny bird, big dreams',
  treehouse: (f) => 'corey! ' + f + '. the squirrel is jealous',
  paper: (f) => 'extra extra! ' + f + '. read all about it on the island',
  pet: (f) => 'pspsps... ' + f + '. he let me pet him. huge day',
};
export function templateEvent(events) {
  const e = events[0];
  let m = (TEMPLATES[e.kind] || ((f) => 'hi corey! ' + f))(e.fact);
  if (events.length > 1) m += ' also: ' + events.slice(1).map((x) => x.fact).join('; ');
  return m;
}

export function dayFacts(L, base, c) {
  const start = Date.now() - 14 * 3600 * 1000;
  const counts = {};
  for (const e of L.log || []) if (e.at >= start && e.id && !String(e.id).startsWith('event:')) counts[e.id] = (counts[e.id] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => k + ' x' + n).join(', ');
  const recent = [...new Set((L.log || []).slice(-16).map((e) => e.text))].slice(-7);
  const diary = (L.diary || []).filter((d) => d.date === c.date).slice(-1)[0];
  const fish = [...(base.fishLog || []), ...(L.fishLog || [])].filter((f) => f.date === c.date);
  const beats = (L.beats || []).filter((b) => b.date === c.date).map((b) => b.title);
  const paper = L.world?.paper?.date === c.date ? L.world.paper.headline : null;
  return {
    top, recent, diary: diary?.text || '', fish: fish.map((f) => f.inches + 'in ' + f.species), beats, paper,
    mood: L.mood || 'chill', weather: c.weather, season: c.season, caps: L.caps, pet: L.world?.pet?.mood,
    juniper: L.world?.crush?.stage,
  };
}

export function templateRecap(F) {
  const did = F.recent.slice(-3).join('; ') || 'mostly napped and looked at caps';
  return 'hi corey! today: ' + did + '. feeling ' + F.mood + ". it's " + F.weather + ' on the island. biscuit is ' + (F.pet || 'somewhere') + '. 🥝';
}

export function recapPrompt(persona, F) {
  return persona + `

it's evening. write a short phone notification to corey (your human) recapping your day, from your own perspective, in your cute all-lowercase voice.
include: what you did today, how you feel (mood: ${F.mood}), and the weather on the island (${F.weather}, ${F.season}).
facts from today: activities: ${F.top || 'quiet day'}. recent moments: ${F.recent.join(' | ') || 'not much'}. fish caught today: ${F.fish.join(', ') || 'none'}. beats made today: ${F.beats.join(', ') || 'none'}.${F.paper ? ` today's gazette headline: ${F.paper}.` : ''} biscuit the cat is ${F.pet || 'around'}. juniper: ${F.juniper || 'across the river'}.
${F.diary ? `today's diary: ${F.diary.slice(0, 400)}` : ''}
rules: 2-3 short sentences, max 280 characters, strictly pg, no links, no personal info, no visitor chat quotes, at most one emoji.
reply as json: {"title":"short title max 40 chars, e.g. mochi's day","message":"..."}`;
}

export function eventPrompt(persona, events) {
  return persona + `

write ONE short phone notification to corey (your human) about this exciting news from your island, from your own perspective, in your cute all-lowercase voice:
${events.map((e) => '- ' + e.fact).join('\n')}
rules: talk ONLY about the news listed above (don't invent other events or mix up songs and beats), rules: 1-2 short sentences, max 200 characters, strictly pg, no links, no personal info, no visitor chat quotes, at most one emoji.
reply as json: {"message":"..."}`;
}

// ── ntfy send ──
export async function sendNtfy(env, { title, message, tags, priority = 'default' }) {
  const topic = String(env.NTFY_TOPIC || '').trim();
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(topic)) return { ok: false, error: 'NTFY_TOPIC missing or invalid' };
  const base = String(env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, '');
  const headers = {
    'content-type': 'text/plain; charset=utf-8',
    Title: clean(title, 80).replace(/[^\x20-\x7e]/g, '').trim() || 'mochi',
    Tags: tags || 'kiwi_bird',
    Priority: priority,
    Click: WORLD_URL,
  };
  if (env.NTFY_TOKEN) headers.Authorization = 'Bearer ' + env.NTFY_TOKEN;
  try {
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 10000);
    const r = await fetch(base + '/' + topic, { method: 'POST', headers, body: clean(message, 600), signal: ac.signal }).finally(() => clearTimeout(to));
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false, error: String(e?.message || e) }; }
}

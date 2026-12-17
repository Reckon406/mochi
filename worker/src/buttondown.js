// mochi-brain newsletter: a weekly PG-scrubbed recap email to Buttondown subscribers (https://buttondown.com).
// Runs at the end of every 5-min brain tick, like the ntfy pings in notify.js. The Durable Object (index.js) owns storage + Gemini.
// The API key comes from the BUTTONDOWN_API_KEY secret (wrangler secret put BUTTONDOWN_API_KEY). Without it everything here is a quiet no-op.
// Subscribers are the public, so the email is kept PG, has no links except the public island, and never includes visitor chats.
// API: POST https://api.buttondown.com/v1/emails, Authorization: Token <key>, JSON { subject, body, status: "about_to_send" }.
import { clean, WORLD_URL, MANIFEST_URL, fetchManifest } from './notify.js';

export const BUTTONDOWN_URL = 'https://api.buttondown.com/v1/emails';
export const WEEKLY_DOW = 0;          // Sunday (MT)
export const WEEKLY_HOUR = 19;        // 7:00-7:59pm MT, same evening slot as the ntfy daily recap
export const WEEKLY_CATCHUP_DOW = 1;  // Monday 8am-8:59pm MT: catch-up tries if Sunday's send failed
export const MAX_ATTEMPTS = 3;        // per weekly issue, across ticks
export const RETRY_GAP = 30 * 60 * 1000;

export const bdKey = (env) => String(env?.BUTTONDOWN_API_KEY || '').trim();
export const bdEnabled = (env) => !!bdKey(env) && String(env?.BUTTONDOWN_ENABLED || '1') !== '0';

export function newBdState() {
  return { v: 1, lastWeek: null, attempts: {}, lastAttemptAt: 0, sent: [] };
}

// ── MT calendar helpers (date strings are MT YYYY-MM-DD) ──
const dayNum = (date) => Math.floor(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86400000);
const fromDayNum = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
export const dowOf = (date) => new Date(dayNum(date) * 86400000).getUTCDay();
export const addDays = (date, n) => fromDayNum(dayNum(date) + n);
// the Sunday that starts/labels the current weekly issue: today if Sunday, otherwise the most recent Sunday (Monday catch-up + mid-week admin sends)
export const weekKeyOf = (date) => { const dow = dowOf(date); return addDays(date, -dow); };

export function inWeeklyWindow(c) {
  const dow = dowOf(c.date);
  if (dow === WEEKLY_DOW && c.hour === WEEKLY_HOUR) return true;
  if (dow === WEEKLY_CATCHUP_DOW && c.hour >= 8 && c.hour <= 20) return true;
  return false;
}

// ── PG scrub that keeps markdown line breaks (notify.clean collapses all whitespace) ──
export function cleanBody(s, max = 6000) {
  const lines = String(s || '').split(WORLD_URL).join('ISLANDLINK').split('\n').map((l) => (l.trim() ? clean(l, 1000) : ''));
  let t = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (/^-{3,}/.test(t)) t = t.replace(/^-+s*/, ''); // Buttondown rejects a body that starts with a --- frontmatter block
  t = t.split('ISLANDLINK').join(WORLD_URL); // the public island link is the one link allowed
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : t;
}

const fmtDay = (date) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(dayNum(date) * 86400000));
const N = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const inRange = (date, from, to) => typeof date === 'string' && date >= from && date <= to;

// ── facts for the past 7 days (ending on "to") ──
export function weekFacts(L, base = {}, c, tracks = null) {
  const to = c.date, from = addDays(to, -6);
  const byDay = new Map();
  for (const e of L.diary || []) if (inRange(e?.date, from, to)) byDay.set(e.date, e); // last entry of each day
  const fish = [...(base.fishLog || []), ...(L.fishLog || [])].filter((f) => inRange(f?.date, from, to));
  const biggest = fish.slice().sort((a, b) => N(b.inches) - N(a.inches))[0] || null;
  const beats = (L.beats || []).filter((b) => inRange(b?.date, from, to)).map((b) => b.title).filter(Boolean);
  const art = (L.art || []).filter((a) => inRange(String(a?.file || '').slice(0, 10), from, to)).map((a) => a.title).filter(Boolean);
  const songs = (Array.isArray(tracks) ? tracks : []).filter((t) => inRange(String(t?.date || t?.created || '').slice(0, 10), from, to)).map((t) => t.title || t.id).filter(Boolean);
  const paper = (L.world?.paper && inRange(L.world.paper.date, from, to)) ? L.world.paper.headline : null;
  return {
    from, to, week: weekKeyOf(to),
    diary: [...byDay.entries()].sort().map(([date, e]) => ({ date, text: String(e.text || '') })),
    fishN: fish.length, biggest: biggest ? N(biggest.inches) + ' inch ' + biggest.species : null,
    beats: [...new Set(beats)], art: [...new Set(art)], songs: [...new Set(songs)], paper,
    mood: L.mood || 'chill', weather: c.weather || '', season: c.season || '', caps: N(L.caps),
    pet: L.world?.pet?.mood || '', juniper: L.world?.crush?.stage || '', treehouse: N(L.treehouse?.stage ?? base.treehouse?.stage),
  };
}

export function templateWeekly(F) {
  const out = [];
  out.push('hi friends! here is what happened on my island this week (' + fmtDay(F.from) + ' to ' + fmtDay(F.to) + '). 🥝');
  out.push('');
  out.push('right now i am feeling ' + F.mood + (F.weather ? ', and it is ' + F.weather + ' outside' : '') + '.');
  if (F.diary.length) {
    out.push('', '## from my diary');
    for (const e of F.diary) out.push('- **' + fmtDay(e.date) + '**: ' + e.text.slice(0, 320));
  }
  const news = [];
  if (F.songs.length) news.push('new songs: ' + F.songs.map((s) => '"' + s + '"').join(', '));
  if (F.beats.length) news.push('new beats from mochi beats: ' + F.beats.map((s) => '"' + s + '"').join(', '));
  if (F.art.length) news.push('new paintings: ' + F.art.slice(0, 8).map((s) => '"' + s + '"').join(', '));
  if (F.fishN) news.push('fish caught: ' + F.fishN + (F.biggest ? ' (biggest: ' + F.biggest + ')' : ''));
  if (F.paper) news.push('bitterroot kiwi gazette headline: "' + F.paper + '"');
  if (news.length) { out.push('', '## island news'); for (const n of news) out.push('- ' + n); }
  out.push('', '## little updates');
  out.push('- bottle caps: ' + F.caps);
  if (F.pet) out.push('- biscuit the cat is ' + F.pet);
  if (F.juniper) out.push('- juniper: ' + F.juniper);
  if (F.treehouse) out.push('- treehouse stage: ' + F.treehouse);
  out.push('', 'come visit the island: ' + WORLD_URL, '', 'love, mochi');
  return out.join('\n');
}

export function weeklyPrompt(persona, F) {
  return persona + `

write your weekly newsletter email to the people who subscribed to hear about your island, from your own perspective, in your cute all-lowercase voice.
week: ${fmtDay(F.from)} to ${fmtDay(F.to)}. current mood: ${F.mood}. weather: ${F.weather}, ${F.season}.
diary entries this week:
${F.diary.map((e) => '- ' + e.date + ': ' + e.text.slice(0, 300)).join('\n') || '- (no diary this week)'}
other facts: songs: ${F.songs.join(', ') || 'none'}. beats: ${F.beats.join(', ') || 'none'}. paintings: ${F.art.join(', ') || 'none'}. fish caught: ${F.fishN}${F.biggest ? ' (biggest ' + F.biggest + ')' : ''}. gazette: ${F.paper || 'none'}. caps: ${F.caps}. biscuit: ${F.pet || 'around'}. juniper: ${F.juniper || 'across the river'}.
rules: 3-6 short paragraphs or a short list, max 1500 characters, markdown ok, strictly pg, no links, no personal info, never quote or mention visitor chats, don't invent events.
reply as json: {"subject":"short subject max 70 chars","body":"the email body in markdown"}`;
}

export function weeklySubject(F) { return "mochi's weekly island recap: " + fmtDay(F.from) + ' - ' + fmtDay(F.to); }

// ── Buttondown send ──
export async function sendButtondown(env, { subject, body, draft = false }) {
  const key = bdKey(env);
  if (!key) return { ok: false, skipped: 'BUTTONDOWN_API_KEY not set' };
  if (String(env?.BUTTONDOWN_ENABLED || '1') === '0') return { ok: false, skipped: 'BUTTONDOWN_ENABLED=0' };
  const payload = { subject: clean(subject, 120) || "mochi's weekly island recap", body: cleanBody(body), status: draft ? 'draft' : 'about_to_send' };
  try {
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 15000);
    const r = await fetch(BUTTONDOWN_URL, {
      method: 'POST',
      headers: { Authorization: 'Token ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ac.signal,
    }).finally(() => clearTimeout(to));
    let id = null, status = null;
    try { const j = await r.json(); id = j?.id || null; status = j?.status || null; } catch {}
    return { ok: r.ok, httpStatus: r.status, id, status };
  } catch (e) { return { ok: false, error: String(e?.message || e) }; }
}

export { fetchManifest, MANIFEST_URL };

// ── pure scheduling decision (unit-tested) -> null if the weekly send may go ahead, else a skip reason ──
export function weeklySkipReason(env, S, c, opts = {}) {
  const admin = opts.admin || null;
  if (!bdEnabled(env) && admin !== 'preview') return bdKey(env) ? 'BUTTONDOWN_ENABLED=0' : 'BUTTONDOWN_API_KEY not set';
  const week = weekKeyOf(c.date);
  if (!admin) {
    if (!inWeeklyWindow(c)) return 'outside weekly window';
    if (S.lastWeek === week) return 'already sent this week';
    if ((S.attempts?.[week] || 0) >= MAX_ATTEMPTS) return 'max attempts reached this week';
    if ((S.attempts?.[week] || 0) > 0 && Date.now() - (S.lastAttemptAt || 0) < RETRY_GAP) return 'retry gap';
  } else if (admin === 'send' && S.lastWeek === week && !opts.force) return 'already sent this week';
  return null;
}

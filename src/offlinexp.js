// 💤 Offline XP: Mochi keeps earning a little XP while nobody has the app open (capped at 8 hours).
// On load / tab focus: time away = now - last seen (localStorage). < 5 min is ignored, > 8 h counts as 8 h.
// XP comes from what the always-on brain logged doing in that window (brain.log), paid at OFFLINE_RATE of the
// normal activity XP, plus a small "pottering about" trickle for the time. Clearly below active play.
// Crops keep growing in real time on their own (farm.js), so nothing here touches crop growth.
import { SKILLS, ACTIVITY_XP } from './skills.js';

const KEY = 'mochi.offline.v1';
export const OFFLINE_RATE = 0.4;       // share of the normal activity XP
const CAP_MS = 8 * 3600e3, MIN_MS = 5 * 60e3;
const TRICKLE_PER_H = 12;            // small XP/hour spread over his usual skills when the log is thin
const LOG_XP_PER_H_CAP = 150;        // safety cap on log-based XP per hour
const MAP = {
  ...Object.fromEntries(Object.entries(ACTIVITY_XP).map(([k, v]) => [k, v])),
  mine: ['mining', 30], mining: ['mining', 30], smith: ['smithing', 28], smelt: ['smithing', 24], forge: ['smithing', 28],
  chop: ['woodcutting', 30], wood: ['woodcutting', 24], forage: ['foraging', 20], pick: ['foraging', 18], catch: ['fishing', 30],
  boat: ['sailing', 40], river: ['sailing', 40], farm: ['farming', 20], garden: ['farming', 16], date: ['wildlife', 8], skate: ['agility', 42],
};
const TRICKLE_MIX = { fishing: 0.2, foraging: 0.2, farming: 0.15, mining: 0.12, woodcutting: 0.1, cooking: 0.08, sailing: 0.08, wildlife: 0.07 };

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {} };

export function parseAway(s) { if (!s) return null; const m = String(s).trim().match(/^(\d+(?:\.\d+)?)\s*(m|min|h|hr|d)?$/i); if (!m) return null; const n = +m[1], u = (m[2] || 'h').toLowerCase(); return n * (u.startsWith('m') ? 60e3 : u === 'd' ? 86400e3 : 3600e3); }

const fmtDur = (ms) => { const mins = Math.round(ms / 60e3), h = Math.floor(mins / 60), m = mins % 60; return h ? h + ' hour' + (h === 1 ? '' : 's') + (m ? ' ' + m + ' min' : '') : m + ' min'; };

export function computeOffline({ awayMs, log = [], now = Date.now() }) {
  const capped = Math.min(awayMs, CAP_MS); const from = now - awayMs; const hours = capped / 3600e3;
  const inWin = (Array.isArray(log) ? log : []).filter((e) => e && e.at >= from && e.at <= now && MAP[e.id]);
  const counts = {}; const xp = {};
  for (const e of inWin) { const [sk, base] = MAP[e.id]; counts[e.id] = (counts[e.id] || 0) + 1; xp[sk] = (xp[sk] || 0) + base * OFFLINE_RATE; }
  // the brain log only keeps the latest entries: scale the observed mix up to the capped window, but never past the cap
  let scaled = false;
  if (inWin.length) {
    const ats = inWin.map((e) => e.at); const span = Math.max(5 * 60e3, Math.max(...ats) - Math.min(...ats) + 5 * 60e3);
    const cover = Math.min(awayMs, span);
    if (capped > cover * 1.05) { const k = capped / cover; for (const sk in xp) xp[sk] *= k; scaled = true; }
    else if (awayMs > capped) { const k = capped / awayMs; for (const sk in xp) xp[sk] *= k; }
  }
  let logTotal = Object.values(xp).reduce((a, b) => a + b, 0);
  if (logTotal > LOG_XP_PER_H_CAP * hours) { const k = (LOG_XP_PER_H_CAP * hours) / logTotal; for (const sk in xp) xp[sk] *= k; }
  for (const [sk, w] of Object.entries(TRICKLE_MIX)) xp[sk] = (xp[sk] || 0) + TRICKLE_PER_H * hours * w;
  for (const sk in xp) { xp[sk] = Math.round(xp[sk]); if (xp[sk] <= 0) delete xp[sk]; }
  return { awayMs, capped, hours, xp, counts, scaled, fromLog: inWin.length > 0 };
}

function popup(res, results) {
  const old = document.getElementById('offlineXp'); if (old) old.remove();
  const wrap = document.createElement('div'); wrap.id = 'offlineXp';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:99990;display:flex;align-items:center;justify-content:center;background:rgba(20,24,40,.38);padding:14px;box-sizing:border-box;font-family:system-ui,sans-serif';
  const rows = results.sort((a, b) => b.gain - a.gain).map((r) => { const S = SKILLS[r.skill]; const lv = r.after > r.before ? ` <b style="color:#d0703a">level up! ${r.before} → ${r.after}</b>` : ''; return `<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 8px;border-radius:10px;background:#fff7ea;margin:4px 0"><span>${S.icon} ${S.name}${lv}</span><b style="color:#3a7d44">+${r.gain} XP</b></div>`; }).join('');
  const total = results.reduce((a, r) => a + r.gain, 0);
  const NICE = { date: 'hanging out with juniper', paint: 'painting', vend: 'cap-o-matic spins', fish: 'fishing', catch: 'fishing', jam: 'jamming', beats: 'making beats', dig: 'digging for worms', shells: 'collecting shells', honey: 'honey runs', stargaze: 'stargazing', skate: 'skating', paddle: 'paddling', harvest: 'harvesting', plant: 'planting', cook: 'cooking', burrow: 'visiting the petrel burrow', telescope: 'whale watching' };
  const did = Object.entries(res.counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => NICE[k] || k).join(', ').replace(/</g, '');
  const cappedNote = res.awayMs > res.capped ? ' (i only count up to 8 hours, i did nap a lot)' : '';
  wrap.innerHTML = `<div role="dialog" aria-label="while you were away" style="background:#fffdf7;border:3px solid #e8c98a;border-radius:20px;max-width:380px;width:100%;max-height:86vh;overflow:auto;padding:16px 16px 12px;box-shadow:0 10px 40px rgba(0,0,0,.3);color:#3a3028">
    <div style="font-size:20px;font-weight:800;text-align:center">💤 While you were away…</div>
    <div style="text-align:center;margin:6px 0 8px;font-size:14px;line-height:1.35">you were gone ${fmtDur(res.awayMs)}${cappedNote}! i kept busy for ${fmtDur(res.capped)}${did ? ' — ' + did : ''}. look what i learned:</div>
    ${rows}
    <div style="text-align:right;font-size:13px;opacity:.8;margin-top:4px">total +${total} XP · offline practice is slower than playing together</div>
    <button type="button" style="display:block;width:100%;margin-top:10px;min-height:44px;border:0;border-radius:14px;background:#4a8ad8;color:#fff;font-size:16px;font-weight:700">yay! (tap to close)</button></div>`;
  const close = () => wrap.remove();
  wrap.addEventListener('click', close);
  document.body.appendChild(wrap);
  return wrap;
}

export function createOfflineXp({ skills, getLog = () => [], params = new URLSearchParams(location.search) }) {
  const dbg = parseAway(params.get('away'));
  let last = Date.now();
  const mark = () => { last = Date.now(); const s = load(); s.seen = last; save(s); };
  function check(forced = null) {
    const s = load(); const now = Date.now();
    const awayMs = forced ?? (dbg ?? (s.seen ? now - s.seen : 0));
    mark();
    if (!(awayMs >= MIN_MS)) return null;
    const res = computeOffline({ awayMs, log: getLog(), now });
    const results = [];
    for (const [sk, amt] of Object.entries(res.xp)) { const r = skills.grant(sk, amt, { src: 'offline', roll: false }); if (r) results.push(r); }
    if (!results.length) return null;
    popup(res, results);
    api.last = { ...res, results: results.map((r) => ({ skill: r.skill, gain: r.gain, before: r.before, after: r.after })) };
    return api.last;
  }
  const api = { check, last: null, mark };
  setTimeout(() => { try { check(); } catch (e) { console.warn('[offline] ', e?.message); } }, 1200);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') mark(); else { const s = load(); if (s.seen && Date.now() - s.seen >= MIN_MS) check(); else mark(); } });
  addEventListener('pagehide', mark);
  setInterval(() => { if (document.visibilityState === 'visible') mark(); }, 60e3);
  return api;
}

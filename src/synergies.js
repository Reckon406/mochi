// 🔗 Cross-skill synergies: Mochi's skills + the cabin add-ons boost each other. Pure logic + localStorage (no DOM, no network).
// Temporary buffs (the 🍽️ Well-Fed meal buff) live in localStorage 'mochi.synergies' ({ v: 1, wellFedUntil: ms }), which Save Sync
// picks up automatically because it syncs every mochi.* key. Everything else is computed live from skill levels (mochi.skills.v1)
// and the cabin save (mochi.cabin), so there is nothing extra to keep in sync.
//
//   Woodcutting → Construction : every Woodcutting xp grant drops +1 🪵 lumber into mochi.cabin (+2 at Woodcutting Lv 20+)
//                                +1% Construction xp per 5 Woodcutting levels (max +20%, "lumberjack framing")
//   Smithing/Mining → Construction: Smithing Lv 10+ or Mining Lv 10+ → cabin stages & add-ons cost -1 🪵 (min 1, "forged brackets")
//                                and +10% Construction xp
//   Fishing → Cooking          : +1% Cooking xp per 5 Fishing levels (max +20%, "fresh catch prep")
//   Cooking → gathering/building: Cooking xp starts/refreshes a 10-minute Well-Fed buff: +15% xp to Woodcutting, Mining, Fishing,
//                                Foraging, Construction
//   Cabin add-ons              : tackleBench +20% Fishing · fireplace +15% Cooking · smokehouse +20% Cooking (stacks)
//                                workshop +20% Mining & Smithing, +15% Woodcutting · lanterns +20% Foraging
//                                porch + moved in (Mochi & Juniper living there) +10% all skills ("cozy cabin bonus 💕")
// All bonuses are additive percentages: mult = 1 + sum / 100.

export const SYN_KEY = 'mochi.synergies';
export const SKILLS_KEY = 'mochi.skills.v1';
export const CABIN_KEY = 'mochi.cabin';
export const WELL_FED_MS = 10 * 60 * 1000;
export const WELL_FED_PCT = 15;
export const WELL_FED_SKILLS = ['woodcutting', 'mining', 'fishing', 'foraging', 'construction'];
export const ADDON_BONUSES = {
  porch:       { label: 'Cozy cabin bonus 💕 (porch + moved in)', needs: 'porch + moved in', all: 10 },
  fireplace:   { label: 'Stone hearth',    cooking: 15 },
  tackleBench: { label: 'Tackle bench',    fishing: 20 },
  smokehouse:  { label: 'Smokehouse',      cooking: 20 },
  workshop:    { label: 'Workshop',        mining: 20, smithing: 20, woodcutting: 15 },
  lanterns:    { label: 'Porch lanterns',  foraging: 20 },
};
const ADDON_IDS = Object.keys(ADDON_BONUSES);

// xp(L) table, same curve as skills.js (copied so this module never has to import skills.js → no import cycle)
const XP_TABLE = (() => { const t = [0, 0]; let pts = 0; for (let L = 2; L <= 99; L++) { const n = L - 1; pts += Math.floor(n + 300 * Math.pow(2, n / 10)); t[L] = Math.floor(pts / 4); } return t; })();
const levelForXp = (xp) => { xp = Math.max(0, +xp || 0); let lo = 1, hi = 99; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (XP_TABLE[mid] <= xp) lo = mid; else hi = mid - 1; } return lo; };

const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const readJson = (k) => { try { return JSON.parse(store()?.getItem(k) || 'null'); } catch { return null; } };

/* live sources, bound by skills.js / cabin.js so preview overrides (?cabin=…) and in-memory state are respected */
let skillsRef = null, cabinRef = null;
export function bindSynergySkills(s) { skillsRef = s || null; }
export function bindSynergyCabin(c) { cabinRef = c || null; }

export function skillLevel(sk) {
  if (skillsRef?.level) { try { return skillsRef.level(sk) | 0 || 1; } catch { /* fall through */ } }
  const j = readJson(SKILLS_KEY); return levelForXp(j?.xp?.[sk] || 0);
}
export function cabinState() {
  if (cabinRef?.getState) { try { const s = cabinRef.getState(); if (s) return { stage: s.stage | 0, addons: s.addons || {}, movedIn: !!s.movedIn }; } catch { /* fall through */ } }
  const j = readJson(CABIN_KEY) || {}; const addons = {}; for (const k of ADDON_IDS) addons[k] = !!j.addons?.[k];
  return { stage: Math.max(0, Math.min(3, j.stage | 0)), addons, movedIn: !!j.movedIn };
}

/* ── temporary buffs ── */
export function loadSynergies() { const j = readJson(SYN_KEY); return { v: 1, wellFedUntil: Math.max(0, +j?.wellFedUntil || 0) }; }
function saveSynergies(S) { try { store()?.setItem(SYN_KEY, JSON.stringify(S)); } catch { /* private mode */ } }
export function wellFedLeft(now = Date.now()) { return Math.max(0, loadSynergies().wellFedUntil - now); }
export function wellFedActive(now = Date.now()) { return wellFedLeft(now) > 0; }
export function grantWellFed(ms = WELL_FED_MS, now = Date.now()) { const S = loadSynergies(); S.wellFedUntil = now + Math.max(0, ms); saveSynergies(S); return S.wellFedUntil; }
export const fmtLeft = (ms) => { const s = Math.ceil(ms / 1000); return s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : s + 's'; };

/* ── passive cross-skill bonuses from levels ── */
export const lumberjackPct = (wcLvl) => Math.min(20, Math.floor(Math.max(0, wcLvl) / 5));
export const freshCatchPct = (fishLvl) => Math.min(20, Math.floor(Math.max(0, fishLvl) / 5));
export const forgedBrackets = () => skillLevel('smithing') >= 10 || skillLevel('mining') >= 10;
export const lumberPerChop = () => (skillLevel('woodcutting') >= 20 ? 2 : 1);

/** xp multiplier for a skill: { mult, pct, reasons: [{ label, pct }] } */
export function getSkillMultiplier(skillId, now = Date.now()) {
  const reasons = []; const add = (label, pct) => { if (pct > 0) reasons.push({ label, pct }); };
  if (skillId === 'construction') {
    const wc = skillLevel('woodcutting'); add('🪓 lumberjack framing (Woodcutting Lv ' + wc + ')', lumberjackPct(wc));
    if (forgedBrackets()) add('🔩 forged brackets (Smithing/Mining Lv 10+)', 10);
  }
  if (skillId === 'cooking') { const f = skillLevel('fishing'); add('🐟 fresh catch prep (Fishing Lv ' + f + ')', freshCatchPct(f)); }
  if (WELL_FED_SKILLS.includes(skillId) && wellFedActive(now)) add('🍽️ well-fed (' + fmtLeft(wellFedLeft(now)) + ' left)', WELL_FED_PCT);
  const C = cabinState();
  for (const id of ADDON_IDS) {
    if (!C.addons?.[id]) continue; const b = ADDON_BONUSES[id];
    if (id === 'porch') { if (C.movedIn && C.stage >= 3) add(b.label, b.all); continue; }
    if (b[skillId]) add(b.label, b[skillId]);
  }
  const pct = reasons.reduce((a, r) => a + r.pct, 0);
  return { mult: 1 + pct / 100, pct, reasons };
}

/** lumber discount on cabin stages + add-ons: 1 when Smithing or Mining is Lv 10+, else 0 */
export function getLumberDiscount() { return forgedBrackets() ? 1 : 0; }
export const discountedLumber = (base) => Math.max(1, (base | 0) - getLumberDiscount());

/** everything active right now, for the 📈 levels panel */
export function getActiveSynergies(now = Date.now()) {
  const out = []; const C = cabinState(); const wc = skillLevel('woodcutting'), fi = skillLevel('fishing');
  const lj = lumberjackPct(wc), fc = freshCatchPct(fi);
  out.push({ id: 'wc_lumber', icon: '🪓', label: 'chopping drops +' + lumberPerChop() + ' 🪵 for the cabin' + (lumberPerChop() === 1 ? ' (+2 at Woodcutting Lv 20)' : ''), skills: ['woodcutting', 'construction'], active: true });
  if (lj) out.push({ id: 'lumberjack', icon: '🪓', label: 'lumberjack framing', pct: lj, skills: ['construction'], active: true });
  if (forgedBrackets()) out.push({ id: 'forged', icon: '🔩', label: 'forged brackets · cabin builds −1 🪵', pct: 10, skills: ['construction'], active: true });
  if (fc) out.push({ id: 'fresh', icon: '🐟', label: 'fresh catch prep', pct: fc, skills: ['cooking'], active: true });
  const left = wellFedLeft(now);
  if (left > 0) out.push({ id: 'wellfed', icon: '🍽️', label: 'well-fed', pct: WELL_FED_PCT, left, skills: WELL_FED_SKILLS.slice(), active: true });
  for (const id of ADDON_IDS) {
    if (!C.addons?.[id]) continue; const b = ADDON_BONUSES[id];
    if (id === 'porch') { out.push({ id, icon: '🪑', label: C.movedIn && C.stage >= 3 ? b.label : 'cozy porch (move in together to switch it on)', pct: 10, skills: ['all'], active: !!(C.movedIn && C.stage >= 3) }); continue; }
    const sk = Object.keys(b).filter((k) => k !== 'label');
    out.push({ id, icon: { fireplace: '🔥', tackleBench: '🎣', smokehouse: '🍖', workshop: '🪚', lanterns: '🏮' }[id], label: b.label, pct: b[sk[0]], skills: sk, per: Object.fromEntries(sk.map((k) => [k, b[k]])), active: true });
  }
  return out;
}

/** called by skills.grant AFTER xp is added (never grants xp itself, so no loops). Woodcutting → lumber, Cooking → Well-Fed. */
export function onSkillXp(skillId, rawXp, opts = {}) {
  const res = { lumber: 0, wellFed: false };
  if (!(rawXp > 0)) return res;
  if (skillId === 'woodcutting') {
    const n = lumberPerChop(); res.lumber = n;
    try {
      if (cabinRef?.addLumber) cabinRef.addLumber(n);
      else { const st = store(); if (st) { const j = readJson(CABIN_KEY) || { v: 1, stage: 0, addons: {}, movedIn: false, tinkers: 0, lumber: 16 }; j.lumber = Math.max(0, (Number.isFinite(+j.lumber) ? +j.lumber : 16) + n); st.setItem(CABIN_KEY, JSON.stringify(j)); } }
    } catch { /* lumber is a bonus, never break xp */ }
  }
  if (skillId === 'cooking') { grantWellFed(WELL_FED_MS); res.wellFed = true; }
  return res;
}

/** short human text for one add-on's real bonus (cabin panel) */
export function addonBonusText(id) {
  const b = ADDON_BONUSES[id]; if (!b) return '';
  if (id === 'porch') return '+10% all-skills xp once moved in 💕';
  return Object.keys(b).filter((k) => k !== 'label').map((k) => '+' + b[k] + '% ' + k[0].toUpperCase() + k.slice(1) + ' xp').join(' · ');
}

// RuneScape-style skills for Mochi's world. Pure logic + localStorage (no DOM, no network, no accounts): each visitor's levels and
// unlocked tools live in THEIR browser only. Nothing here talks to the shared brain.

/* ── the real RuneScape XP curve ──
   xp(L) = floor( 1/4 * sum_{n=1}^{L-1} floor( n + 300 * 2^(n/7) ) ); level 99 = 13,034,431 */
export const MAX_LEVEL = 99;
export const MAX_XP = 200000000;
export const XP_TABLE = (() => { const t = [0, 0]; let pts = 0; for (let L = 2; L <= MAX_LEVEL; L++) { const n = L - 1; pts += Math.floor(n + 300 * Math.pow(2, n / 7)); t[L] = Math.floor(pts / 4); } return t; })();
export const xpForLevel = (L) => XP_TABLE[Math.max(1, Math.min(MAX_LEVEL, L | 0))];
export function levelForXp(xp) { xp = Math.max(0, +xp || 0); let lo = 1, hi = MAX_LEVEL; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (XP_TABLE[mid] <= xp) lo = mid; else hi = mid - 1; } return lo; }

/* ── skills: every one is tied to something Mochi already does in the world ── */
export const SKILLS = {
  fishing:    { name: 'Fishing',    icon: '🎣', color: '#3aa8d8', blurb: 'dock, south perch + rowboat. play it yourself in the fishing game, or send Mochi.' },
  cooking:    { name: 'Cooking',    icon: '🔥', color: '#e8743a', blurb: 'roasting fish + veggies on the campfire skewer.' },
  farming:    { name: 'Farming',    icon: '🌱', color: '#6bc46b', blurb: 'planting, watering and harvesting the garden plots.' },
  foraging:   { name: 'Foraging',   icon: '🧺', color: '#c8a050', blurb: 'worms, river shells, honey and acorn swaps.' },
  woodcutting:{ name: 'Woodcutting',icon: '🪓', color: '#a0703a', blurb: 'building the treehouse plank by plank (offcuts become firewood).' },
  music:      { name: 'Music',      icon: '🎸', color: '#b06ad8', blurb: 'jamming at the music spot and making beats on the laptop.' },
  art:        { name: 'Art',        icon: '🎨', color: '#e8609a', blurb: 'painting at the market and curating the gallery.' },
  agility:    { name: 'Agility',    icon: '🛹', color: '#f0a030', blurb: 'the skate ramp, the treehouse swing, skipping rocks.' },
  sailing:    { name: 'Sailing',    icon: '⛵', color: '#4a8ad8', blurb: 'rowing the little boat down the river and over to visit her.' },
  astronomy:  { name: 'Astronomy',  icon: '🔭', color: '#5a6ad8', blurb: 'stargazing on the knoll and watching clouds.' },
  flying:     { name: 'Flying',     icon: '✈️', color: '#8ab8d8', blurb: 'the bush plane over the Bitterroot (once it is owned).' },
  gaming:     { name: 'Gaming',     icon: '🎮', color: '#48b8a8', blurb: 'hunting the game disc and playing video games.' },
  wildlife:   { name: 'Wildlife',   icon: '🐦', color: '#8aa84a', blurb: 'the petrel burrow and whale watching at the telescope.' },
};
export const SKILL_IDS = Object.keys(SKILLS);

/* ── XP per finished activity (life.js activity id -> [skill, xp]). Mochi doing it on his own pays half; training you order, places you tap and what you play yourself pay full ── */
export const ACTIVITY_XP = {
  dig: ['foraging', 16], shells: ['foraging', 26], honey: ['foraging', 32], trade: ['foraging', 20],
  plant: ['farming', 14], water: ['farming', 9], harvest: ['farming', 38],
  fish: ['fishing', 6], cook: ['cooking', 45],
  treehouse: ['woodcutting', 48],
  jam: ['music', 38], beats: ['music', 55],
  paint: ['art', 60], curate: ['art', 28],
  skate: ['agility', 42], cruise: ['agility', 36], swing: ['agility', 30], skip: ['agility', 14],
  paddle: ['sailing', 60], visit: ['sailing', 45],
  stargaze: ['astronomy', 40], cloudwatch: ['astronomy', 14],
  fly: ['flying', 90],
  gaming: ['gaming', 40], disc: ['gaming', 50],
  burrow: ['wildlife', 34], telescope: ['wildlife', 30],
};
/* activities that only count when something actually happened (bag set by life.js steps) */
const NEEDS = { cook: (b) => !!b.what, plant: (b) => !!b.p, water: (b) => !!b.p, harvest: (b) => !!b.p };

/* ── fishing XP per catch: base by species, scaled by size ── */
export const FISH_XP = { sculpin: 20, sucker: 24, whitefish: 30, rainbow: 48, pikeminnow: 54, brook: 56, cutthroat: 62, brown: 72, bull: 110 };
export function catchXp({ species, inches = 12, frac, player = false, sweet = false } = {}) {
  const base = FISH_XP[species] || 30; const size = frac != null ? 0.7 + 0.6 * frac : Math.max(0.5, Math.min(1.6, 0.5 + inches / 24));
  return Math.round(base * size * (player ? 1.25 : 1) * (sweet ? 1.1 : 1));
}

/* ── items: tools + gear that unlock at skill levels. fx: xp = +% xp in that skill, yield = extra items, gate = a fishing-game shop tier / bait that needs the level ── */
const cape = (s) => [99, '🧥', `${SKILLS[s].name} cape`, `level 99! a tiny cape for a tiny legend. +5% ${SKILLS[s].name.toLowerCase()} xp.`, { xp: 0.05 }];
const T = {
  fishing: [
    [1, '🎣', 'willow rod', 'your first rod. smells like the Bitterroot.'],
    [8, '🧵', 'fluoro line', 'unlocks the fluoro line upgrade in the gear shop (tier 2).', { gate: 'line2' }],
    [12, '⚙️', 'smooth reel', 'unlocks the smooth reel upgrade in the gear shop (tier 2).', { gate: 'reel2' }],
    [15, '🦗', 'salmonfly', 'the big Bitterroot hatch fly. a bait in the fishing game: cutthroat + rainbow love it.', { gate: 'bait:salmonfly' }],
    [25, '🧵', 'braid line', 'unlocks the braid line upgrade in the gear shop (tier 3).', { gate: 'line3' }],
    [30, '🐠', 'streamer', 'a big predator bait: bull trout, browns + pikeminnow chase it.', { gate: 'bait:streamer' }],
    [35, '⚙️', 'pro reel', 'unlocks the pro reel upgrade in the gear shop (tier 3).', { gate: 'reel3' }],
    [50, '🎋', 'bamboo rod', 'a proper split-cane rod. +5% fishing xp.', { xp: 0.05 }],
    [75, '🎩', "guide's hat", 'every river guide wears one. +5% fishing xp.', { xp: 0.05 }],
    cape('fishing')],
  cooking: [
    [1, '🥢', 'roasting stick', 'the campfire skewer. good for fish and veggies.'],
    [5, '🥄', 'wooden spoon', 'stir stir. +3% cooking xp.', { xp: 0.03 }],
    [15, '🍳', 'cast-iron skillet', 'heavy, trusty. +5% cooking xp.', { xp: 0.05 }],
    [30, '🧂', 'spice pouch', 'a pinch of everything. +3% cooking xp.', { xp: 0.03 }],
    [45, '👨‍🍳', "chef's hat", 'tall. very serious. +5% cooking xp.', { xp: 0.05 }],
    cape('cooking')],
  farming: [
    [1, '🫘', 'seed pouch', 'carrot, garlic + kale to start.'],
    [8, '🥄', 'trowel', 'tidy digging: +1 crop every harvest.', { yield: 'farm', n: 1 }],
    [25, '🚿', 'brass watering can', 'drip, drip. +3% farming xp.', { xp: 0.03 }],
    [40, '🪱', 'rich compost', 'worm-powered soil: +1 more crop every harvest.', { yield: 'farm', n: 1 }],
    [55, '👒', 'straw hat', 'sun protection. +5% farming xp.', { xp: 0.05 }],
    cape('farming')],
  foraging: [
    [1, '🤲', 'bare wings', 'kiwis are built for rooting around.'],
    [6, '🧺', 'wicker basket', 'room for more river shells: +1 shell per shell hunt.', { yield: 'shell', n: 1 }],
    [15, '🐝', 'bee smoker', 'calm bees give more: +1 honey per harvest.', { yield: 'honey', n: 1 }],
    [30, '🥾', 'sturdy boots', 'for wading. +3% foraging xp.', { xp: 0.03 }],
    [50, '🎒', "forager's satchel", '+5% foraging xp.', { xp: 0.05 }],
    cape('foraging')],
  woodcutting: [
    [1, '🔨', 'pocket hammer', 'for treehouse planks.'],
    [7, '🪓', 'hatchet', 'treehouse offcuts: +1 firewood each time you build.', { yield: 'wood', n: 1 }],
    [20, '🪨', 'sharpening stone', '+3% woodcutting xp.', { xp: 0.03 }],
    [35, '🪓', 'felling axe', '+1 more firewood from every build.', { yield: 'wood', n: 1 }],
    [55, '🧥', 'lumberjack flannel', 'plaid power. +5% woodcutting xp.', { xp: 0.05 }],
    cape('woodcutting')],
  music: [
    [1, '🎤', 'little voice', 'beatboxing counts.'],
    [5, '🎵', 'capo', 'a tiny clamp. +3% music xp.', { xp: 0.03 }],
    [15, '🎸', 'fresh strings', 'bright and loud. +3% music xp.', { xp: 0.03 }],
    [30, '🔊', 'pocket amp', 'the whole island can hear. +5% music xp.', { xp: 0.05 }],
    [50, '🧢', 'beret', 'for a serious jam. +5% music xp.', { xp: 0.05 }],
    cape('music')],
  art: [
    [1, '✏️', 'stubby pencil', 'sketches on everything.'],
    [5, '🖌️', 'fine brush', '+3% art xp.', { xp: 0.03 }],
    [15, '🎨', 'pigment set', 'real colors. +3% art xp.', { xp: 0.03 }],
    [30, '🖼️', 'easel', 'stands up on its own. +5% art xp.', { xp: 0.05 }],
    [50, '🧑‍🎨', 'painter beret', '+5% art xp.', { xp: 0.05 }],
    cape('art')],
  agility: [
    [1, '👟', 'little sneakers', 'for the ramp.'],
    [5, '🛹', 'grip tape', 'sticky. +3% agility xp.', { xp: 0.03 }],
    [15, '🧤', 'wrist guards', 'fall like a pro. +3% agility xp.', { xp: 0.03 }],
    [30, '🛞', 'lucky wheels', 'extra roll. +5% agility xp.', { xp: 0.05 }],
    [50, '⛑️', 'helmet', 'safety first. +5% agility xp.', { xp: 0.05 }],
    cape('agility')],
  sailing: [
    [1, '🪵', 'driftwood paddle', 'the rowboat awaits.'],
    [5, '🚣', 'cedar oar', 'smooth strokes. +3% sailing xp.', { xp: 0.03 }],
    [15, '🧭', 'compass', 'never lost on the river. +3% sailing xp.', { xp: 0.03 }],
    [30, '⛵', 'sailor cap', 'captain mochi. +5% sailing xp.', { xp: 0.05 }],
    [50, '⚓', 'tiny anchor', '+5% sailing xp.', { xp: 0.05 }],
    cape('sailing')],
  astronomy: [
    [1, '👀', 'sharp eyes', 'good enough for Orion.'],
    [5, '🗺️', 'star chart', '+3% astronomy xp.', { xp: 0.03 }],
    [15, '🔭', 'binoculars', '+3% astronomy xp.', { xp: 0.03 }],
    [30, '🔦', 'red flashlight', 'saves your night vision. +5% astronomy xp.', { xp: 0.05 }],
    [50, '🌌', 'star atlas', '+5% astronomy xp.', { xp: 0.05 }],
    cape('astronomy')],
  flying: [
    [1, '🧣', 'scarf', 'the pilot look.'],
    [5, '🕶️', 'aviator goggles', '+3% flying xp.', { xp: 0.03 }],
    [15, '📒', 'flight log', '+3% flying xp.', { xp: 0.03 }],
    [30, '🎧', 'headset', '+5% flying xp.', { xp: 0.05 }],
    [50, '🧑‍✈️', 'captain wings pin', '+5% flying xp.', { xp: 0.05 }],
    cape('flying')],
  gaming: [
    [1, '🕹️', 'borrowed controller', 'two thumbs.'],
    [5, '🎮', 'controller grips', '+3% gaming xp.', { xp: 0.03 }],
    [15, '🍿', 'snack bowl', '+3% gaming xp.', { xp: 0.03 }],
    [30, '🎧', 'big headphones', '+5% gaming xp.', { xp: 0.05 }],
    [50, '🪑', 'gaming beanbag', '+5% gaming xp.', { xp: 0.05 }],
    cape('gaming')],
  wildlife: [
    [1, '👁️', 'curious beak', 'it sniffs out friends.'],
    [5, '📓', 'field notebook', '+3% wildlife xp.', { xp: 0.03 }],
    [15, '🔍', 'birding bins', '+3% wildlife xp.', { xp: 0.03 }],
    [30, '🤫', 'quiet boots', 'tiptoe. +5% wildlife xp.', { xp: 0.05 }],
    [50, '🪶', 'petrel feather', 'a gift from the burrow. +5% wildlife xp.', { xp: 0.05 }],
    cape('wildlife')],
};
/* more working tools: speed = that skill's activities finish faster; perks = small gameplay boosts (bite = fish bite sooner, net = bigger landing reach (m),
   cast = longer casts, cook = chance of an extra serving, worm = chance of an extra worm). Everything is local to the visitor and capped. */
const NEW_ITEMS = {
  fishing: [
    [10, '🕶️', 'polarized shades', 'see the fish under the glare: bites come about 10% sooner.', { perks: { bite: 0.1 } }],
    [18, '🥅', 'landing net', 'scoop it up: you can land a fish from a little farther out (+0.5 m).', { perks: { net: 0.5 } }],
    [20, '🧰', 'tackle box', 'everything in its place: casts go about 10% farther.', { perks: { cast: 0.1 } }],
    [40, '🔴', 'smart bobber', 'twitches at the first nibble: bites come about 10% sooner.', { perks: { bite: 0.1 } }],
  ],
  foraging: [
    [10, '🪣', 'worm bucket', 'a bucket with air holes: digging has a 25% chance of an extra worm.', { perks: { worm: 0.25 } }],
    [40, '🧤', 'digging gloves', 'grippy. digging has another 35% chance of an extra worm.', { perks: { worm: 0.35 } }],
  ],
  cooking: [[25, '🧈', 'butter dish', 'everything is better with butter: 20% chance of an extra serving.', { perks: { cook: 0.2 } }]],
};
/* existing items that also get a working effect: [name, extra fx, text added to the description] */
const SPEEDUP = { 'wooden spoon': .04, 'cast-iron skillet': .06, 'brass watering can': .05, 'straw hat': .05, 'sturdy boots': .05, "forager's satchel": .06, 'sharpening stone': .06, 'lumberjack flannel': .05,
  'fresh strings': .04, 'pocket amp': .06, 'fine brush': .04, 'easel': .06, 'wrist guards': .04, 'lucky wheels': .06, 'cedar oar': .05, 'compass': .05, 'binoculars': .04, 'red flashlight': .05,
  'flight log': .04, 'headset': .06, 'controller grips': .04, 'big headphones': .06, 'birding bins': .05, 'quiet boots': .06, "chef's hat": .05, 'painter beret': .04, 'sailor cap': .04, 'helmet': .04, 'beret': .04 };
const PERKS_ON = { 'cast-iron skillet': { cook: 0.15 }, 'spice pouch': { cook: 0.15 }, 'bamboo rod': { cast: 0.1 }, "guide's hat": { bite: 0.05 } };
export const ITEMS = [];
for (const sk of SKILL_IDS) {
  const rows = [...T[sk], ...(NEW_ITEMS[sk] || [])].sort((a, b) => a[0] - b[0]);
  for (const [lvl, icon, name, desc0, fx0] of rows) {
    let desc = desc0, fx = fx0 ? { ...fx0 } : null;
    if (SPEEDUP[name]) { fx = { ...(fx || {}), speed: SPEEDUP[name] }; desc += ` activities finish ${Math.round(SPEEDUP[name] * 100)}% faster.`; }
    if (PERKS_ON[name]) { fx = { ...(fx || {}), perks: { ...(fx?.perks || {}), ...PERKS_ON[name] } }; const k = Object.keys(PERKS_ON[name])[0]; desc += { cook: ' +15% chance of an extra serving.', cast: ' casts go about 10% farther.', bite: ' bites come about 5% sooner.' }[k] || ''; }
    ITEMS.push({ id: `${sk}:${name}`, skill: sk, lvl, icon, name, desc, fx });
  }
}
export const isWorking = (it) => !!(it.fx && (it.fx.xp || it.fx.yield || it.fx.gate || it.fx.speed || it.fx.perks));
export const itemsFor = (sk) => ITEMS.filter((i) => i.skill === sk);

const KEY = 'mochi.skills.v1';
const fmt = (n) => Math.floor(n).toLocaleString('en-US');
export { fmt as fmtXp };

export function createSkills({ storage = (typeof localStorage !== 'undefined' ? localStorage : null), mult = 1 } = {}) {
  const S = { v: 1, xp: {}, acts: 0 };
  try { const j = JSON.parse(storage?.getItem(KEY) || 'null'); if (j && typeof j === 'object') { for (const k of SKILL_IDS) S.xp[k] = Math.max(0, Math.min(MAX_XP, Math.floor(+j.xp?.[k] || 0))); S.acts = j.acts | 0; } } catch { /* fresh start */ }
  for (const k of SKILL_IDS) S.xp[k] ||= 0;
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: still works this visit */ } };
  const ls = { xp: [], level: [], change: [] };
  const emit = (t, d) => { for (const f of ls[t]) { try { f(d); } catch (e) { console.warn('skills listener', e); } } };
  const level = (sk) => levelForXp(S.xp[sk] || 0);
  const xp = (sk) => S.xp[sk] || 0;
  const total = () => SKILL_IDS.reduce((a, k) => a + level(k), 0);
  const totalXp = () => SKILL_IDS.reduce((a, k) => a + xp(k), 0);
  const owned = (it) => level(it.skill) >= it.lvl;
  /* perks come from owned tools */
  const perk = (kind) => ITEMS.reduce((a, it) => a + (owned(it) ? (it.fx?.yield === kind ? it.fx.n : 0) + (it.fx?.perks?.[kind] || 0) : 0), 0);
  const speed = (sk) => Math.min(0.3, ITEMS.reduce((a, it) => a + (owned(it) && it.skill === sk && it.fx?.speed ? it.fx.speed : 0), 0));
  const speedFor = (actId) => { const r = ACTIVITY_XP[actId]; return r ? speed(r[0]) : 0; };
  const boost = (sk) => ITEMS.reduce((a, it) => a + (owned(it) && it.skill === sk && it.fx?.xp ? it.fx.xp : 0), 0);
  const gateLevel = (gate) => ITEMS.find((i) => i.fx?.gate === gate)?.lvl ?? 1;
  const gateOpen = (gate) => { const it = ITEMS.find((i) => i.fx?.gate === gate); return !it || owned(it); };
  /* grant xp. amount is the base; tools boost it; `mult` is a testing knob (?xpx=) */
  function grant(sk, amount, opts = {}) {
    if (!SKILLS[sk] || !(amount > 0)) return null;
    const before = level(sk); const gain = Math.max(1, Math.round(amount * (1 + boost(sk)) * mult)); const was = S.xp[sk];
    S.xp[sk] = Math.min(MAX_XP, was + gain); S.acts++; const after = level(sk);
    const res = { skill: sk, gain: S.xp[sk] - was, before, after, src: opts.src || '', unlocked: [] };
    if (after > before) res.unlocked = ITEMS.filter((i) => i.skill === sk && i.lvl > before && i.lvl <= after);
    save(); emit('xp', res); if (after > before) emit('level', res); emit('change', res); return res;
  }
  /* life.js calls this when an activity finishes. who: { user, tag } -> full xp when the visitor directed it, half when Mochi did it on his own */
  function grantActivity(id, bag = {}, who = {}) {
    const row = ACTIVITY_XP[id]; if (!row) return null; if (NEEDS[id] && !NEEDS[id](bag || {})) return null;
    let [sk, base] = row; if (id === 'treehouse' && bag?.done) base = 12;
    return grant(sk, base * (who.user || who.tag ? 1 : 0.5), { src: id });
  }
  function grantCatch(c, who = {}) { const player = !!c?.player; return grant('fishing', catchXp(c) * (player || who.user || who.tag ? 1 : 0.5), { src: 'catch' }); }
  const reset = () => { for (const k of SKILL_IDS) S.xp[k] = 0; S.acts = 0; save(); emit('change', null); };
  const set = (sk, lv) => { if (SKILLS[sk]) { S.xp[sk] = xpForLevel(lv); save(); emit('change', null); } };
  const setXp = (sk, x) => { if (SKILLS[sk]) { S.xp[sk] = Math.max(0, Math.min(MAX_XP, Math.floor(x))); save(); emit('change', null); } }; /* quiet (testing/debug) */
  return {
    level, xp, total, totalXp, owned, perk, boost, speed, speedFor, gateOpen, gateLevel, grant, grantActivity, grantCatch, reset, set, setXp, save,
    get acts() { return S.acts; }, get maxTotal() { return SKILL_IDS.length * MAX_LEVEL; },
    progress(sk) { const L = level(sk), x = xp(sk); if (L >= MAX_LEVEL) return { L, x, cur: XP_TABLE[L], next: null, frac: 1, toNext: 0 }; const a = XP_TABLE[L], b = XP_TABLE[L + 1]; return { L, x, cur: a, next: b, frac: (x - a) / (b - a), toNext: b - x }; },
    on(t, f) { ls[t]?.push(f); return () => { ls[t] = ls[t].filter((q) => q !== f); }; },
  };
}

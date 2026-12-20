// RuneScape-style skills for Mochi's world. Pure logic + localStorage (no DOM, no network, no accounts): each visitor's levels and
// unlocked tools live in THEIR browser only. Nothing here talks to the shared brain.

/* ── a gentler RuneScape-style XP curve (Dec 2026 pacing pass) ──
   xp(L) = floor( 1/4 * sum_{n=1}^{L-1} floor( n + 300 * 2^(n/10) ) ); level 99 = 998,458 (was 2^(n/7), 13,034,431).
   The table only went DOWN, so saved xp can only mean the same or a higher level: nobody loses progress. */
import { bindSynergySkills, getSkillMultiplier, onSkillXp } from './synergies.js'; // 🔗 cross-skill synergies

export const MAX_LEVEL = 99;
export const MAX_XP = 200000000;
export const XP_RATE = 4; /* ⚡ global pacing boost: every xp grant (all skills, offline too) pays 4x */
export const XP_TABLE = (() => { const t = [0, 0]; let pts = 0; for (let L = 2; L <= MAX_LEVEL; L++) { const n = L - 1; pts += Math.floor(n + 300 * Math.pow(2, n / 10)); t[L] = Math.floor(pts / 4); } return t; })();
export const xpForLevel = (L) => XP_TABLE[Math.max(1, Math.min(MAX_LEVEL, L | 0))];
export function levelForXp(xp) { xp = Math.max(0, +xp || 0); let lo = 1, hi = MAX_LEVEL; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (XP_TABLE[mid] <= xp) lo = mid; else hi = mid - 1; } return lo; }

/* ── skills: every one is tied to something Mochi already does in the world ── */
export const SKILLS = {
  fishing:    { name: 'Fishing',    icon: '🎣', color: '#3aa8d8', blurb: 'dock, south perch + rowboat. play it yourself in the fishing game, or send Mochi.' },
  cooking:    { name: 'Cooking',    icon: '🔥', color: '#e8743a', blurb: 'roasting fish + veggies on the campfire skewer.' },
  farming:    { name: 'Farming',    icon: '🌱', color: '#6bc46b', blurb: 'planting, watering and harvesting the garden plots.' },
  foraging:   { name: 'Foraging',   icon: '🧺', color: '#c8a050', blurb: 'worms, river shells, honey and acorn swaps, plus wild Montana picks around the island (huckleberries, morels, rose hips…) that change with the seasons and go in the 🔥 cooking game.' },
  mining:     { name: 'Mining',     icon: '⛏️', color: '#8a7f9a', blurb: 'swing a pickaxe at the rocky outcrop on the River Overlook hill: stone, copper, iron, silver, gold, garnet and Yogo sapphire. play the ⛏️ mine game yourself.' },
  smithing:   { name: 'Smithing',   icon: '🔨', color: '#d0703a', blurb: 'the little forge by the rocky outcrop: smelt the ore you mined into bars, then hammer out pickaxe upgrades, fishing lures and shiny trinkets. play it at the 🔨 forge.' },
  woodcutting:{ name: 'Woodcutting',icon: '🪓', color: '#a0703a', blurb: 'chop trees across the river and carry the logs back to the wood generator. play the 🪓 chop game yourself at any tree in the wood yard. treehouse offcuts still become firewood.' },
  music:      { name: 'Music',      icon: '🎸', color: '#b06ad8', blurb: 'jamming at the music spot and making beats on the laptop.' },
  art:        { name: 'Art',        icon: '🎨', color: '#e8609a', blurb: 'painting at the market and curating the gallery.' },
  agility:    { name: 'Agility',    icon: '🛹', color: '#f0a030', blurb: 'the skate ramp, the treehouse swing, skipping rocks.' },
  sailing:    { name: 'Sailing',    icon: '⛵', color: '#4a8ad8', blurb: 'rowing the little boat down the river and over to visit her. play the 🚣 river run yourself at the rowboat on the dock.' },
  astronomy:  { name: 'Astronomy',  icon: '🔭', color: '#5a6ad8', blurb: 'stargazing on the knoll and watching clouds.' },
  flying:     { name: 'Flying',     icon: '✈️', color: '#8ab8d8', blurb: 'the bush plane over the Bitterroot (once it is owned).' },
  gaming:     { name: 'Gaming',     icon: '🎮', color: '#48b8a8', blurb: 'hunting the game disc and playing video games.' },
  wildlife:   { name: 'Wildlife',   icon: '🐦', color: '#8aa84a', blurb: 'the petrel burrow and whale watching at the telescope.' },
  construction:{ name: 'Construction',icon: '🔨', color: '#c87f3a', blurb: 'start with the treehouse, build a cozy cabin for mochi and juniper, and add upgrades onto it for extra xp.' },
};
export const SKILL_IDS = Object.keys(SKILLS);

/* ── XP per finished activity (life.js activity id -> [skill, xp]). Mochi doing it on his own pays half; training you order, places you tap and what you play yourself pay full ── */
export const ACTIVITY_XP = {
  dig: ['foraging', 16], shells: ['foraging', 26], honey: ['foraging', 32], trade: ['foraging', 20],
  plant: ['farming', 14], water: ['farming', 9], harvest: ['farming', 38],
  fish: ['fishing', 6], cook: ['cooking', 45],
  treehouse: ['construction', 48], // 🔨 building the treehouse trains Construction (was Woodcutting)
  jam: ['music', 38], beats: ['music', 55],
  paint: ['art', 60], curate: ['art', 28],
  skate: ['agility', 42], cruise: ['agility', 36], swing: ['agility', 30], skip: ['agility', 14],
  paddle: ['sailing', 60], visit: ['sailing', 45],
  stargaze: ['astronomy', 40], cloudwatch: ['astronomy', 14],
  fly: ['flying', 90],
  gaming: ['gaming', 40], disc: ['gaming', 50],
  burrow: ['wildlife', 34], telescope: ['wildlife', 30],
  cabin_stage: ['construction', 120], cabin_addon: ['construction', 160], cabin_tinker: ['construction', 22],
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
const cape = (s) => [99, '🧥', `${SKILLS[s].name} cape`, `level 99! a tiny cape for a tiny legend. +10% ${SKILLS[s].name.toLowerCase()} xp, 10% faster, 10% chance of double xp, and a 10% chance to find a bonus item after each activity.`, { xp: 0.1, speed: 0.1, lucky: 0.1, perks: { find: 0.1 } }];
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
  smithing: [
    [3, '🧤', 'smith gloves', 'no burnt fingers. +3% smithing xp.', { xp: 0.03 }],
    [12, '🥽', 'forge goggles', 'sparks, meet lenses. +3% smithing xp.', { xp: 0.03 }],
    [25, '🧢', 'foundry cap', 'sweat-proof. +4% smithing xp.', { xp: 0.04 }],
    [40, '🥩', 'leather apron', 'toasty. +5% smithing xp.', { xp: 0.05 }],
    [60, '🔨', 'master hammer', 'ring ring ring. +5% smithing xp.', { xp: 0.05, lucky: 0.05 }],
    cape('smithing')],
  mining: [
    [1, '⛏️', 'stone pickaxe', 'a rock tied to a stick. it works!'],
    [10, '🪖', 'hard hat', 'safety first. +3% mining xp.', { xp: 0.03 }],
    [25, '🔦', 'headlamp', 'see every glint. +3% mining xp.', { xp: 0.03 }],
    [40, '🧪', 'assay kit', 'know your rocks. +5% mining xp.', { xp: 0.05 }],
    [60, '🎒', "prospector's pack", '+5% mining xp.', { xp: 0.05 }],
    cape('mining')],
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
  construction: [
    [1, '🔨', 'treehouse planks', 'start with the treehouse: every time Mochi works on it, you earn Construction xp.'],
    [2, '📐', 'cabin foundation plans', 'unlocks stage 1 of the cabin: a stone foundation + timber floor deck on the cabin plot.'],
    [3, '🪵', 'log wall kit', 'unlocks stage 2 of the cabin: warm log walls, a framed doorway + side windows.'],
    [4, '🏠', 'roof trusses', 'unlocks stage 3 of the cabin: a pitched timber roof, wooden door, glowing windows + welcome mat.'],
    [5, '🪚', 'hand saw', 'steady cuts. +3% construction xp.', { xp: 0.03 }],
    [12, '🧰', "builder's tool belt", 'hammer, nails + tape measure. +3% construction xp.', { xp: 0.03 }],
    [20, '📏', 'brass level', 'everything sits straight. +5% construction xp.', { xp: 0.05 }],
    [35, '🦺', "builder's vest", 'hi-vis kiwi. +5% construction xp.', { xp: 0.05 }],
    [50, '🏗️', 'master builder badge', 'the cabin is only the beginning. +5% construction xp, 5% chance of double xp.', { xp: 0.05, lucky: 0.05 }],
    cape('construction')],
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
  mining: [
    [5, '🧤', 'leather gloves', 'no blisters: the ⛏️ mine game sweet spot is 10% wider.', { perks: { vein: 0.1 } }],
    [12, '⛏️', 'bronze pickaxe', 'a real pickaxe: quicker swings and a wider sweet spot.', { perks: { pick: 0.1 } }],
    [20, '💎', 'loupe', 'spot the sparkle: 4% chance of a bonus gem on every perfect strike.', { perks: { gem: 0.04 } }],
    [30, '⛏️', 'iron pickaxe', 'bites the rock.', { perks: { pick: 0.15 }, lucky: 0.05 }],
    [35, '🪨', 'ore sack', '25% chance of an extra ore from every rock.', { perks: { oreyield: 0.25 } }],
    [42, '🎯', 'steady stance', 'the mine game sweet spot is another 15% wider.', { perks: { vein: 0.15 } }],
    [50, '⛏️', 'steel pickaxe', 'clean strikes.', { perks: { pick: 0.2, oreyield: 0.5 } }],
    [65, '💎', 'gem sense', 'another 4% bonus gem chance.', { perks: { gem: 0.04 } }],
    [75, '⛏️', 'mithril pickaxe', 'glows faintly blue.', { perks: { pick: 0.25, oreyield: 1 } }],
    [90, '🏔️', 'mountain heart', 'the hill gives up its treasures.', { lucky: 0.1, perks: { gem: 0.05 } }],
  ],
  foraging: [
    [8, '🫐', 'berry rake', 'a little comb for bushes: 30% chance of an extra wild pick.', { perks: { pickyield: 0.3 } }],
    [18, '🔪', 'mushroom knife', 'clean cuts: wild patches regrow 15% faster.', { perks: { regrow: 0.15 } }],
    [28, '📖', 'field guide', 'you know where to look: +1 from every wild patch.', { perks: { pickyield: 1 } }],
    [45, '🧺', 'huckleberry pail', 'the good pail. 50% chance of an extra pick, patches regrow 15% faster.', { perks: { pickyield: 0.5, regrow: 0.15 } }],
    [10, '🪣', 'worm bucket', 'a bucket with air holes: digging has a 25% chance of an extra worm.', { perks: { worm: 0.25 } }],
    [40, '🧤', 'digging gloves', 'grippy. digging has another 35% chance of an extra worm.', { perks: { worm: 0.35 } }],
  ],
  cooking: [[25, '🧈', 'butter dish', 'everything is better with butter: 20% chance of an extra serving.', { perks: { cook: 0.2 } }]],
};
/* ── level benefits (Dec 2026): every skill pays real gameplay rewards as it levels, RuneScape-style. fx keys:
   speed = that skill's activities finish faster · xp = +% xp · lucky = chance a finished activity pays DOUBLE xp
   perks.* = fish (bonus fish) · worm · cook (extra serving) · farm (+crops) · shell · honey · wood (treehouse offcuts) · find (chance of a bonus item after any activity)
   · run (Mochi + walk-mode move faster) · wade (wade the river faster) · nightEye (brighter nights) · bite/cast/net (fishing game)
   · chop (chop faster; chop game: quicker swings + wider sweet spot) · sweet (chop game: wider sweet spot) · cutyield (+logs per tree) · carry (carry more logs) · burn (generator burns longer)
   · steer (river run: snappier steering) · hull (river run: +hearts) · calm (river run: weaker eddies). */
const MS = {
  fishing: [
    [4, '🎣', 'fibreglass rod', 'springy and light.', { speed: 0.05 }],
    [22, '🐟', 'lucky bucket', 'the fish like the smell.', { perks: { fish: 0.15 } }],
    [45, '🏆', 'trophy lure', 'shiny enough to make a trout show off.', { lucky: 0.1, perks: { fish: 0.15 } }],
    [60, '🎣', 'carbon rod', 'barely weighs anything.', { speed: 0.08, perks: { cast: 0.1, bite: 0.1 } }],
    [85, '🌊', 'river whisperer', 'fish practically jump in.', { perks: { fish: 0.2, bite: 0.1 }, lucky: 0.05 }],
  ],
  cooking: [
    [10, '🔥', 'bellows', 'fires burn hotter.', { speed: 0.06 }],
    [20, '🍖', 'secret marinade', 'smells incredible.', { lucky: 0.08 }],
    [35, '🥘', 'dutch oven', 'room for seconds.', { perks: { cook: 0.15 } }],
    [55, '📒', 'recipe binder', 'tabbed and stained.', { speed: 0.06, perks: { cook: 0.15 } }],
    [75, '🍽️', 'feast platter', 'serves the whole island.', { perks: { cook: 0.2 }, lucky: 0.08 }],
  ],
  farming: [
    [3, '💧', 'soaker hose', 'water the whole row at once.', { speed: 0.05 }],
    [15, '🧑‍🌾', 'scarecrow', 'keeps the squirrel honest.', { lucky: 0.06 }],
    [30, '🪴', 'greenhouse pots', 'seedlings get a head start.', { perks: { farm: 1 } }],
    [50, '🚜', 'mini tractor', 'vroom, but small.', { speed: 0.08, lucky: 0.05 }],
    [70, '🌻', 'prize blooms', 'blue-ribbon produce.', { perks: { farm: 1 }, lucky: 0.08 }],
  ],
  foraging: [
    [3, '🧤', 'garden gloves', 'no more thorny fingers.', { speed: 0.05 }],
    [12, '🗺️', 'forager map', 'x marks the huckleberries.', { perks: { find: 0.08 } }],
    [22, '🍯', 'honey dipper', 'drip drip drip.', { perks: { honey: 1 } }],
    [35, '🐚', 'shell sieve', 'sift the shallows.', { perks: { shell: 1 } }],
    [50, '🪣', 'deep bucket', 'room for fat worms.', { perks: { worm: 0.3, find: 0.06 } }],
    [70, '🧙', "herbalist's pouch", 'smells like pine and secrets.', { lucky: 0.08, perks: { find: 0.1 } }],
  ],
  woodcutting: [
    [5, '🧤', 'work gloves', 'tough hands, tougher grip.', { perks: { carry: 1 } }],
    [8, '📏', 'chalk line', 'mark the cut first: the 🪓 chop game sweet spot is 10% wider.', { perks: { sweet: 0.1 } }],
    [12, '🪓', 'bronze axe', 'a proper chopping axe.', { perks: { chop: 0.1 } }],
    [15, '🛷', 'log sled', 'drag more logs home.', { perks: { carry: 1 } }],
    [25, '🔥', 'seasoned logs', 'dried by the fire. burn longer.', { perks: { burn: 0.15 } }],
    [22, '🎯', 'steady grip', 'the chop game sweet spot is another 10% wider.', { perks: { sweet: 0.1 } }],
    [30, '🪓', 'iron axe', 'bites deep.', { perks: { chop: 0.15 }, lucky: 0.05 }],
    [35, '🪚', 'splitting wedge', 'a 25% chance of an extra log from every tree.', { perks: { cutyield: 0.25 } }],
    [40, '👁️', 'lumberjack eye', 'the chop game sweet spot is another 15% wider.', { perks: { sweet: 0.15 } }],
    [45, '🛒', 'wheelbarrow', 'a barrow of logs at once.', { perks: { carry: 2 } }],
    [50, '🪓', 'steel axe', 'one clean swing.', { perks: { chop: 0.2, cutyield: 0.5 } }],
    [65, '🔥', 'iron grate', 'logs burn slow and steady.', { perks: { burn: 0.25 } }],
    [70, '🌲', "timber cruiser's eye", 'the chop game sweet spot is another 15% wider.', { perks: { sweet: 0.15 } }],
    [75, '🪓', 'mithril axe', 'glows faintly blue.', { perks: { chop: 0.25, cutyield: 1 } }],
    [90, '🌲', "forester's blessing", 'the trees hold still for you.', { perks: { burn: 0.25 }, lucky: 0.1 }],
  ],
  music: [
    [3, '🎹', 'pocket keys', 'a tiny keyboard.', { speed: 0.05 }],
    [12, '🥁', 'shaker', 'keeps time.', { lucky: 0.06 }],
    [22, '🎧', 'studio cans', 'hear every note.', { speed: 0.05, perks: { find: 0.06 } }],
    [38, '🎙️', 'good mic', 'the squirrel is a fan.', { lucky: 0.08 }],
    [55, '🎚️', 'mixing deck', 'blend it all.', { speed: 0.08, perks: { find: 0.08 } }],
    [75, '🎫', 'stage pass', 'backstage at the cliff.', { lucky: 0.1, speed: 0.08 }],
  ],
  art: [
    [3, '🧽', 'paint rag', 'smudge responsibly.', { speed: 0.05 }],
    [12, '🖍️', 'good crayons', 'vivid.', { lucky: 0.06 }],
    [22, '🧴', 'quick-dry paint', 'ready before you blink.', { speed: 0.06, perks: { find: 0.06 } }],
    [38, '🖼️', 'gallery frames', 'everything looks expensive.', { lucky: 0.08 }],
    [55, '🪞', 'studio skylight', 'perfect light.', { speed: 0.08, perks: { find: 0.08 } }],
    [75, '🏛️', 'museum wing', 'a wall with your name on it.', { lucky: 0.1, speed: 0.08 }],
  ],
  agility: [
    [3, '👟', 'trail runners', 'light on the feet.', { perks: { run: 0.05 } }],
    [12, '🏃', 'sprint spikes', 'dig in and go.', { perks: { run: 0.06 }, speed: 0.04 }],
    [22, '🧘', 'balance band', 'stay on the board.', { lucky: 0.06 }],
    [35, '🦘', 'spring soles', 'boing.', { perks: { run: 0.08 } }],
    [50, '⚡', 'lightning laces', 'zip.', { speed: 0.08, perks: { run: 0.08 } }],
    [70, '🥷', 'parkour gloves', 'catch every ledge.', { lucky: 0.08, perks: { run: 0.08 } }],
  ],
  sailing: [
    [4, '🛶', 'waxed paddle', 'glides.', { speed: 0.05, perks: { steer: 0.1 } }],
    [14, '🥾', 'river boots', 'wade without wobbling.', { perks: { wade: 0.15 } }],
    [25, '🧥', 'dry jacket', 'splash-proof.', { perks: { wade: 0.2, hull: 1 }, lucky: 0.05 }],
    [40, '⛵', 'little sail', 'catches the canyon wind.', { speed: 0.08, lucky: 0.05, perks: { steer: 0.15 } }],
    [60, '🗺️', 'river chart', 'every eddy marked.', { lucky: 0.08, perks: { find: 0.08, calm: 0.2 } }],
    [80, '🚤', "captain's wheel", 'steady hands.', { speed: 0.08, perks: { wade: 0.2, steer: 0.15, hull: 1 } }],
  ],
  astronomy: [
    [3, '🕯️', 'pocket candle', 'a little glow to see by.', { perks: { nightEye: 0.06 } }],
    [12, '🧼', 'lens cloth', 'crystal clear.', { lucky: 0.06 }],
    [22, '🌙', 'moon filter', 'sharper nights.', { perks: { nightEye: 0.08 } }],
    [38, '🔭', 'tabletop scope', 'saturn has rings!', { speed: 0.08, perks: { find: 0.08 } }],
    [55, '📅', 'sky almanac', 'know what rises when.', { lucky: 0.08, perks: { nightEye: 0.08 } }],
    [75, '🌌', 'constellation lens', 'your eyes drink in the dark.', { perks: { nightEye: 0.1 }, speed: 0.08 }],
  ],
  flying: [
    [3, '🪁', 'paper plane', 'practice makes perfect.', { speed: 0.05 }],
    [12, '🌬️', 'wind meter', 'read the sky.', { lucky: 0.06 }],
    [22, '🪂', 'spare chute', 'just in case.', { perks: { find: 0.08 } }],
    [38, '🛩️', 'tuned prop', 'sings at altitude.', { speed: 0.08, lucky: 0.05 }],
    [55, '🗺️', 'aerial charts', 'see the secret spots.', { perks: { find: 0.1 }, speed: 0.05 }],
    [75, '🎖️', 'ace badge', 'the hangar salutes you.', { lucky: 0.1, speed: 0.08 }],
  ],
  gaming: [
    [3, '🔋', 'spare batteries', 'no mid-boss deaths.', { speed: 0.05 }],
    [12, '💾', 'save file', 'never lose progress.', { lucky: 0.06 }],
    [22, '🕹️', 'arcade stick', 'clicky.', { speed: 0.06, perks: { find: 0.06 } }],
    [38, '🏆', 'high score', 'tell everyone.', { lucky: 0.08 }],
    [55, '🖥️', 'second screen', 'walkthrough open.', { speed: 0.08, perks: { find: 0.08 } }],
    [75, '🥋', 'speedrun belt', 'any% unlocked.', { speed: 0.08, lucky: 0.1 }],
  ],
  construction: [
    [6, '🪑', 'porch know-how', 'cabin add-ons unlocked from here on: porch, fireplace, tackle bench, smokehouse, workshop, flower boxes + lanterns. +3% construction xp.', { xp: 0.03 }],
    [15, '🪛', 'cordless drill', 'zip zip. building goes faster.', { speed: 0.06 }],
    [30, '🧱', 'stone chisel', 'tidy stonework.', { lucky: 0.06 }],
    [45, '🏘️', 'architect drawings', 'plans for everything.', { speed: 0.06, xp: 0.03 }],
    [60, '🏆', 'master builder', 'nothing on the island is beyond you.', { lucky: 0.08, speed: 0.06 }],
    [80, '👑', 'grand architect', 'the Bitterroot builds differently now.', { xp: 0.05, lucky: 0.08 }],
  ],
  wildlife: [
    [3, '🥜', 'trail mix', 'friends follow snacks.', { perks: { find: 0.06 } }],
    [12, '📷', 'trail cam', 'caught on camera.', { lucky: 0.06 }],
    [22, '🧣', 'camo scarf', 'blend in.', { speed: 0.06 }],
    [38, '🔭', 'spotting scope', 'far-off whales.', { perks: { find: 0.08 }, speed: 0.05 }],
    [55, '🪺', 'nest whisperer', 'the petrels trust you.', { lucky: 0.08, perks: { find: 0.08 } }],
    [75, '🦉', 'owl pal', 'a wise friend.', { speed: 0.08, lucky: 0.1 }],
  ],
};
for (const k in MS) NEW_ITEMS[k] = [...(NEW_ITEMS[k] || []), ...MS[k].map((r) => [...r.slice(0, 4), { ...r[4], fresh: true }])];
/** one line saying what an item's working effect does (shown in the levels panel) */
export function benefitText(fx) {
  if (!fx) return '';
  const pc = (n) => `${Math.round(n * 100)}%`; const out = [];
  if (fx.speed) out.push(`⚡ ${pc(fx.speed)} faster`);
  if (fx.xp) out.push(`✨ +${pc(fx.xp)} xp`);
  if (fx.lucky) out.push(`🍀 ${pc(fx.lucky)} chance of double xp`);
  const P = { ...(fx.perks || {}) }; if (fx.yield) P[fx.yield] = (P[fx.yield] || 0) + (fx.n || 1);
  const TXT = { fish: (n) => `🐟 ${pc(n)} chance of a bonus fish`, worm: (n) => `🪱 ${pc(n)} chance of an extra worm`, cook: (n) => `🍢 ${pc(n)} chance of an extra serving`, farm: (n) => `🥕 +${n} crop per harvest`,
    shell: (n) => `🐚 +${n} shell per hunt`, honey: (n) => `🍯 +${n} honey per harvest`, wood: (n) => `🪵 +${n} treehouse offcut`, find: (n) => `🎁 ${pc(n)} chance of a bonus find after an activity`,
    run: (n) => `👟 move ${pc(n)} faster`, wade: (n) => `🌊 wade the river ${pc(n)} faster`, nightEye: (n) => `🌙 nights look ${pc(n)} brighter`, bite: (n) => `🐠 bites ${pc(n)} sooner`, cast: (n) => `🎯 casts ${pc(n)} farther`,
    net: (n) => `🥅 +${n} m landing reach`, chop: (n) => `🪓 chop ${pc(n)} faster (chop game: quicker swings + a wider sweet spot)`, sweet: (n) => `🎯 chop game sweet spot ${pc(n)} wider`, cutyield: (n) => `🪵 +${n} log per tree`, carry: (n) => `🎒 carry +${n} log${n > 1 ? 's' : ''}`, burn: (n) => `🔥 generator burns ${pc(n)} longer`,
    pick: (n) => `⛏️ mine game: quicker swings + a ${pc(n)} wider sweet spot`, vein: (n) => `🎯 mine game sweet spot ${pc(n)} wider`, gem: (n) => `💎 ${pc(n)} bonus gem chance per perfect strike`, oreyield: (n) => `🪨 +${n} ore per rock`,
    pickyield: (n) => `🫐 +${n} per wild pick`, regrow: (n) => `🌱 wild patches regrow ${pc(n)} faster`,
    steer: (n) => `🚣 river run steering ${pc(n)} snappier`, hull: (n) => `🛟 river run +${n} heart${n > 1 ? 's' : ''}`, calm: (n) => `🌊 river run currents ${pc(n)} calmer` };
  for (const k in P) if (P[k] && TXT[k]) out.push(TXT[k](P[k]));
  if (fx.gate) out.push('🔓 unlocks gear/bait');
  return out.join(' · ');
}
/* existing items that also get a working effect: [name, extra fx, text added to the description] */
const SPEEDUP = { 'wooden spoon': .04, 'cast-iron skillet': .06, 'brass watering can': .05, 'straw hat': .05, 'sturdy boots': .05, "forager's satchel": .06, 'sharpening stone': .06, 'lumberjack flannel': .05,
  'fresh strings': .04, 'pocket amp': .06, 'fine brush': .04, 'easel': .06, 'wrist guards': .04, 'lucky wheels': .06, 'cedar oar': .05, 'compass': .05, 'binoculars': .04, 'red flashlight': .05,
  'flight log': .04, 'headset': .06, 'controller grips': .04, 'big headphones': .06, 'birding bins': .05, 'quiet boots': .06, "chef's hat": .05, 'painter beret': .04, 'sailor cap': .04, 'helmet': .04, 'beret': .04 };
const PERKS_ON = { 'cast-iron skillet': { cook: 0.15 }, 'spice pouch': { cook: 0.15 }, 'bamboo rod': { cast: 0.1 }, "guide's hat": { bite: 0.05 }, compass: { calm: 0.15 }, 'sailor cap': { steer: 0.1 } }; /* sailor cap used to add a heart too, which stacked with the dry jacket (4th heart at 25, a surprise 5th at 30). hearts are now 3 + dry jacket (25) + captain's wheel (80) */
export const ITEMS = [];
for (const sk of SKILL_IDS) {
  const rows = [...T[sk], ...(NEW_ITEMS[sk] || [])].sort((a, b) => a[0] - b[0]);
  for (const [lvl, icon, name, desc0, fx0] of rows) {
    let desc = desc0, fx = fx0 ? { ...fx0 } : null;
    if (SPEEDUP[name]) { fx = { ...(fx || {}), speed: SPEEDUP[name] }; desc += ` activities finish ${Math.round(SPEEDUP[name] * 100)}% faster.`; }
    if (PERKS_ON[name]) { fx = { ...(fx || {}), perks: { ...(fx?.perks || {}), ...PERKS_ON[name] } }; const k = Object.keys(PERKS_ON[name])[0]; desc += { cook: ' +15% chance of an extra serving.', cast: ' casts go about 10% farther.', bite: ' bites come about 5% sooner.', calm: ' river run currents push you about 15% less.', hull: ' +1 heart in the river run.', steer: ' river run steering 10% snappier.' }[k] || ''; }
    ITEMS.push({ id: `${sk}:${name}`, skill: sk, lvl, icon, name, desc, fx });
  }
}
export const isWorking = (it) => !!(it.fx && (it.fx.xp || it.fx.yield || it.fx.gate || it.fx.speed || it.fx.perks || it.fx.lucky));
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
  const speed = (sk) => Math.min(0.6, ITEMS.reduce((a, it) => a + (owned(it) && it.skill === sk && it.fx?.speed ? it.fx.speed : 0), 0));
  const speedFor = (actId) => { const r = ACTIVITY_XP[actId]; return r ? speed(r[0]) : 0; };
  const luck = (sk) => Math.min(0.5, ITEMS.reduce((a, it) => a + (owned(it) && it.skill === sk && it.fx?.lucky ? it.fx.lucky : 0), 0));
  /* what a skill is paying you right now (sums of everything owned), for the levels panel */
  function benefits(sk) {
    const o = ITEMS.filter((it) => it.skill === sk && owned(it) && it.fx); const P = {}; let xpb = 0;
    for (const it of o) { xpb += it.fx.xp || 0; if (it.fx.yield) P[it.fx.yield] = (P[it.fx.yield] || 0) + (it.fx.n || 1); for (const k in (it.fx.perks || {})) P[k] = (P[k] || 0) + it.fx.perks[k]; }
    return { speed: speed(sk), lucky: luck(sk), xp: xpb, perks: P };
  }
  const boost = (sk) => ITEMS.reduce((a, it) => a + (owned(it) && it.skill === sk && it.fx?.xp ? it.fx.xp : 0), 0);
  const gateLevel = (gate) => ITEMS.find((i) => i.fx?.gate === gate)?.lvl ?? 1;
  const gateOpen = (gate) => { const it = ITEMS.find((i) => i.fx?.gate === gate); return !it || owned(it); };
  /* grant xp. amount is the base; tools boost it; `mult` is a testing knob (?xpx=); synergy = 🔗 cross-skill multiplier (opts.synergy === false skips it) */
  let synDepth = 0;
  function grant(sk, amount, opts = {}) {
    if (!SKILLS[sk] || !(amount > 0)) return null;
    let syn = 1; if (opts.synergy !== false) { try { syn = getSkillMultiplier(sk).mult || 1; } catch (e) { console.warn('synergy', e); } }
    const before = level(sk); const lucky = opts.roll !== false && Math.random() < luck(sk); const gain = Math.max(1, Math.round(amount * XP_RATE * (1 + boost(sk)) * mult * syn * (lucky ? 2 : 1))); const was = S.xp[sk];
    S.xp[sk] = Math.min(MAX_XP, was + gain); S.acts++; const after = level(sk);
    const res = { skill: sk, gain: S.xp[sk] - was, before, after, src: opts.src || '', unlocked: [], lucky };
    if (after > before) res.unlocked = ITEMS.filter((i) => i.skill === sk && i.lvl > before && i.lvl <= after);
    save();
    /* 🔗 Woodcutting drops 🪵 lumber for the cabin, Cooking starts the Well-Fed buff. Guarded against re-entry; onSkillXp never grants xp. */
    if (synDepth === 0) { synDepth++; try { const sx = onSkillXp(sk, res.gain, opts); if (sx?.lumber) res.lumber = sx.lumber; if (sx?.wellFed) res.wellFed = true; } catch (e) { console.warn('synergy', e); } finally { synDepth--; } }
    if (syn > 1) res.synergy = Math.round((syn - 1) * 100);
    emit('xp', res); if (after > before) emit('level', res); emit('change', res); return res;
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
  const api = {
    level, xp, total, totalXp, owned, perk, boost, speed, speedFor, luck, benefits, gateOpen, gateLevel, grant, grantActivity, grantCatch, reset, set, setXp, save,
    get acts() { return S.acts; }, get maxTotal() { return SKILL_IDS.length * MAX_LEVEL; },
    progress(sk) { const L = level(sk), x = xp(sk); if (L >= MAX_LEVEL) return { L, x, cur: XP_TABLE[L], next: null, frac: 1, toNext: 0 }; const a = XP_TABLE[L], b = XP_TABLE[L + 1]; return { L, x, cur: a, next: b, frac: (x - a) / (b - a), toNext: b - x }; },
    on(t, f) { ls[t]?.push(f); return () => { ls[t] = ls[t].filter((q) => q !== f); }; },
  };
  bindSynergySkills(api);
  return api;
}

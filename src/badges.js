// 🏆 Badges: milestones across the whole island (first Yogo sapphire, beating Spring Runoff, 100 fish, first snowman, a week of daily quests…).
// A trophy panel lives in ⋯ → 🏆 badges; unlocking one shows a toast and prints an "extra edition" headline in the Bitterroot Kiwi Gazette (client-side,
// from the browser save, so no worker deploy is needed). Skill level milestones (10/25/50/75/99) get a headline too.
import { meta, saveMeta, onAct, toast, makePanel, menuButton, count, addExtra, esc, dayKey, nowDate } from './meta.js';
import { SKILLS, SKILL_IDS } from './skills.js';

const sum = (prefix) => Object.keys(meta.counters).filter((k) => k.startsWith(prefix)).reduce((a, k) => a + (meta.counters[k] | 0), 0);
export const BADGES = [
  { id: 'firstfish', icon: '🎣', name: 'First catch', desc: 'catch a fish in the fishing game', test: () => count('act.fish') >= 1, brag: ['Kiwi Lands First Fish Of Career', 'Local bird reels in a river fish and describes it as "the best day ever".'] },
  { id: 'fish25', icon: '🐟', name: 'Regular', desc: 'catch 25 fish', test: () => count('act.fish') >= 25, prog: () => [count('act.fish'), 25], brag: ['Fish Beware: Kiwi Hits 25 Catches', 'Witnesses say the river has started whispering his name.'] },
  { id: 'fish100', icon: '🐠', name: 'Century of fish', desc: 'catch 100 fish', test: () => count('act.fish') >= 100, prog: () => [count('act.fish'), 100], brag: ['One Hundred Fish! Kiwi Declared River Menace', 'The Bitterroot Anglers Club has asked him to please slow down.'] },
  { id: 'icefish', icon: '🧊', name: 'Hard water', desc: 'catch a fish through the ice', test: () => count('fish.ice') >= 1, brag: ['Kiwi Pulls Fish Through A Hole In The River', 'Experts agree: the hole was on purpose.'] },
  { id: 'runfirst', icon: '🚣', name: 'Down the river', desc: 'finish a River Run', test: () => count('act.run') >= 1 && sum('run.') >= 1, brag: ['Rowboat Returns With Kiwi Still In It', 'The Bitterroot current was no match for one very determined little bird.'] },
  { id: 'runoff', icon: '🌧️', name: 'Spring Runoff', desc: 'beat the Spring Runoff River Run', test: () => count('run.runoff') >= 1, brag: ['KIWI BEATS SPRING RUNOFF', 'Snowmelt flood, logs and whirlpools all lose to a very small oar.'] },
  { id: 'firstore', icon: '🪨', name: 'Rock on', desc: 'mine your first ore', test: () => sum('ore.') >= 1, brag: ['Kiwi Discovers Rocks Are Good', 'Local outcrop reports a polite amount of damage.'] },
  { id: 'sapphire', icon: '💎', name: 'First Yogo sapphire', desc: 'mine a Yogo sapphire', test: () => count('ore.sapphire') >= 1, brag: ['Kiwi Strikes Blue: First Yogo Sapphire Pulled From Hill', "Montana's own gem sparkles in a very small beak-sized pile."] },
  { id: 'mine50', icon: '⛏️', name: 'Prospector', desc: 'mine 50 ore in total', test: () => sum('ore.') >= 50, prog: () => [sum('ore.'), 50], brag: ['Prospector Kiwi Hauls 50 Ore', 'The rock shelf is reportedly "getting crowded".'] },
  { id: 'forage25', icon: '🫐', name: 'Berry good', desc: 'pick 25 wild plants', test: () => sum('forage.') >= 25, prog: () => [sum('forage.'), 25], brag: ['Wild Pantry Overflows After Foraging Spree', 'The squirrel has demanded a recount.'] },
  { id: 'chop20', icon: '🪓', name: 'Timber!', desc: 'chop 20 logs in the chop game', test: () => sum('chop.') >= 20, prog: () => [sum('chop.'), 20], brag: ['Woodyard Hums As Kiwi Fells 20 Logs', 'Generator "has never been happier".'] },
  { id: 'cook10', icon: '🔥', name: 'Campfire chef', desc: 'cook 10 skewers', test: () => count('act.cook') >= 10, prog: () => [count('act.cook'), 10], brag: ['Campfire Cook Serves 10 Skewers, Some On Fire', 'Critics call it "crispy but sincere".'] },
  { id: 'firstbar', icon: '🔥', name: 'Smelter', desc: 'smelt a bar at the forge', test: () => count('act.smith') >= 1, brag: ['Forge Fires Up Beside The Outcrop', 'First metal bar of the season is "warm and shiny".'] },
  { id: 'pickupgrade', icon: '⚒️', name: 'Better tools', desc: 'forge a pickaxe upgrade', test: () => count('act.smithpick') >= 1, brag: ['New Pickaxe Forged At Mochi Smithy', 'It makes a very satisfying clink.'] },
  { id: 'ring', icon: '💍', name: 'Ring bearer', desc: 'craft the Yogo sapphire ring', test: () => count('trinket.sapphirering') >= 1, brag: ['Yogo Sapphire Ring Unveiled On Rock Shelf', 'Jewelers praise the "unreasonably blue" stone.'] },
  { id: 'snowman', icon: '☃️', name: 'Do you wanna build', desc: 'build your first snowman', test: () => count('act.snowman') >= 1, brag: ['Snowman Appears Overnight, Refuses Questions', 'Carrot nose reportedly "extremely local".'] },
  { id: 'snowman5', icon: '⛄', name: 'Snow crew', desc: 'build 5 snowmen', test: () => count('act.snowman') >= 5, prog: () => [count('act.snowman'), 5], brag: ['Snowmen Population Hits Five', 'City council "will monitor the situation".'] },
  { id: 'quest1', icon: '📜', name: 'Odd jobs', desc: 'finish a daily quest', test: () => count('act.quest') >= 1, brag: ['Quest Board Pays Out For The First Time', 'Kiwi accepts payment in experience and berries.'] },
  { id: 'questweek', icon: '🌟', name: 'Reliable bird', desc: 'finish all 3 daily quests on 7 different days', test: () => meta.questDays.length >= 7, prog: () => [Math.min(7, meta.questDays.length), 7], brag: ['Seven Days, Twenty-One Quests: Kiwi Is Unstoppable', 'The quest board has run out of thumbtacks.'] },
  { id: 'harvest', icon: '🌾', name: 'Green thumb', desc: 'harvest from the farm', test: () => count('act.harvest') >= 1, brag: ['Farm Delivers First Harvest', 'Potatoes "pleasantly lumpy", reports the market.'] },
  { id: 'harvest50', icon: '🥔', name: 'Bumper crop', desc: 'harvest 50 crops', test: () => sum('harvest.') >= 50, prog: () => [sum('harvest.'), 50], brag: ['Bumper Crop! Farm Hauls In 50 Veggies', 'Cook game pantry "bursting at the seams".'] },
  { id: 'ghwinter', icon: '🏡', name: 'Winter greenhouse', desc: 'harvest from the greenhouse in winter', test: () => count('gh.winter') >= 1, brag: ['Greenhouse Defies Winter, Grows Salad', 'Snow outside, lettuce-adjacent vibes inside.'] },
  { id: 'biscuit', icon: '🐱', name: "Biscuit's finds", desc: 'let Biscuit find 5 bonus items', test: () => count('act.biscuit') >= 5, prog: () => [count('act.biscuit'), 5], brag: ['Tabby Digs Up Treasure, Takes Full Credit', 'Biscuit declined to comment, then napped.'] },
  { id: 'lvl10', icon: '⭐', name: 'Level 10', desc: 'reach level 10 in any skill', test: (c) => c.maxLv >= 10, brag: null },
  { id: 'lvl25', icon: '🌟', name: 'Level 25', desc: 'reach level 25 in any skill', test: (c) => c.maxLv >= 25, brag: null },
  { id: 'lvl50', icon: '🏅', name: 'Half-century', desc: 'reach level 50 in any skill', test: (c) => c.maxLv >= 50, brag: null },
  { id: 'lvl99', icon: '👑', name: 'Legend', desc: 'reach level 99 in any skill', test: (c) => c.maxLv >= 99, brag: null },
  { id: 'jack', icon: '🧰', name: 'Jack of all trades', desc: 'get 6 different skills to level 10', test: (c) => c.n10 >= 6, prog: (c) => [Math.min(6, c.n10), 6], brag: ['Kiwi Good At Everything, Say Locals', 'Six different hobbies, one extremely busy bird.'] },
];
const MILES = [10, 25, 50, 75, 99]; const PUNS = { fishing: ['Reel Deal', 'Hooked on Success'], mining: ['Rock Solid', 'Striking Gold'], woodcutting: ['Timber!', 'Wood You Believe It'], cooking: ['Sizzling Success', 'Well Done'], farming: ['Growing Strong', 'Harvest Hero'], foraging: ['Berry Impressive', 'Wild About Foraging'], sailing: ['Smooth Sailing', 'Making Waves'], smithing: ['Forged In Fire', 'Hammering It Home'], construction: ['Nailed It', 'Home Improvement'] };

export function createBadges({ skills, say = () => {}, sfx = () => {}, open: openFlag = false }) {
  const ctx = () => { const ls = SKILL_IDS.map((k) => skills?.level?.(k) ?? 1); return { maxLv: Math.max(1, ...ls), n10: ls.filter((l) => l >= 10).length, ls }; };
  function check(quiet) { const c = ctx(); let n = 0; for (const b of BADGES) { if (meta.badges[b.id]) continue; let ok = false; try { ok = !!b.test(c); } catch { ok = false; } if (!ok) continue; meta.badges[b.id] = Date.now(); n++; saveMeta();
      if (!quiet) { toast('🏆 Badge unlocked: ' + esc(b.name) + '<small>' + esc(b.desc) + '</small>', { cls: 'gold', ms: 4200 }); sfx('ping'); if (b.brag) { addExtra(b.brag[0], b.brag[1]); setTimeout(() => toast('📰 The Gazette runs an extra edition!<small>' + esc(b.brag[0]) + '</small>', { cls: 'news', ms: 3600 }), 1500); } } } if (n && P.isOpen) render(); return n; }
  const P = makePanel('badgePanel', '🏆 Badges');
  function render() { const got = BADGES.filter((b) => meta.badges[b.id]).length; const c = ctx();
    P.setTitle('🏆 Badges <small style="font-weight:700;opacity:.7">' + got + '/' + BADGES.length + '</small>');
    P.body.innerHTML = '<div class="grid">' + BADGES.map((b) => { const t = meta.badges[b.id]; const pr = b.prog && !t ? b.prog(c) : null; return '<div class="tile ' + (t ? '' : 'lock') + '"><div class="ic">' + (t ? b.icon : '🔒') + '</div><b>' + esc(b.name) + '</b><small>' + (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : esc(b.desc)) + (pr ? ' (' + pr[0] + '/' + pr[1] + ')' : '') + '</small></div>'; }).join('') + '</div>'
      + (meta.extras.length ? '<div style="margin-top:10px;opacity:.8;font-size:12px">📰 latest Gazette brag: <b>' + esc(meta.extras[meta.extras.length - 1].headline) + '</b></div>' : ''); }
  const open = () => { render(); P.open(); }; menuButton('badgeBtn', '🏆 badges', 'trophies and milestones', open);
  onAct(() => { setTimeout(() => check(false), 60); });
  skills?.on?.('level', (res) => { const L = res.after; for (const m of MILES) if (res.before < m && L >= m) { const key = 'lvl.' + res.skill + '.' + m; if (count(key)) continue; meta.counters[key] = 1; saveMeta(); const S = SKILLS[res.skill]; const pun = (PUNS[res.skill] || ['Level Up'])[m % 2]; if (m >= 25 || res.skill) { addExtra(pun + ': Kiwi Hits ' + S.name + ' ' + m, 'The island celebrates ' + S.icon + ' ' + S.name.toLowerCase() + ' level ' + m + '.'); setTimeout(() => toast('📰 Gazette extra: ' + esc(pun) + '!<small>' + esc(S.name) + ' level ' + m + '</small>', { cls: 'news', ms: 3600 }), 2200); } } setTimeout(() => check(false), 80); });
  let t0 = 0; const update = (dt) => { t0 -= dt; if (t0 < 0) { t0 = 3; check(false); } };
  check(true); /* first load: grant what you already earned quietly */
  if (openFlag) setTimeout(open, 700);
  return { update, open, close: P.close, check, BADGES, get isOpen() { return P.isOpen; }, count: () => BADGES.filter((b) => meta.badges[b.id]).length };
}

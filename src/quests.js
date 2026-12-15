// 📜 Daily quests: a notice board by the cottage with 3 quests a day drawn from what Mochi's island already does (fish, River Run, chop, mine, forage,
// cook, smith, farm, winter fun). They reset by the visitor's local date, pay bonus skill XP + a few wild picks for the cooking pantry, and show progress on the board
// and in the quests panel (⋯ → 📜 quests). Saved in the browser (mochi.meta.v1).
import * as THREE from 'three';
import { meta, saveMeta, onAct, act, toast, makePanel, menuButton, walkupButton, dayKey, nowDate, rng, hashStr, esc, count } from './meta.js';
import { SPECIES as WILD, inSeason, loadPantry, savePantry } from './forage.js';

const TROUT = ['rainbow', 'brown', 'cutthroat', 'brook', 'bull'];
const ORE_LV = { stone: 1, copper: 8, iron: 18, silver: 30 };
const CROP_NAMES = { potato: 'potatoes', carrot: 'carrots', peas: 'peas', corn: 'sweet corn', pumpkin: 'pumpkins', strawberry: 'strawberries', cherry: 'cherries', garlic: 'garlic' };
const pickOf = (r, a) => a[Math.floor(r() * a.length)];
function pool(ctx, r) {
  const T = [];
  const lvl = (s) => ctx.skills?.level?.(s) ?? 1;
  T.push({ kind: 'fish', w: 3, skill: 'fishing', icon: '🎣', build: () => { const n = 2 + Math.floor(r() * 3); return { text: 'catch ' + n + ' trout', goal: n, m: { type: 'fish', f: 'species', in: TROUT } }; } });
  T.push({ kind: 'fish', w: 2, skill: 'fishing', icon: '🐟', build: () => { const n = 3 + Math.floor(r() * 3); return { text: 'catch ' + n + ' fish', goal: n, m: { type: 'fish' } }; } });
  T.push({ kind: 'fish', w: 1, skill: 'fishing', icon: '🐟', build: () => ({ text: 'catch a mountain whitefish', goal: 1, m: { type: 'fish', f: 'species', in: ['whitefish'] } }) });
  T.push({ kind: 'run', w: 2, skill: 'sailing', icon: '🚣', build: () => ({ text: 'finish a River Run', goal: 1, m: { type: 'run', ok: 1 } }) });
  T.push({ kind: 'chop', w: 2, skill: 'woodcutting', icon: '🪓', build: () => { const n = 4 + Math.floor(r() * 5); return { text: 'chop ' + n + ' logs', goal: n, m: { type: 'chop', per: 'logs' } }; } });
  const ores = Object.keys(ORE_LV).filter((o) => lvl('mining') >= ORE_LV[o]);
  T.push({ kind: 'mine', w: 2, skill: 'mining', icon: '⛏️', build: () => { const o = pickOf(r, ores); const n = 2 + Math.floor(r() * 4); return { text: 'mine ' + n + ' ' + o + ' ore', goal: n, m: { type: 'mine', f: 'ore', in: [o], per: 'got' } }; } });
  const wild = inSeason(ctx.season).filter((k) => WILD[k].lv <= lvl('foraging'));
  if (wild.length) T.push({ kind: 'forage', w: 2, skill: 'foraging', icon: '🧺', build: () => { const k = pickOf(r, wild); const n = 3 + Math.floor(r() * 4); return { text: 'pick ' + n + ' ' + WILD[k].name, goal: n, m: { type: 'forage', f: 'sp', in: [k], per: 'n' } }; } });
  T.push({ kind: 'cook', w: 1.5, skill: 'cooking', icon: '🔥', build: () => { const n = 1 + Math.floor(r() * 2); return { text: 'cook ' + (n === 1 ? 'a skewer' : n + ' skewers'), goal: n, m: { type: 'cook' } }; } });
  T.push({ kind: 'smith', w: 1, skill: 'smithing', icon: '🔨', build: () => { const n = 1 + Math.floor(r() * 2); return { text: 'smelt ' + n + ' bar' + (n > 1 ? 's' : ''), goal: n, m: { type: 'smith', f: 'kind', in: ['smelt'] } }; } });
  T.push({ kind: 'farm', w: 1.5, skill: 'farming', icon: '🌾', build: () => { const n = 2 + Math.floor(r() * 3); return { text: 'harvest ' + n + ' farm crops', goal: n, m: { type: 'harvest', per: 'n' } }; } });
  T.push({ kind: 'farm', w: 1, skill: 'farming', icon: '🌱', build: () => { const n = 3 + Math.floor(r() * 3); return { text: 'plant ' + n + ' seeds on the farm', goal: n, m: { type: 'plant', per: 'n' } }; } });
  if (ctx.season === 'winter') { T.push({ kind: 'snow', w: 3, skill: 'agility', icon: '☃️', build: () => ({ text: 'build a snowman', goal: 1, m: { type: 'snowman' } }) }); T.push({ kind: 'fish', w: 2.5, skill: 'fishing', icon: '🧊', build: () => ({ text: 'catch a fish through the ice', goal: 1, m: { type: 'fish', f: 'ice', in: [true] } }) }); }
  return T;
}
function generate(day, ctx) {
  const r = rng(hashStr('quests:' + day)); const T = pool(ctx, r); const out = []; const kinds = new Set();
  for (let guard = 0; out.length < 3 && guard < 60; guard++) { const tot = T.reduce((a, t) => a + (kinds.has(t.kind) ? 0 : t.w), 0); if (tot <= 0) break; let x = r() * tot, pick = null; for (const t of T) { if (kinds.has(t.kind)) continue; x -= t.w; if (x <= 0) { pick = t; break; } } if (!pick) continue;
    kinds.add(pick.kind); const q = pick.build(); const xp = Math.round((90 + q.goal * 28 + r() * 40) / 5) * 5; const rewSp = (() => { const w = inSeason(ctx.season); return w.length ? pickOf(r, w) : null; })();
    out.push({ id: 'q' + out.length, kind: pick.kind, icon: pick.icon, skill: pick.skill, text: q.text, goal: q.goal, p: 0, done: false, m: q.m, xp, rew: rewSp ? { sp: rewSp, n: 2 } : null }); }
  return out;
}
const matches = (m, type, d) => { if (m.type !== type) return 0; if (m.ok && !d.ok) return 0; if (m.f) { const v = d[m.f]; if (!m.in.includes(v)) return 0; } return m.per ? Math.max(0, +d[m.per] || 0) : 1; };

export function createQuests({ scene, camera, dom, walk, skills, groundY, at, season, isBusy = () => false, say = () => {}, sfx = () => {}, coarse = false, open: openFlag = false }) {
  const ctx = { season, skills }; const day0 = () => dayKey(nowDate());
  function ensure() { const d = day0(); if (!meta.quests || meta.quests.day !== d) { meta.quests = { day: d, list: generate(d, ctx), bonus: false }; saveMeta(); return true; } return false; }
  ensure();
  const Q = () => meta.quests; const doneN = () => Q().list.filter((q) => q.done).length;

  /* ── the board: two posts, a roofed wooden board and a face that is redrawn from the quest list ── */
  const [bx, bz, yaw] = at; const g = new THREE.Group(); g.name = 'questBoard'; g.position.set(bx, groundY(bx, bz), bz); g.rotation.y = yaw; scene.add(g);
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.9 });
  const bx3 = (w, h, d, x, y, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
  bx3(0.12, 1.9, 0.12, -0.8, 0.95, 0, dark); bx3(0.12, 1.9, 0.12, 0.8, 0.95, 0, dark); bx3(1.9, 1.2, 0.08, 0, 1.25, 0, wood);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.7), dark); roof.position.set(0, 1.98, 0.14); roof.rotation.x = -0.28; roof.castShadow = true; g.add(roof);
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 1.08), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })); face.position.set(0, 1.25, 0.05); g.add(face);
  function draw() { const x = cv.getContext('2d'); x.fillStyle = '#c9a26a'; x.fillRect(0, 0, 512, 320); x.fillStyle = '#e9d6a8'; x.fillRect(10, 10, 492, 300); x.fillStyle = '#3a2412'; x.font = '900 34px Georgia, serif'; x.textAlign = 'center'; x.fillText('📜 Daily Quests', 256, 52);
    x.textAlign = 'left'; Q().list.forEach((q, i) => { const y = 100 + i * 70; x.fillStyle = q.done ? '#e2f1d2' : '#fffaf0'; x.fillRect(24, y - 30, 464, 58); x.strokeStyle = q.done ? '#5aa04a' : '#b79b6a'; x.lineWidth = 3; x.strokeRect(24, y - 30, 464, 58); x.fillStyle = '#3a2412'; x.font = '800 24px system-ui, sans-serif'; x.fillText((q.done ? '✅ ' : q.icon + ' ') + q.text, 36, y - 4); x.fillStyle = '#d8c9a4'; x.fillRect(36, y + 8, 300, 9); x.fillStyle = q.done ? '#5aa04a' : '#d98b2b'; x.fillRect(36, y + 8, 300 * Math.min(1, q.p / q.goal), 9); x.fillStyle = '#6a4a2a'; x.font = '700 18px system-ui, sans-serif'; x.fillText(Math.min(q.p, q.goal) + '/' + q.goal, 350, y + 18); });
    x.fillStyle = '#6a4a2a'; x.font = '700 18px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(doneN() === 3 ? '🌟 all done today — nice work!' : doneN() + '/3 done · resets at midnight', 256, 304); tex.needsUpdate = true; }
  draw();

  /* ── panel ── */
  const P = makePanel('questPanel', '📜 Daily quests');
  const rewTxt = (q) => '+' + q.xp + ' ' + (q.skill) + ' xp' + (q.rew ? ' · +' + q.rew.n + ' ' + (WILD[q.rew.sp]?.emoji || '🧺') + ' for the pantry' : '');
  function render() { ensure(); const l = Q().list; const week = meta.questDays.filter((d) => (new Date(day0()) - new Date(d)) / 864e5 < 7).length;
    P.body.innerHTML = l.map((q) => '<div class="row ' + (q.done ? 'done' : '') + '"><div class="ic">' + (q.done ? '✅' : q.icon) + '</div><div class="tx"><b>' + esc(q.text) + '</b><small>' + esc(rewTxt(q)) + '</small><div class="bar"><i style="width:' + Math.round(100 * Math.min(1, q.p / q.goal)) + '%"></i></div></div><div style="font-weight:900">' + Math.min(q.p, q.goal) + '/' + q.goal + '</div></div>').join('')
      + '<div style="margin-top:8px;opacity:.85">' + (doneN() === 3 ? '🌟 all three done! bonus paid.' : 'finish all 3 for a bonus.') + ' · all-done days this week: <b>' + week + '/7</b></div><div style="opacity:.65;font-size:12px;margin-top:4px">new quests every day (your local date). ' + esc(Q().day) + '</div>'; }
  const open = () => { render(); P.open(); };
  const mb = menuButton('questBtn', '📜 quests', 'daily quests', open); const label = () => { if (mb) mb.innerHTML = '📜 quests (' + doneN() + '/3)'; }; label();

  function pay(q) { q.done = true; const r = skills?.grant?.(q.skill, q.xp, { src: 'quest', roll: false }); if (q.rew) { const pan = loadPantry(); pan[q.rew.sp] = (pan[q.rew.sp] || 0) + q.rew.n; savePantry(pan); }
    toast('✅ quest done: ' + esc(q.text) + '<small>' + esc(rewTxt(q)) + '</small>', { cls: 'gold', ms: 3800 }); sfx('ping'); act('quest', { n: 1, kind: q.kind });
    if (Q().list.every((z) => z.done) && !Q().bonus) { Q().bonus = true; for (const z of Q().list) skills?.grant?.(z.skill, 60, { src: 'quest', roll: false }); if (!meta.questDays.includes(Q().day)) meta.questDays.push(Q().day); act('questsall', { n: 1 }); setTimeout(() => toast('🌟 all 3 daily quests done!<small>+60 bonus xp in each skill</small>', { cls: 'gold', ms: 4200 }), 900); } }
  onAct((type, d) => { ensure(); let ch = false; for (const q of Q().list) { if (q.done) continue; const a = matches(q.m, type, d); if (a > 0) { q.p += a; ch = true; if (q.p >= q.goal) { q.p = q.goal; pay(q); } else toast('📜 ' + esc(q.text) + ' — ' + q.p + '/' + q.goal, { ms: 2200 }); } } if (ch) { saveMeta(); draw(); label(); if (P.isOpen) render(); } });

  /* walk-up + tap */
  const btn = walkupButton('questWalkup', '#c9923e,#8a5a1c'); btn.innerHTML = '<span class="wt">📜 quest board</span><small>' + (coarse ? 'tap to read' : 'click or press Q') + '</small>';
  let near = false; btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); btn.blur(); open(); });
  addEventListener('keydown', (e) => { if (near && !P.isOpen && (e.key === 'q' || e.key === 'Q') && !/INPUT|TEXTAREA/.test(e.target.tagName)) open(); });
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2();
  dom.addEventListener('click', (e) => { if (isBusy() || P.isOpen) return; const r = dom.getBoundingClientRect(); nd.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(nd, camera); if (!ray.intersectObject(g, true)[0]) return; const p = walk?.on ? walk.pos : null; if (p && Math.hypot(p.x - bx, p.z - bz) > 5) { say('walk closer to the quest board', 2); return; } open(); });
  let chk = 0;
  function update(dt) { chk -= dt; if (chk < 0) { chk = 15; if (ensure()) { draw(); label(); if (P.isOpen) render(); toast('📜 new daily quests are up!', { ms: 2600 }); } }
    const p = walk?.on ? walk.pos : null; near = !!p && !isBusy() && Math.hypot(p.x - bx, p.z - bz) < 3.2 && !P.isOpen; btn.hidden = !near; }
  if (openFlag) setTimeout(open, 700);
  return { update, open, close: P.close, group: g, get walkupOn() { return !btn.hidden; }, get isOpen() { return P.isOpen; }, get list() { return Q().list; }, pos: { x: bx, z: bz }, draw, regen() { meta.quests = null; ensure(); draw(); label(); } };
}

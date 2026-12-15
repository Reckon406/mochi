// 🪓 Chop mini-game for Woodcutting (cute + PG). Walk up to a tree in the wood yard across the river (or tap 🪓 chop), then time each swing:
// a marker slides along a meter, tap / click / Space when it is over the green sweet spot. Perfect = 2 hits of damage + a combo (every 3rd perfect pays a bonus log),
// good = 1 hit, miss = a thunk and the combo resets (no penalty beyond that). When the tree's HP runs out it tips over (timber! + thud) and regrows later.
// The logs go straight into what Mochi/you carry (nightgen.js S.carried) so they feed the wood generator like any other chopped log; Woodcutting XP goes through skills.grant.
// Woodcutting perks (skills.js): sweet + chop (wider sweet spot) · chop (quicker swings) · cutyield (extra-log chance). Nothing here touches the brain.
import * as THREE from 'three';
import { act } from './meta.js';

/* ── tuning (also used by the test harness) ── */
export const TREE_XP = { pine: 70, birch: 90, oak: 120, cedar: 160, yew: 215 };   /* base xp for a clean tree (x ~0.4-1.6 by how well you chop) */
export const TREE_HP = { pine: 6, birch: 7, oak: 8, cedar: 9, yew: 10 };
export const TREE_LOGS = { pine: 1, birch: 1, oak: 2, cedar: 2, yew: 3 };            /* base logs when it falls (+ combo bonus + extra-log perk) */
export const AXES = [[0, 'stone axe', 0x9a9288], [12, 'bronze axe', 0xb9722e], [30, 'iron axe', 0x8a9199], [50, 'steel axe', 0xd3dce4], [75, 'mithril axe', 0x6aa8ff]];
export const CARRY_CAP = 12; /* logs you can stack up while chopping (the wood run / generator takes however many there are) */
export const axeFor = (lv) => [...AXES].reverse().find((a) => lv >= a[0]);
export function tuneFor(def, { chop = 0, sweet = 0, speed = 0 } = {}) {
  const t = def?.t ?? 1; const wide = 1 + Math.min(0.7, sweet + chop * 0.8);
  const sweetW = Math.max(0.12, Math.min(0.4, (0.22 - 0.045 * (t - 1)) * wide)); /* pine 0.22 of the meter, yew 0.16 (before perks) */
  return { sweetW, goodW: Math.min(0.92, sweetW * 2.3), mSpeed: 0.7 + 0.2 * (t - 1), swingK: 1 + Math.min(0.6, chop * 0.6 + speed), hp: TREE_HP[def?.id] || 6,
    dmgGood: 1, dmgPerfect: 2 }; /* damage stays 1 / 2 at every level: better axes make swings quicker and the sweet spot wider, not the tree weaker (so combos still matter at level 75) */
}
export const qualityOf = (m, c, sweetW, goodW) => { const d = Math.abs(m - c); return d <= sweetW / 2 ? 'perfect' : d <= goodW / 2 ? 'good' : 'miss'; };
export function xpForTree({ id = 'pine', swings = 1, perfects = 0, hits = 0, misses = 0, bonus = 0 } = {}) {
  const acc = hits / Math.max(1, swings), ps = perfects / Math.max(1, swings); const f = Math.min(1.6, Math.max(0.4, 0.45 + 0.5 * acc + 0.4 * ps + (misses === 0 ? 0.15 : 0)));
  return Math.max(1, Math.round((TREE_XP[id] || 70) * f + 10 * bonus));
}
export const scoreOf = ({ perfects = 0, goods = 0, best = 0, logs = 0, misses = 0 } = {}) => perfects * 30 + goods * 15 + best * 20 + logs * 25 + (misses === 0 ? 100 : 0);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick1 = (a) => a[Math.floor(Math.random() * a.length)];
const ease = (u) => u * u * (3 - 2 * u); const lerp = (a, b, u) => a + (b - a) * u;
function softTex(inner, outer) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createChopGame({ camera, controls, dom, mochi, life = null, scene, music, walk = null, skills = null, gen, say: _say = () => {}, onEnter = () => {}, onExit = () => {}, coarse = false }) {
  const say = () => {}; /* speech bubbles are hidden during the game (they'd cover the meter); the callouts do the talking */
  const sfx = (k) => { try { music?.sfx?.(k); } catch { /* audio is optional */ } };
  const perk = (k) => skills?.perk?.(k) || 0;
  const lv = () => skills?.level?.('woodcutting') ?? 1;
  const tuneNow = (T) => tuneFor(T.def, { chop: perk('chop'), sweet: perk('sweet'), speed: skills?.speed?.('woodcutting') || 0 });
  const G = { on: false, phase: 'off', t: 0, T: null, tu: null, hp: 0, hpMax: 1, m: 0, dir: 1, c: 0.5, gw: 0.5, cool: 0, intro: 0, swings: 0, hits: 0, perfects: 0, goods: 0, misses: 0, run: 0, combo: 0, best: 0, bonus: 0, got: 0, dropped: 0, pending: [], swingT: -1, hitAng: 1.3, swingK: 1, shake: 0, call: null, result: null, frozen: false, face: 0, landed: false, landT: 0, fallT: 0, tagT: 0, fromWalk: false, hintT: 0, mp: new THREE.Vector3(), side: 1 };
  const LAND = gen.G;

  /* ── fx: chips, dust, sparkles ── */
  const fx = new THREE.Group(); fx.name = 'chopfx'; scene.add(fx);
  const TEX = { dust: softTex('rgba(214,196,160,0.9)', 'rgba(200,180,140,0)'), star: softTex('rgba(255,240,150,1)', 'rgba(255,205,60,0)') };
  const chips = []; { const g = new THREE.BoxGeometry(0.1, 0.035, 0.06); const ms = [0xd9b57a, 0xc99a5c, 0x7b5636].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 })); for (let i = 0; i < 36; i++) { const m = new THREE.Mesh(g, ms[i % 3]); m.visible = false; m.castShadow = true; fx.add(m); chips.push({ m, v: new THREE.Vector3(), life: 0, spin: new THREE.Vector3() }); } }
  const sprites = []; for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.dust, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; sp.renderOrder = 6; fx.add(sp); sprites.push({ sp, life: 0, max: 1, v: new THREE.Vector3(), kind: 'dust' }); }
  function chipBurst(p, n, power = 1, dirv = null) { let k = 0; for (const c of chips) { if (k >= n) break; if (c.life > 0) continue; k++; c.m.position.copy(p); c.v.set((Math.random() - 0.5) * 3 * power, (1.6 + Math.random() * 2.4) * power, (Math.random() - 0.5) * 3 * power); if (dirv) c.v.addScaledVector(dirv, 1.6 * power); c.life = 0.9 + Math.random() * 0.5; c.spin.set(Math.random() * 14, Math.random() * 14, Math.random() * 14); c.m.visible = true; } }
  function puff(kind, p, n = 1, spread = 1) { for (let i = 0; i < n; i++) { const q = sprites.find((x) => x.life <= 0); if (!q) return; q.kind = kind; q.sp.material.map = TEX[kind]; q.sp.material.needsUpdate = true; q.life = q.max = kind === 'star' ? 0.9 : 1.1; q.v.set((Math.random() - 0.5) * 1.6 * spread, kind === 'star' ? 0.9 + Math.random() * 0.8 : 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6 * spread); q.sp.position.copy(p); q.sp.visible = true; } }
  function stepFx(dt) {
    for (const c of chips) { if (c.life <= 0) continue; c.life -= dt; if (c.life <= 0) { c.m.visible = false; continue; } c.v.y -= 9 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt; }
    for (const q of sprites) { if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) { q.sp.visible = false; continue; } const k = 1 - q.life / q.max; q.v.y -= (q.kind === 'star' ? 1.2 : -0.1) * dt; q.sp.position.addScaledVector(q.v, dt); q.sp.scale.setScalar((q.kind === 'star' ? 0.3 : 0.55) + k * (q.kind === 'star' ? 0.4 : 1.1)); q.sp.material.opacity = Math.sin(Math.min(1, k * 1.2) * Math.PI) * (q.kind === 'star' ? 0.95 : 0.6); }
  }

  /* ── Mochi's axe ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
     Held by the lower end of the handle in his wing/hand, in front of his belly. It is NOT parented to mochi.hold (the beak): the axe sits in the scene and the grip is
     placed every frame on a hand point of his body, so it can never hang off the beak. The handle runs along the axe's local +y from the grip (y = 0) to the head
     (y = AXE_L); the blade edge points along local +z = the way Mochi faces = toward the tree. ── */
  const AXE_L = 0.95; /* handle length, grip to the middle of the head */
  const axeMats = { wood: new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.9 }), head: new THREE.MeshStandardMaterial({ color: 0x8a9199, roughness: 0.45, metalness: 0.6 }), band: new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1 }) };
  const axe = new THREE.Group(); axe.visible = false; scene.add(axe); {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, AXE_L + 0.2, 8), axeMats.wood); h.position.y = AXE_L / 2 - 0.1; /* handle runs from a short butt (y = -0.2) past the grip up to the head */ h.castShadow = true; axe.add(h);
    const sh = new THREE.Shape(); sh.moveTo(-0.08, -0.13); sh.lineTo(0.0, -0.13); sh.quadraticCurveTo(0.22, -0.18, 0.28, -0.32); sh.quadraticCurveTo(0.35, 0, 0.28, 0.32); sh.quadraticCurveTo(0.22, 0.18, 0.0, 0.13); sh.lineTo(-0.08, 0.13); sh.closePath();
    const hg = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false }); hg.translate(0, 0, -0.035); hg.rotateY(-Math.PI / 2); /* blade edge points +z = the way Mochi faces = toward the tree (the old extra rotateY(PI) turned it backwards) */
    const head = new THREE.Mesh(hg, axeMats.head); head.position.y = AXE_L; head.castShadow = true; axe.add(head);
    for (const y of [0.05, 0.2]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.06, 8), axeMats.band); band.position.y = y; axe.add(band); } /* grip wraps where the wing holds it */ }
  const setAxeLook = () => { const a = axeFor(lv()); axeMats.head.color.setHex(a[2]); axeMats.head.emissive.setHex(a[0] >= 75 ? 0x2a5aa8 : 0x000000); axeMats.head.emissiveIntensity = a[0] >= 75 ? 0.8 : 0; return a; };
  /* swing progress s of the axe (0 = ready, 1 = blade edge on the bark, < 0 = wind-up further back).
     The handle direction is given in Mochi's own frame by two angles: theta = tilt from straight up (0 = up, 90deg = horizontal),
     psi = azimuth (0 = straight ahead toward the tree, +90deg = out to the camera-facing side, 180 = straight back).
     Ready: cocked back over the camera-side shoulder (up and back, out to the side, clear of the head/beak).
     Swing: the head arcs out around that side and forward, then in toward the trunk, edge first. */
  const READY = { th: 35 * Math.PI / 180, ps: 160 * Math.PI / 180 };
  const WIND = { th: 28 * Math.PI / 180, ps: 176 * Math.PI / 180 };
  const lerpA = (a, b, k) => ({ th: lerp(a.th, b.th, k), ps: lerp(a.ps, b.ps, k) });
  function axeSwing() {
    const H = G.hitPose || READY;
    if (G.swingT < 0) return { th: READY.th, ps: READY.ps + Math.sin(G.t * 2.6) * 0.03 };
    const t = G.swingT;
    if (t < 0.08) return lerpA(READY, WIND, ease(t / 0.08));                 /* wind up a touch further back */
    if (t < 0.17) { const u = (t - 0.08) / 0.09; return lerpA(WIND, H, u * u); } /* the chop: accelerates into the trunk */
    if (t < 0.30) { const k = Math.sin((t - 0.17) * 40) * 0.025 * (1 - (t - 0.17) / 0.13); return lerpA(H, WIND, -k); } /* bite + tiny recoil */
    if (t < 0.62) return lerpA(H, READY, ease((t - 0.30) / 0.32));      /* back to ready */
    G.swingT = -1; return READY;
  }
  /* ── DOM ── */
  const css = document.createElement('style'); css.textContent = `
  body.chopping #ui > :not(#chopHud):not(#bubble) { display: none !important; }
  body.chopping .tools, body.chopping #fishWalkup, body.chopping #cookWalkup, body.chopping #skateWalkup, body.chopping #boatWalkup, body.chopping #chopWalkup, body.chopping #eprompt, body.chopping #bubbles, body.chopping #genPrompt, body.chopping #genHud { display: none !important; }
  body.cooking #chopWalkup, body.fishing #chopWalkup, body.skating #chopWalkup, body.boating #chopWalkup { display: none !important; }
  #chopBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  @media (max-width: 640px) { #chopBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 292px); padding: 10px 14px; font-size: 15px; } }
  #chopWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; pointer-events: auto; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#7fb85a, #3f7d34); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(30,60,20,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; animation: chWalkPulse 1.6s ease-in-out infinite; }
  #chopWalkup .wt, #chopWalkup small { white-space: nowrap; } #chopWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; }
  #chopWalkup:active { transform: translateX(-50%) scale(.97); } #chopWalkup[hidden] { display: none !important; } @keyframes chWalkPulse { 50% { box-shadow: 0 8px 22px rgba(30,60,20,.4), 0 0 0 6px #ffffff55; } }
  @media (max-width: 640px) { #chopWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; } #chopWalkup small { font-size: 13px; } }
  body.touchwalk #chopWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; }
  #chopHud { position: fixed; inset: 0; pointer-events: none; z-index: 30; font: 700 13px var(--font, system-ui), system-ui, sans-serif; color: #2a1a10; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  #chopHud[hidden], #chopHud [hidden] { display: none !important; } #chopHud button { font: inherit; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; touch-action: none; }
  #chTop { position: absolute; left: 10px; right: 10px; top: calc(10px + env(safe-area-inset-top)); display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .chPill { background: #fff8ec; border: 2px solid #fff; border-radius: 16px; padding: 6px 12px; box-shadow: 0 4px 14px rgba(60,30,10,.25); display: flex; gap: 8px; align-items: center; white-space: nowrap; }
  .chPill b { font-size: 14px; } .chXp { width: 64px; height: 7px; border-radius: 5px; background: #e8d9c0; overflow: hidden; } .chXp i { display: block; height: 100%; background: #a0703a; }
  #chExit { width: 40px; height: 40px; border-radius: 50%; border: 2px solid #fff; background: #fff8ec; font-size: 18px; box-shadow: 0 4px 14px rgba(60,30,10,.25); flex: none; }
  #chTreeRow { position: absolute; left: 50%; transform: translateX(-50%); top: calc(62px + env(safe-area-inset-top)); }
  .chHp { width: 92px; height: 11px; border-radius: 7px; background: #e8d9c0; overflow: hidden; border: 1px solid #c9b48e; } .chHp i { display: block; height: 100%; background: linear-gradient(90deg, #6fcf5a, #3fa645); transition: width .18s; } #chCombo { font-weight: 900; color: #d4652a; min-width: 3.4em; }
  #chCall { position: absolute; left: 50%; top: calc(112px + env(safe-area-inset-top)); transform: translateX(-50%); text-align: center; white-space: nowrap; }
  #chCall .big { display: inline-block; padding: 6px 18px; border-radius: 18px; border: 3px solid #fff; color: #fff; font-size: 26px; font-weight: 900; letter-spacing: .5px; box-shadow: 0 8px 20px rgba(60,30,10,.35); }
  #chCall .sub { display: block; margin-top: 4px; font-size: 14px; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
  #chHint { position: absolute; left: 50%; transform: translateX(-50%); top: calc(108px + env(safe-area-inset-top)); background: #2a1a10cc; color: #fff8ec; border-radius: 14px; padding: 6px 14px; font-size: 13px; text-align: center; max-width: 92vw; }
  #chMeterWrap { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(108px + env(safe-area-inset-bottom)); width: min(92vw, 520px); }
  #chMeter { position: relative; height: 40px; border-radius: 22px; background: linear-gradient(#5a3c24, #3d2814); border: 3px solid #fff8ec; box-shadow: 0 8px 20px rgba(40,20,5,.4); overflow: hidden; }
  #chGood { position: absolute; top: 0; bottom: 0; background: #ffd66b88; } #chSweet { position: absolute; top: 3px; bottom: 3px; border-radius: 14px; background: linear-gradient(#7af08a, #2fbf4a); box-shadow: 0 0 12px #7af08a; border: 2px solid #eaffe9; }
  #chMark { position: absolute; top: -2px; bottom: -2px; width: 8px; margin-left: -4px; border-radius: 4px; background: #fff; box-shadow: 0 0 8px #fff, 0 0 2px #000; } #chMark.hit { background: #ffe37a; }
  #chTag { position: absolute; bottom: 52px; transform: translateX(-50%); font-size: 18px; font-weight: 900; color: #fff; text-shadow: 0 2px 6px rgba(0,0,0,.65); white-space: nowrap; opacity: 0; transition: opacity .3s; }
  #chSwing { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(92vw, 520px); min-height: 78px; border: 3px solid #fff8ec; border-radius: 24px; font-size: 30px; font-weight: 900; color: #fff; background: linear-gradient(#e0903a, #b3601f); box-shadow: 0 8px 20px rgba(60,30,10,.4); line-height: 1; }
  #chSwing small { display: block; font-size: 12px; font-weight: 700; opacity: .92; margin-top: 4px; } #chSwing.dn { transform: translateX(-50%) scale(.97); filter: brightness(1.15); }
  #chRes { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(94vw, 500px); background: #fff8ecf5; border: 3px solid #fff; border-radius: 22px; padding: 12px 14px 14px; box-shadow: 0 10px 30px rgba(60,30,10,.4); pointer-events: auto; }
  #chRes h3 { margin: 0 0 4px; font-size: 19px; } .chSub { font-size: 12.5px; opacity: .75; margin-bottom: 8px; line-height: 1.35; }
  .chRow { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid #e8d9c0; font-size: 14px; } .chRow .v { margin-left: auto; font-weight: 900; font-size: 15px; }
  .chXpLine { font-size: 17px; margin: 8px 0 2px; } .chXpLine b { color: #a0602a; }
  .chRes2 { display: flex; gap: 8px; margin-top: 10px; } .chGo { flex: 1; min-height: 52px; border: 3px solid #fff8ec; border-radius: 20px; background: linear-gradient(#7fb85a, #3f7d34); color: #fff; font-size: 17px; font-weight: 800; box-shadow: 0 6px 16px rgba(30,60,20,.35); } .chGo.alt { background: linear-gradient(#a08a72, #6e5a46); } .chGo[disabled] { filter: grayscale(.7); opacity: .7; }
  @media (max-width: 640px) { .chPill { gap: 6px; padding: 6px 10px; } .chXp { width: 40px; } .chT { display: none; } #chCall { top: calc(106px + env(safe-area-inset-top)); } #chCall .big { font-size: 22px; } #chHint { font-size: 12px; } #chRes .chRow { padding: 4px 0; font-size: 13px; } }
  `; document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'chopHud'; hud.hidden = true; (document.getElementById('ui') || document.body).appendChild(hud);
  hud.innerHTML = `<div id="chTop"><div class="chPill">🪓 <b class="chT">chopping</b> <span id="chLv"></span><span class="chXp"><i id="chXpBar" style="width:0"></i></span></div><span style="flex:1"></span><button id="chExit" aria-label="leave the chop game" title="leave (Esc)">✕</button></div>
  <div id="chTreeRow"><div class="chPill"><span id="chTree"></span><span class="chHp"><i id="chHpBar" style="width:100%"></i></span><span id="chCombo"></span></div></div>
  <div id="chCall" hidden></div><div id="chHint" hidden></div>
  <div id="chMeterWrap"><div id="chMeter"><i id="chGood"></i><i id="chSweet"></i><b id="chMark"></b></div><span id="chTag"></span></div>
  <button id="chSwing" aria-label="swing the axe">🪓 SWING<small>${coarse ? 'tap here or anywhere' : 'Space / click'}</small></button><div id="chRes" hidden></div>`;
  const $ = (id) => hud.querySelector('#' + id);
  const el = { lv: $('chLv'), xp: $('chXpBar'), tree: $('chTree'), hp: $('chHpBar'), combo: $('chCombo'), call: $('chCall'), hint: $('chHint'), meter: $('chMeterWrap'), good: $('chGood'), sweet: $('chSweet'), mark: $('chMark'), tag: $('chTag'), swing: $('chSwing'), res: $('chRes') };
  const hint = (t) => { el.hint.hidden = !t; if (t && el.hint.textContent !== t) el.hint.textContent = t; };
  const CALLC = { good: '#3fbf62', great: '#f0a030', bad: '#d4483c', info: '#8a5a2e' };
  function call(text, kind = 'info', sub = '', dur = 1.2) { G.call = { until: G.t + dur }; el.call.innerHTML = `<span class="big" style="background:${CALLC[kind] || CALLC.info}">${esc(text)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}`; el.call.hidden = false; }
  const best = () => { try { return +localStorage.getItem('mochi.chop.best') || 0; } catch { return 0; } };
  const setBest = (v) => { try { localStorage.setItem('mochi.chop.best', String(v)); } catch { /* private mode */ } };
  function xpBar() { if (!skills) return; const p = skills.progress('woodcutting'); el.lv.textContent = `Woodcutting Lv ${p.L}`; el.xp.style.width = Math.round(p.frac * 100) + '%'; }
  function hudStats() { const f = G.hpMax ? G.hp / G.hpMax : 0; el.hp.style.width = (f * 100).toFixed(0) + '%'; el.tree.textContent = G.T ? `🌲 ${G.T.def.name}` : ''; el.combo.textContent = G.combo >= 2 ? `🔥 x${G.combo}` : ''; }
  function placeZones() { const tu = G.tu; if (!tu) return; el.good.style.left = ((G.c - G.gw / 2) * 100).toFixed(1) + '%'; el.good.style.width = (G.gw * 100).toFixed(1) + '%'; el.sweet.style.left = ((G.c - tu.sweetW / 2) * 100).toFixed(1) + '%'; el.sweet.style.width = (tu.sweetW * 100).toFixed(1) + '%'; }
  function showTag(txt, color) { el.tag.textContent = txt; el.tag.style.color = color; el.tag.style.left = (G.m * 100).toFixed(1) + '%'; el.tag.style.opacity = 1; G.tagT = 0.55; }
  const swingBtnDown = (e) => { e.preventDefault(); e.stopPropagation(); el.swing.classList.add('dn'); swing(); }; el.swing.addEventListener('pointerdown', swingBtnDown); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.swing.addEventListener(ev, () => el.swing.classList.remove('dn'));
  $('chExit').addEventListener('click', () => stop());
  el.res.addEventListener('click', (e) => { if (e.target.closest('#chNext')) nextTree(); else if (e.target.closest('#chDone')) stop(); });
  dom.addEventListener('pointerdown', () => { if (G.on && G.phase === 'chop') swing(); }); /* tap anywhere on the scene also swings */

  /* ── input ── */
  const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!G.on) { if (walkTree && !e.repeat && (e.key === 'x' || e.key === 'X')) { e.preventDefault(); start(walkTree); } return; }
    const k = e.key.toLowerCase(); e.preventDefault();
    if (k === 'escape') { stop(); return; } if (e.repeat) return;
    if (G.phase === 'chop' && (k === ' ' || k === 'enter')) { swing(); return; }
    if (G.phase === 'result' && (k === ' ' || k === 'enter')) { nextTree(); }
  });
  addEventListener('keyup', (e) => { if (G.on && (e.key === ' ' || e.key === 'Enter')) el.swing.classList.remove('dn'); });

  /* ── the chop ── */
  function newSweet() {
    const gw = G.gw, lo = gw / 2 + 0.04, hi = 1 - gw / 2 - 0.04; let c = lo + Math.random() * (hi - lo); for (let i = 0; i < 6 && Math.abs(c - G.m) < 0.16; i++) c = lo + Math.random() * (hi - lo); G.c = c; placeZones();
  }
  function beginTree(T) {
    G.T = T; G.tu = tuneNow(T); G.hpMax = G.hp = G.tu.hp; G.swingK = G.tu.swingK; G.gw = G.tu.goodW; G.m = 0.04; G.dir = 1; G.cool = 0; G.intro = 1.0; G.swings = G.hits = G.perfects = G.goods = G.misses = G.run = G.combo = G.best = G.bonus = G.got = G.dropped = 0; G.pending.length = 0; G.swingT = -1; G.landed = false; G.result = null; G.phase = 'chop'; G.call = null; el.call.hidden = true; G.hintT = 0;
    setAxeLook(); layout(T); pose(); G.hitPose = solveHit(); newSweet(); el.res.hidden = true; el.meter.hidden = false; el.swing.hidden = false; el.tag.style.opacity = 0; hint(coarse ? 'tap SWING (or anywhere) when the marker is over the green' : 'press Space (or click) when the marker is over the green'); hudStats(); xpBar(); snapCam();
  }
  /* where Mochi stands (on the landing side of the trunk) and which way the tree will fall */
  function layout(T) {
    const a = Math.atan2(LAND.land.x - T.x, LAND.land.z - T.z); const dx = Math.sin(a), dz = Math.cos(a); const tr = 0.22 * T.sc * (T.def.kind === 'big' ? 1.35 : 1);
    const rs = mochi.root.scale.x || 1; const D = (mochi.hold.position.z + 0.78) * rs + tr * 0.8 + 0.12 - 0.85; /* stand close enough that the blade, swung around the grip at his wing, bites the bark so the axe, held in the wing in front of the belly, reaches the bark */
    G.mp.set(T.x + dx * D, 0, T.z + dz * D); G.mp.y = gen.stand(G.mp.x, G.mp.z); G.face = a + Math.PI; G.dir3 = { x: dx, z: dz };
    /* camera on whichever side of the trunk line has fewer other trees in the way */
    const px = dz, pz = -dx; let bestS = -1, bestN = 1e9; for (const s of [-1, 1]) { const cx = T.x + dx * D * 0.5 + px * s * 6, cz = T.z + dz * D * 0.5 + pz * s * 6; let n = 0; for (const k of [8, 12, 16]) if (gen.stand(T.x + dx * D * 0.5 + px * s * k, T.z + dz * D * 0.5 + pz * s * k) == null) n += 30; /* prefer the side that is not the river bank */ for (const O of gen.trees) { if (O === T) continue; const d = Math.hypot(O.x - cx, O.z - cz); if (d < 6) n += 6 - d; } if (n < bestN) { bestN = n; bestS = s; } } G.side = bestS;
  }
  function swing() {
    if (!G.on || G.phase !== 'chop' || G.cool > 0 || G.intro > 0) return;
    const q = qualityOf(G.m, G.c, G.tu.sweetW, G.gw); G.swings++; G.cool = 0.62 / G.swingK; G.swingT = 0; G.pending.push({ t: 0.17 / G.swingK, q, m: G.m }); sfx('click');
    showTag(q === 'perfect' ? 'PERFECT!' : q === 'good' ? 'good' : 'miss', q === 'perfect' ? '#8dff9a' : q === 'good' ? '#ffe37a' : '#ff8a7a'); el.mark.classList.toggle('hit', q !== 'miss');
    G.run = q === 'miss' ? G.run + 1 : 0; if (G.run >= 2) G.gw = Math.min(0.92, G.tu.goodW * 1.35); else G.gw = G.tu.goodW; hint('');
  }
  const _tp = new THREE.Vector3();
  function trunkPoint(out = _tp) { const T = G.T; out.set(T.x + G.dir3.x * 0.28, T.root.position.y + 0.8, T.z + G.dir3.z * 0.28); return out; }
  function impact(q) {
    const T = G.T, tu = G.tu; const p = trunkPoint(); const away = new THREE.Vector3(G.dir3.x, 0.3, G.dir3.z);
    if (q === 'miss') { G.misses++; G.combo = 0; sfx('thunk'); puff('dust', p, 2, 0.5); chipBurst(p, 2, 0.5, away); call('thunk…', 'bad', G.run >= 2 ? 'steady… the green is a bit wider now' : '', 0.7); T.shake = Math.max(T.shake, 0.2); }
    else if (q === 'good') { G.goods++; G.hits++; G.hp = Math.max(0, G.hp - tu.dmgGood); sfx('chop'); chipBurst(p, 7, 1, away); T.shake = Math.max(T.shake, 0.6); mochi.flap?.(0.4); }
    else { G.perfects++; G.hits++; G.combo++; G.best = Math.max(G.best, G.combo); G.hp = Math.max(0, G.hp - tu.dmgPerfect); sfx('chop'); sfx('ping'); chipBurst(p, 18, 1.5, away); puff('star', p, 5, 1.2); T.shake = Math.max(T.shake, 1); mochi.flap?.(0.7);
      if (G.combo % 3 === 0) { G.bonus++; call(`COMBO x${G.combo}!`, 'great', '+1 bonus log', 1.0); sfx('tink'); for (let i = 0; i < 6; i++) puff('star', p.clone().setY(p.y + 0.6), 1, 1.6); } else call('PERFECT!', 'good', G.combo >= 2 ? `combo x${G.combo}` : '', 0.7); }
    if (q !== 'miss' && G.hp > 0 && G.hp <= G.hpMax * 0.34 && !G.warned) { G.warned = true; sfx('crack'); }
    hudStats(); if (G.hp <= 0 && q !== 'miss') startFall();
  }
  function startFall() {
    const T = G.T; G.phase = 'fall'; G.fallT = 0; G.warned = false; el.meter.hidden = true; el.swing.hidden = true; hint('');
    const base = TREE_LOGS[T.def.id] || 1, extra = Math.floor(perk('cutyield') + Math.random()); const total = base + G.bonus + extra; G.got = gen.addLogs(T, total, CARRY_CAP); G.dropped = total - G.got; G.extra = extra;
    gen.fellTree(T, G.mp.x, G.mp.z); sfx('crack'); call('TIMBER!', 'great', `+${G.got} 🪵 log${G.got === 1 ? '' : 's'}`, 1.8); mochi.hop?.(0.55); mochi.flap?.(1);
  }
  function onLand(T) {
    if (!G.on || T !== G.T || G.phase !== 'fall') return; G.landed = true; G.landT = G.fallT; G.shake = 1; sfx('thud');
    const ax = -G.dir3.x, az = -G.dir3.z, H = T.def.h * T.sc; for (let i = 0; i < 10; i++) { const d = 0.6 + (i / 9) * H * 0.9; puff('dust', new THREE.Vector3(T.x + ax * d, T.root.position.y + 0.2, T.z + az * d), 1, 1.4); }
    chipBurst(new THREE.Vector3(T.x + ax * H * 0.5, T.root.position.y + 0.3, T.z + az * H * 0.5), 14, 1.2);
  }
  gen.hooks.land = onLand;
  function finish() {
    G.phase = 'result'; const T = G.T; const xp = xpForTree({ id: T.def.id, swings: G.swings, perfects: G.perfects, hits: G.hits, misses: G.misses, bonus: G.bonus });
    const res = skills ? skills.grant('woodcutting', xp, { src: 'chopgame' }) : null; const score = scoreOf({ perfects: G.perfects, goods: G.goods, best: G.best, logs: G.got, misses: G.misses }); const prev = best(); const nb = score > prev; if (nb) setBest(score);
    try { act('chop', { n: G.got, logs: G.got, tree: T.def.id, item: T.def.id }); } catch { /* extras are optional */ }
    G.result = { score, xp, gain: res?.gain ?? xp, swings: G.swings, perfects: G.perfects, best: G.best, logs: G.got, before: res?.before ?? 1, after: res?.after ?? 1 };
    const title = G.misses === 0 && G.swings > 0 ? '🌟 Flawless timber!' : G.perfects >= G.swings * 0.6 ? '🌲 Timber! Nice chopping' : '🪓 Timber!'; const lvp = skills ? skills.progress('woodcutting') : { L: 1, toNext: 0 }; const up = res && res.after > res.before;
    const carried = gen.state.carried.length; const nxt = pickTree(T); const a = axeFor(lv()); const tu = G.tu;
    el.res.innerHTML = `<h3>${title}</h3><div class="chRow">🌲 ${esc(T.def.name)}<span class="v">${G.swings} swing${G.swings === 1 ? '' : 's'} · ${a[1]}</span></div>
      <div class="chRow">🎯 Perfect hits<span class="v">${G.perfects} / ${G.swings}${G.best >= 2 ? ` · best combo x${G.best}` : ''}</span></div>
      <div class="chRow">🪵 Logs<span class="v">+${G.got}${G.bonus ? ` (${G.bonus} combo bonus)` : ''}${G.extra ? ' · lucky!' : ''} · carrying ${carried}</span></div>
      <div class="chRow">⭐ Score<span class="v">${score}${nb ? ' · new best!' : ''}</span></div>
      <div class="chXpLine">+<b>${G.result.gain}</b> Woodcutting XP${res?.lucky ? ' 🍀' : ''}</div><div class="chSub">${up ? `🎉 level up! Woodcutting ${res.before} → ${res.after}` : `Woodcutting level ${lvp.L}${lvp.next ? ` · ${Math.round(lvp.toNext)} xp to next` : ''}`}${G.dropped > 0 ? ` · ${G.dropped} log${G.dropped > 1 ? 's' : ''} left behind (arms full)` : ''}</div>
      <div class="chRes2"><button class="chGo" id="chNext" ${nxt ? '' : 'disabled'}>${nxt ? `🪓 Next: ${esc(nxt.def.name)}` : '🌱 trees are regrowing'}</button><button class="chGo alt" id="chDone">${doneLabel()}</button></div>`;
    el.res.hidden = false; call('TIMBER!', 'great', `+${G.got} 🪵`, 1.0); sfx('ping'); void tu; hudStats();
  }
  const doneLabel = () => (!G.fromWalk && gen.state.carried.length ? '🪵 Haul logs home' : 'Done');
  const pickTree = (not) => { const ok = gen.trees.filter((T) => T !== not && T.standing && T.grow == null && gen.canChop(T)); if (!ok.length) return null; ok.sort((a, b) => Math.hypot(a.x - G.mp.x, a.z - G.mp.z) - Math.hypot(b.x - G.mp.x, b.z - G.mp.z)); return ok[0]; };
  function nextTree() { if (G.phase !== 'result') return; const T = pickTree(G.T); if (!T) return; beginTree(T); sfx('click'); }

  /* ── pose + camera ── */
  /* grip point: in front of his belly on the camera-facing side, at the end of his wing ("hand"), well below and to the side of the beak.
     Local Mochi frame: +z = forward (toward the tree), +x = his right. Body ellipsoid is ~0.55 wide, ~0.58 deep, so this is just outside the feathers. */
  const HAND = { x: 0.47, y: 0.58, z: 0.62 }; /* x 0.5 -> 0.47 (Dec 13): closes the hairline gap between wing and handle seen on phone */ void 0; /* on the front-side of his belly at the wing, just outside the feathers */
  const EDGE_Y = AXE_L, EDGE_Z = 0.31; /* the blade's cutting edge in axe space */
  const _hq = new THREE.Quaternion(), _hv = new THREE.Vector3(), _fwd = new THREE.Vector3(), _rgt = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _xa = new THREE.Vector3(), _bm = new THREE.Matrix4(), _inv = new THREE.Matrix4();
  const sideK = () => -(G.side || 1); /* +1 when the camera is on Mochi's right: mirror the pose so the axe is always on the camera-facing side */
  function gripWorld(out) {
    const r = mochi.root; r.updateWorldMatrix(true, false);
    return out.set(HAND.x * sideK(), HAND.y, HAND.z).applyMatrix4(r.matrixWorld);
  }
  /* handle direction (unit) in Mochi's local frame for (theta, psi) */
  function dirLocal(P, out) { const k = sideK(); return out.set(Math.sin(P.th) * Math.sin(P.ps) * k, Math.cos(P.th), Math.sin(P.th) * Math.cos(P.ps)); }
  /* blade direction: Mochi's forward, made perpendicular to the handle -> the cutting edge always faces the tree side */
  function bladeLocal(u, out) { const d = u.z; out.set(-d * u.x, -d * u.y, 1 - d * u.z); if (out.lengthSq() < 1e-6) out.set(0, 1, 0); return out.normalize(); }
  /* edge point in Mochi-local coords for a pose */
  const _dl = new THREE.Vector3(), _bl = new THREE.Vector3(), _gl = new THREE.Vector3();
  function edgeLocal(P, out) { dirLocal(P, _dl); bladeLocal(_dl, _bl); _gl.set(HAND.x * sideK(), HAND.y, HAND.z); return out.copy(_gl).addScaledVector(_dl, EDGE_Y).addScaledVector(_bl, EDGE_Z); }
  /* pose (theta, psi) at which the blade edge touches the bark on the camera-facing front of the trunk, around chip height */
  function solveHit() {
    const T = G.T; if (!T) return { ...READY, th: 1.0 }; const r = mochi.root; r.updateWorldMatrix(true, false);
    _inv.copy(r.matrixWorld).invert(); const tl = new THREE.Vector3(T.x, T.root.position.y, T.z).applyMatrix4(_inv); /* trunk base in Mochi-local */
    const tr = 0.2 * T.sc * (T.def.kind === 'big' ? 1.35 : 1);
    const E = new THREE.Vector3(); let best = null;
    for (let ti = 20; ti <= 120; ti += 1.5) for (let pi = -80; pi <= 120; pi += 2) {
      const P = { th: ti * Math.PI / 180, ps: pi * Math.PI / 180 }; edgeLocal(P, E);
      const hd = Math.hypot(E.x - tl.x, E.z - tl.z) - tr;            /* horizontal gap edge -> bark (<0 = inside the trunk) */
      if (E.z < tl.z - tr) continue;                                   /* must be on the near side of the trunk */
      const hErr = (E.y - tl.y) - 0.85;                                 /* chip height */
      const cost = Math.abs(hd - 0.01) * 6 + Math.abs(hErr) * 1.0 + (hd < -0.05 ? 3 : 0);
      if (!best || cost < best.cost) best = { cost, P, hd, h: E.y - tl.y };
    }
    if (!best) return { ...READY };
    G.hitEdgeH = best.h; G.hitGap = best.hd; return best.P;
  }
  function pose() {
    if (!G.on) return; const r = mochi.root; r.position.set(G.mp.x, G.mp.y, G.mp.z);
    const P = axeSwing(); const sw = G.swingT >= 0 ? Math.max(0, Math.sin(Math.min(1, G.swingT / 0.17) * Math.PI)) : 0;
    r.rotation.set(0.1 * sw, G.face, 0); if (mochi.pose) { mochi.pose.sway = 0; mochi.pose.peck = 0; }
    /* the axe lives in the scene: grip on the hand point; orientation from Mochi's own frame so the handle/blade follow the way he faces */
    r.updateWorldMatrix(true, false); gripWorld(axe.position);
    r.getWorldQuaternion(_hq); _fwd.set(0, 0, 1).applyQuaternion(_hq); _rgt.set(1, 0, 0).applyQuaternion(_hq);
    dirLocal(P, _dl); bladeLocal(_dl, _bl);
    _u.set(0, 0, 0).addScaledVector(_rgt, _dl.x).addScaledVector(_upW, _dl.y).addScaledVector(_fwd, _dl.z).normalize();
    _n.set(0, 0, 0).addScaledVector(_rgt, _bl.x).addScaledVector(_upW, _bl.y).addScaledVector(_fwd, _bl.z);
    _n.addScaledVector(_u, -_n.dot(_u)).normalize();
    _xa.crossVectors(_u, _n).normalize();
    _bm.makeBasis(_xa, _u, _n); axe.quaternion.setFromRotationMatrix(_bm);
  }
  const _upW = new THREE.Vector3(0, 1, 0);
  const _cp = new THREE.Vector3(), _ct = new THREE.Vector3(), _sh = new THREE.Vector3(); let shakeOn = false;
  function camGoal() {
    const T = G.T; if (!T) return; const tall = innerHeight > innerWidth; const dx = G.dir3.x, dz = G.dir3.z, px = dz * G.side, pz = -dx * G.side; const mx = (T.x + G.mp.x) / 2, mz = (T.z + G.mp.z) / 2; const gy = T.root.position.y;
    const res = G.phase === 'result'; const down = G.phase === 'fall' || res; const H = T.def.h * T.sc;
    /* once it falls the trunk lies along -dir3 from the stump: on a tall phone, slide the view over to include the whole felled tree and back off a bit */
    const sh = down && tall ? H * 0.3 : 0; const cx = mx - dx * sh, cz = mz - dz * sh;
    const dist = (tall ? 7.2 : 8.6) + (res ? 0.6 : 0) + (down && tall ? H * 1.05 : 0); const up = (tall ? 2.6 : 3.0) + (res ? 0.8 : 0) + (down && tall ? 0.8 : 0);
    _cp.set(cx + px * dist + dx * 1.4, gy + up, cz + pz * dist + dz * 1.4); const cg = gen.stand(_cp.x, _cp.z); if (cg != null) _cp.y = Math.max(_cp.y, cg + 1.2);
    _ct.set(cx - dx * 0.4, gy + (tall ? 0.5 : 1.0) - (res ? (tall ? 2.0 : 1.0) : 0), cz - dz * 0.4);
  }
  function snapCam() { camGoal(); camera.position.copy(_cp); controls.target.copy(_ct); camera.lookAt(_ct); shakeOn = false; }

  /* ── enter / leave ── */
  let saved = null, btn = null;
  const best1 = () => { const ok = gen.trees.filter((T) => T.standing && T.grow == null && gen.canChop(T)); if (!ok.length) return null; ok.sort((a, b) => b.def.xp - a.def.xp || Math.hypot(a.x - gen.PILE.x, a.z - gen.PILE.z) - Math.hypot(b.x - gen.PILE.x, b.z - gen.PILE.z)); return ok[0]; };
  function start(which) {
    if (G.on) return false; const b = document.body.classList; if (b.contains('fishing') || b.contains('cooking') || b.contains('skating') || b.contains('boating') || b.contains('mining')) return false;
    let T = which && typeof which === 'object' ? which : typeof which === 'number' ? gen.trees[which] : typeof which === 'string' ? gen.trees.find((q) => q.def.id === which && q.standing) : null; if (!T || !T.standing || T.grow != null || !gen.canChop(T)) T = best1();
    if (!T) { _say(gen.trees.some((q) => q.standing) ? `my axe is too small for these trees. Woodcutting levels unlock bigger ones` : 'the trees are regrowing. back soon 🌱', 3); return false; }
    try { gen.cancelRun?.(); } catch { /* none running */ }
    hideWalkup(); G.fromWalk = !!walk?.on; const sv = { pos: camera.position.clone(), tgt: controls.target.clone(), q: camera.quaternion.clone(), en: controls.enabled, auto: controls.autoRotate, order: mochi.root.rotation.order, mpos: mochi.root.position.clone(), myaw: mochi.root.rotation.y, walkOn: !!walk?.on, wyaw: walk?.yaw ?? 0, wpitch: walk?.pitch ?? 0 }; saved = sv;
    G.on = true; document.body.classList.add('chopping'); hud.hidden = false; btn?.classList.add('on'); try { if (life?.current) life.cancel(); } catch { /* keep going */ }
    controls.autoRotate = false; controls.enabled = false; onEnter(); mochi.root.rotation.set(0, mochi.root.rotation.y, 0); axe.visible = true;
    beginTree(T); pose(); return true;
  }
  function stop() {
    if (!G.on) return; const sv = saved; saved = null; const T = G.T; const hadLogs = gen.state.carried.length > 0;
    G.on = false; G.phase = 'off'; hud.hidden = true; document.body.classList.remove('chopping'); btn?.classList.remove('on'); axe.visible = false; /* stowed when the game is over */ G.pending.length = 0; for (const c of chips) { c.life = 0; c.m.visible = false; } for (const q of sprites) { q.life = 0; q.sp.visible = false; }
    const r = mochi.root; r.rotation.set(0, r.rotation.y, 0); if (sv) r.rotation.order = sv.order; if (mochi.pose) mochi.pose.peck = 0;
    const haul = sv && !sv.walkOn && hadLogs; /* from the toolbar: Mochi takes the logs home across the ford himself; from walk mode you carry them (E at the generator) */
    if (sv) { controls.enabled = sv.en; controls.autoRotate = sv.auto; camera.position.copy(sv.pos); controls.target.copy(sv.tgt); camera.quaternion.copy(sv.q); controls.update(); if (!haul) { r.position.copy(sv.mpos); r.rotation.y = sv.myaw; } if (sv.walkOn) { walk.set(true); walk.yaw = sv.wyaw; walk.pitch = sv.wpitch; } }
    onExit(); if (haul) { if (!gen.startRun({ user: true, home: true })) { r.position.copy(sv.mpos); } } void T;
  }

  /* toolbar button: after the river button (fish, cook, skate, boat, chop) */
  { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'chopBtn'; btn.title = 'chop trees at the wood yard'; btn.innerHTML = '🪓<span class="fl"> chop</span>'; btn.setAttribute('aria-label', 'woodcutting chop game'); btn.addEventListener('click', (e) => { e.currentTarget.blur(); G.on ? stop() : start(); });
    const after = document.getElementById('boatBtn') || document.getElementById('skateBtn') || document.getElementById('cookBtn') || document.getElementById('fishBtn'); tools.insertBefore(btn, after ? after.nextSibling : tools.firstChild); } }

  /* walk-up prompt beside a choppable tree (the nightgen prompt hands over to this one: it already picked the nearest tree) */
  const walkBtn = document.createElement('button'); walkBtn.id = 'chopWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true; walkBtn.innerHTML = '<span class="wt">🪓 chop?</span><small></small>'; walkBtn.setAttribute('aria-label', 'chop this tree');
  (document.getElementById('app') || document.body).appendChild(walkBtn);
  let walkTree = null, walkKey = '';
  const hideWalkup = () => { walkTree = null; walkBtn.hidden = true; };
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); if (!G.on && walkTree) start(walkTree); });
  gen.hooks.chop = (T) => { if (!G.on) start(T); };
  function updateWalkup() {
    const tg = gen.P?.action; const T = walk?.on && tg?.kind === 'chop' && tg.tree?.standing && tg.tree.grow == null ? tg.tree : null; walkTree = T; walkBtn.hidden = !T;
    if (T) { const key = T.def.id; if (key !== walkKey) { walkKey = key; walkBtn.querySelector('small').textContent = `${coarse ? 'tap' : 'click or press X'} · ${T.def.name} · ${TREE_XP[T.def.id] || 70} xp`; } }
  }

  function update(dt, t) {
    if (!G.on) { updateWalkup(); return; }
    hideWalkup(); dt = Math.min(dt, 0.1); G.t += dt;
    if (!G.frozen) {
      G.intro = Math.max(0, G.intro - dt);
      if (G.phase === 'chop') {
        if (G.cool > 0) { G.cool -= dt; if (G.cool <= 0) { G.cool = 0; newSweet(); el.mark.classList.remove('hit'); } }
        else if (G.intro <= 0) { G.m += G.dir * G.tu.mSpeed * dt; if (G.m >= 1) { G.m = 1; G.dir = -1; } else if (G.m <= 0) { G.m = 0; G.dir = 1; } }
      }
      for (const p of G.pending) { p.t -= dt; if (p.t <= 0) { p.done = true; if (G.phase === 'chop') impact(p.q); } } if (G.pending.some((p) => p.done)) G.pending = G.pending.filter((p) => !p.done);
      if (G.swingT >= 0) G.swingT += dt * G.swingK;
      if (G.phase === 'fall') { G.fallT += dt; if (G.landed && G.fallT - G.landT > 1.5 || G.fallT > 5) finish(); }
    }
    el.mark.style.left = (G.m * 100).toFixed(1) + '%'; if (G.tagT > 0) { G.tagT -= dt; if (G.tagT <= 0) el.tag.style.opacity = 0; }
    el.meter.style.opacity = G.cool > 0 || G.intro > 0 ? 0.88 : 1;
    if (G.shake > 0 && !G.frozen) G.shake = Math.max(0, G.shake - dt * 1.7);
    if (shakeOn) camera.position.sub(_sh);
    camGoal(); const k = Math.min(1, dt * 4); camera.position.lerp(_cp, k); controls.target.lerp(_ct, k); camera.lookAt(controls.target);
    if (G.shake > 0) { const a = G.shake * G.shake * 0.28; _sh.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a); camera.position.add(_sh); shakeOn = true; } else shakeOn = false;
    if (G.call && G.t > G.call.until && G.phase !== 'result') { G.call = null; el.call.hidden = true; }
    if (G.phase === 'result') { el.call.hidden = G.call ? false : true; el.call.style.top = 'auto'; el.call.style.bottom = `calc(${(el.res.offsetHeight || 340) + 26}px + env(safe-area-inset-bottom))`; } else if (el.call.style.bottom) { el.call.style.bottom = ''; el.call.style.top = ''; }
    if (!G.frozen) stepFx(dt);
  }

  return {
    get on() { return G.on; }, get phase() { return G.phase; }, get y() { return null; }, get face() { return G.face; }, get state() { return G; }, get walkupOn() { return !walkBtn.hidden; },
    start, stop, update, pose, nextTree,
    debug: {
      freeze: (v = true) => { G.frozen = v; },
      geo: () => { pose(); const g = gripWorld(new THREE.Vector3()); const T = G.T; const bb = new THREE.Box3().setFromObject(axe); const mb = new THREE.Box3().setFromObject(mochi.root); const e = new THREE.Vector3(0, EDGE_Y, EDGE_Z).applyQuaternion(axe.quaternion).add(axe.position);
        return { axeVisible: axe.visible, grip: g.toArray().map((v) => +v.toFixed(2)), edge: e.toArray().map((v) => +v.toFixed(2)), axeBB: [bb.min.toArray().map((v) => +v.toFixed(2)), bb.max.toArray().map((v) => +v.toFixed(2))], mochiBB: [mb.min.toArray().map((v) => +v.toFixed(2)), mb.max.toArray().map((v) => +v.toFixed(2))], mochiScale: mochi.root.scale.toArray(), tree: [+T.x.toFixed(2), +T.root.position.y.toFixed(2), +T.z.toFixed(2)], dist: +Math.hypot(T.x - G.mp.x, T.z - G.mp.z).toFixed(2), hitPose: G.hitPose && { th: +(G.hitPose.th * 57.3).toFixed(0), ps: +(G.hitPose.ps * 57.3).toFixed(0) }, hitEdgeH: +(G.hitEdgeH ?? -9).toFixed(2), hitGap: +(G.hitGap ?? -9).toFixed(2), swing: (() => { const P = axeSwing(); return { th: +(P.th * 57.3).toFixed(0), ps: +(P.ps * 57.3).toFixed(0) }; })(), swingT: G.swingT, side: G.side }; }, snap: () => snapCam(), side: (v) => { G.side = v; snapCam(); }, tune: (T) => tuneNow(T),
      /* line the marker up for a perfect/good/miss and swing */
      hit: (q = 'perfect') => { G.cool = 0; G.intro = 0; const tu = G.tu; G.m = q === 'perfect' ? G.c : q === 'good' ? G.c + (tu.sweetW / 2 + 0.03) : (G.c > 0.5 ? 0.02 : 0.98); G.m = Math.max(0, Math.min(1, G.m)); swing(); },
      advance: (sec) => { const n = Math.round(sec / 0.02); for (let i = 0; i < n; i++) { update(0.02, G.t); gen.update(0.02, G.t, 0); } }, /* test harness: step the game (and the trees' fall/regrow) in game time, whatever the frame rate */
    },
  };
}

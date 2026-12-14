// 🛹 Skate ramp mini-game (cute + PG). Mochi grabs the little practice board and rides the half-pipe:
// pump on the way down each side to build speed, pop a trick in the air, and land lined up (level) or bail.
// Agility XP goes through the shared RuneScape-style skills system (skills.grant). Nothing touches the inventory or the brain.
import * as THREE from 'three';
import { topH } from './layout.js';

/* ── ramp geometry (matches island.js "skate ramp (half-pipe)": flat 1.2 wide, 1.1 radius transitions, deck at 1.2) ── */
export const RAMP = { FL: 0.6, R: 1.1, DECK: 1.2, ROT: -0.55 };
const LH = RAMP.FL + (Math.PI * RAMP.R) / 2; /* half the arc length: centre of the flat -> coping */
const LANE = -0.55; /* ride a little behind the KICKFLIP ARC sign so it never hides the board */
/* ── tuning ── */
export const PHYS = { g: 5.6, fric: 0.045, airMax: 1.35, perfect: 2.5, good: 1.2, miss: 0.95, landKeep: 0.97 };
export const RUN_SEC = 40;
export const PUMP_WIN = { lo: 0.08, hi: 1.2, early: 1.52 }; /* transition angle (rad, 0 = flat, pi/2 = vertical): perfect window, then early/late 'good' up to here. widened so pumping is easier to time */
export const TRICKS = {
  ollie: { id: 'ollie', name: 'ollie', emoji: '🛹', key: 'Z', base: 120, perTurn: 0, rate: 0 },
  kickflip: { id: 'kickflip', name: 'kickflip', emoji: '🌀', key: 'X', base: 150, perTurn: 300, rate: Math.PI * 2 * 1.7 },
  grab: { id: 'grab', name: '360 grab', emoji: '✋', key: 'C', base: 200, perTurn: 400, rate: Math.PI * 2 * 1.25 },
};
export const LEVEL_TOL = 0.87; /* rad off a full turn that still lands clean (~50 deg) */
export const CATCH = 0.75; /* let go within this of a full turn and Mochi settles it level */
export const WEDGE_DEG = Math.round(LEVEL_TOL * 180 / Math.PI); /* green slice drawn on the landing dial */
export const XP_BASE = 42; /* skills.js ACTIVITY_XP.skate */

/* pure helpers (also used by the test harness) */
export function surf(u) { /* arc-length u (-LH..LH) -> local x, height, surface angle (signed) */
  const s = Math.sign(u) || 1, a = Math.abs(u);
  if (a <= RAMP.FL) return { x: u, h: 0, a: 0, phi: 0 };
  const phi = Math.min(Math.PI / 2, (a - RAMP.FL) / RAMP.R);
  return { x: s * (RAMP.FL + RAMP.R * Math.sin(phi)), h: RAMP.R * (1 - Math.cos(phi)), a: s * phi, phi };
}
export function pumpQuality(u, v) { /* only counts on a transition while rolling DOWN it */
  const { phi } = surf(u); const down = u * v < 0 && Math.abs(u) > RAMP.FL;
  if (!down) return 'off'; if (phi >= PUMP_WIN.lo && phi <= PUMP_WIN.hi) return 'perfect'; if (phi <= PUMP_WIN.early) return 'good'; return 'off';
}
export const turnsOf = (ang) => Math.round(ang / (Math.PI * 2));
export const offLevel = (ang) => Math.abs(ang - turnsOf(ang) * Math.PI * 2);
export function trickScore(kind, ang, air) {
  const T = TRICKS[kind]; const n = turnsOf(ang); const hb = Math.round(Math.max(0, air) * 80);
  if (kind === 'ollie') return { pts: T.base + hb, turns: 0, label: 'ollie' };
  if (n < 1) return { pts: 40 + hb, turns: 0, label: kind === 'grab' ? 'grab' : 'pop' };
  const label = kind === 'kickflip' ? (n === 1 ? 'kickflip' : n === 2 ? 'double kickflip' : `${n}x kickflip`) : (n === 1 ? '360 grab' : `${n * 360} grab`);
  return { pts: T.base + T.perTurn * n + (n > 1 ? 150 * (n - 1) : 0) + hb, turns: n, label };
}
export function xpForRun({ score = 0, landed = 0 } = {}) { /* 42 x a run factor: ~1x for a decent run, 0.35x floor, 3x cap */
  const f = Math.min(3, Math.max(0.35, 0.35 + 0.1 * landed + score / 8000)); return Math.max(1, Math.round(XP_BASE * f));
}
const pick1 = (a) => a[Math.floor(Math.random() * a.length)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function softTex(inner, outer) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createSkateGame({ scene, camera, controls, dom, mochi, life, ZONES, music, walk = null, skills = null, say: _say = () => {}, onEnter = () => {}, onExit = () => {}, coarse = false }) {
  const Z = ZONES.find((z) => z.id === 'ramp'); const RP = { x: Z.pos[0], z: Z.pos[1] };
  const say = () => {}; /* Mochi's speech bubbles are hidden for the whole run (they covered the HUD); the on-screen callouts do the talking */
  const sfx = (k) => { try { music?.sfx?.(k); } catch { /* audio is optional */ } };
  const G = { on: false, phase: 'off', t: 0, left: RUN_SEC, u: -LH, v: 0, air: null, trick: null, queued: null, pumpLock: false, score: 0, landed: [], bails: 0, best: 0, bestAir: 0, bail: null, call: null, frozen: false, result: null, face: null, cue: false, held: {} };

  /* ── frame: a group sitting exactly on the island's ramp, so everything below is in ramp-local coords ── */
  const frame = new THREE.Group(); frame.position.set(RP.x, topH(RP.x, RP.z) - 0.05, RP.z); frame.rotation.y = RAMP.ROT; scene.add(frame); frame.updateMatrixWorld(true);
  const rig = new THREE.Group(); rig.visible = false; frame.add(rig);
  /* the board (same red deck + yellow wheels as the parked practice board) */
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xff5a5a, roughness: 0.6 }), wheelMat = new THREE.MeshStandardMaterial({ color: 0xffee88, roughness: 0.5 }), gripMat = new THREE.MeshStandardMaterial({ color: 0x3a2a2a, roughness: 0.95 });
  const board = new THREE.Group(); rig.add(board); /* board origin = deck centre; rider stands on +y */
  const flipper = new THREE.Group(); board.add(flipper); /* kickflip spins this around the board's long axis (x) */
  { const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.5, 4, 12), deckMat); d.rotation.z = Math.PI / 2; d.scale.set(0.2, 1, 1); d.castShadow = true; flipper.add(d);
    const gp = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.012, 0.2), gripMat); gp.position.y = 0.026; flipper.add(gp);
    const art = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.01, 0.2), new THREE.MeshStandardMaterial({ color: 0xfff1a8, roughness: 0.6 })); art.position.y = -0.024; flipper.add(art); /* yellow stripe on the underside: a kickflip flashes it */
    for (const a of [-0.25, 0.25]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.18), new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 0.7, roughness: 0.35 })); tr.position.set(a, -0.035, 0); flipper.add(tr);
      for (const b of [-0.1, 0.1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.035, 12), wheelMat); w.rotation.x = Math.PI / 2; w.position.set(a, -0.06, b); flipper.add(w); } } }
  const BOARD_UP = 0.1; /* surface -> deck centre */ const FEET_UP = 0.07; /* deck centre -> Mochi's feet */
  const AIR_VIS = 0.5; /* drawn air height = real air x this: a big air stays over the ramp instead of launching into the sky */
  const AIR_IN = 0.55; /* and drifts back in over the flat as it peaks */
  const RIDE_SCALE = 0.8; /* Mochi rides a touch smaller so he fits the little half-pipe (restored on exit) */
  /* pump-zone strips on both transitions (green = pump here) */
  { const mat = new THREE.MeshBasicMaterial({ color: 0x6ee08a, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const N = 10, pos = []; for (let i = 0; i <= N; i++) { const phi = PUMP_WIN.lo + (PUMP_WIN.hi - PUMP_WIN.lo) * (i / N); const x = s * (RAMP.FL + RAMP.R * Math.sin(phi)), y = RAMP.R * (1 - Math.cos(phi)) + 0.012; pos.push(x, y, LANE - 0.34, x, y, LANE + 0.34); }
      const idx = []; for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, mat); m.renderOrder = 3; rig.add(m); } }
  /* sparkles + dust */
  const TEX = { star: softTex('rgba(255,235,150,1)', 'rgba(255,200,60,0)'), dust: softTex('rgba(200,170,130,.8)', 'rgba(200,170,130,0)') };
  const puffs = []; for (let i = 0; i < 30; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.star, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; sp.renderOrder = 6; frame.add(sp); puffs.push({ sp, life: 0, max: 1, vx: 0, vy: 0 }); }
  function puff(kind, x, y, z = LANE) { const p = puffs.find((q) => q.life <= 0); if (!p) return; p.sp.material.map = TEX[kind]; p.sp.material.needsUpdate = true; p.kind = kind; p.life = p.max = kind === 'star' ? 0.8 : 1.0; p.vx = (Math.random() - 0.5) * 0.9; p.vy = kind === 'star' ? 0.6 + Math.random() * 0.5 : 0.25; p.sp.position.set(x, y, z + (Math.random() - 0.5) * 0.2); p.sp.visible = true; }
  function stepPuffs(dt) { for (const p of puffs) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) { p.sp.visible = false; continue; } const k = 1 - p.life / p.max; p.sp.position.x += p.vx * dt; p.sp.position.y += p.vy * dt; p.sp.scale.setScalar((p.kind === 'star' ? 0.14 : 0.2) + k * (p.kind === 'star' ? 0.18 : 0.4)); p.sp.material.opacity = Math.sin(Math.min(1, k * 1.3) * Math.PI) * (p.kind === 'star' ? 0.95 : 0.5); } }
  /* dizzy stars that circle Mochi's head after a bail */
  const dizzy = []; for (let i = 0; i < 3; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.star, transparent: true, depthWrite: false, depthTest: false })); sp.scale.setScalar(0.22); sp.visible = false; sp.renderOrder = 9; frame.add(sp); dizzy.push(sp); }
  /* the parked practice board on the flat: hidden while Mochi is riding it */
  let parked = null;
  function findParked() { if (parked !== null) return parked; parked = false; const w = new THREE.Vector3(); scene.traverse((o) => { if (parked || !o.isMesh || o.geometry?.type !== 'CapsuleGeometry' || o.material?.color?.getHex?.() !== 0xff5a5a || board.getObjectById(o.id)) return; o.getWorldPosition(w); if (Math.hypot(w.x - RP.x, w.z - RP.z) < 2) parked = o.parent; }); return parked; }

  /* ── DOM ── */
  const css = document.createElement('style'); css.textContent = `
  body.skating #ui > :not(#skateHud):not(#bubble) { display: none !important; }
  body.skating .tools, body.skating #fishWalkup, body.skating #cookWalkup, body.skating #skateWalkup, body.skating #eprompt { display: none !important; }
  body.cooking #skateWalkup, body.fishing #skateWalkup { display: none !important; }
  body.skating #bubbles { display: none !important; } /* no speech bubbles over the HUD for the whole run (restored on exit) */
  #skateBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  @media (max-width: 640px) { #skateBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 148px); padding: 10px 14px; font-size: 15px; } }
  #skateWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; pointer-events: auto; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#4fb3f0, #2a78c8); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(20,40,80,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; animation: skWalkPulse 1.6s ease-in-out infinite; }
  #skateWalkup .wt, #skateWalkup small { white-space: nowrap; } #skateWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; }
  #skateWalkup:active { transform: translateX(-50%) scale(.97); } #skateWalkup[hidden] { display: none !important; }
  @keyframes skWalkPulse { 50% { box-shadow: 0 8px 22px rgba(20,40,80,.4), 0 0 0 6px #ffffff55; } }
  @media (max-width: 640px) { #skateWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; } #skateWalkup small { font-size: 13px; } }
  body.touchwalk #skateWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; }
  #skateHud { position: fixed; inset: 0; pointer-events: none; z-index: 30; font: 700 13px var(--font, system-ui), system-ui, sans-serif; color: #1d2a3a; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  #skateHud[hidden], #skateHud [hidden] { display: none !important; }
  #skateHud button { font: inherit; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; touch-action: none; }
  #skTop { position: absolute; left: 10px; right: 10px; top: calc(10px + env(safe-area-inset-top)); display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .skPill { background: #f4fbff; border: 2px solid #fff; border-radius: 16px; padding: 6px 12px; box-shadow: 0 4px 14px rgba(20,40,80,.25); display: flex; gap: 8px; align-items: center; }
  .skPill b { font-size: 14px; } @media (max-width: 640px) { .skT { display: none; } } .skXp { width: 64px; height: 7px; border-radius: 5px; background: #d5e3ee; overflow: hidden; } .skXp i { display: block; height: 100%; background: #f0a030; }
  .skStat { font-variant-numeric: tabular-nums; } .skStat.low { color: #d4483c; }
  #skExit { width: 40px; height: 40px; border-radius: 50%; border: 2px solid #fff; background: #f4fbff; font-size: 18px; box-shadow: 0 4px 14px rgba(20,40,80,.25); flex: none; }
  #skCall { position: absolute; left: 50%; top: calc(64px + env(safe-area-inset-top)); transform: translateX(-50%); text-align: center; white-space: nowrap; }
  #skCall .big { display: inline-block; padding: 6px 18px; border-radius: 18px; border: 3px solid #fff; color: #fff; font-size: 26px; font-weight: 900; letter-spacing: .5px; box-shadow: 0 8px 20px rgba(20,40,80,.35); }
  #skCall .sub { display: block; margin-top: 4px; font-size: 14px; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
  .skSpd { display: block; width: 78%; height: 7px; margin: 0 auto 5px; border-radius: 6px; background: #ffffff55; overflow: hidden; } .skSpd i { display: block; height: 100%; background: linear-gradient(90deg, #fff8d0, #ffd54a); }
  #skCue { font-size: 18px; font-weight: 900; }
  #skPump.go { animation: skBlink .28s ease-in-out infinite alternate; transform: scale(1.05); box-shadow: 0 0 0 7px #9ff0b4, 0 0 22px #3fbf62, 0 8px 20px rgba(20,40,80,.35); }
  #skPump.go #skCue { font-size: 22px; letter-spacing: .4px; }
  @keyframes skBlink { to { filter: brightness(1.28); transform: scale(1.09); } }
  #skPumpCue { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); z-index: 4; padding: 10px 22px; border: 4px solid #fff; border-radius: 22px; background: #3fbf62; color: #fff; font-size: 28px; font-weight: 900; letter-spacing: .6px; box-shadow: 0 8px 24px rgba(20,80,40,.45), 0 0 0 6px #3fbf6244; pointer-events: none; white-space: nowrap; }
  #skPumpCue[hidden] { display: none !important; }
  #skPumpCue.go { animation: skCuePop .3s ease-in-out infinite alternate; }
  @keyframes skCuePop { to { transform: translate(-50%, -50%) scale(1.08); filter: brightness(1.15); } }
  #skDial { position: absolute; right: 14px; top: calc(70px + env(safe-area-inset-top)); width: 110px; text-align: center; }
  #skDial .ring { position: relative; width: 96px; height: 96px; margin: 0 auto; border-radius: 50%; border: 4px solid #fff; box-shadow: 0 4px 14px rgba(20,40,80,.3); background: conic-gradient(#3fbf62 0 var(--skWedge, 50deg), #f4fbff var(--skWedge, 50deg) calc(360deg - var(--skWedge, 50deg)), #3fbf62 calc(360deg - var(--skWedge, 50deg)) 360deg); }
  #skDial .ring::after { content: ''; position: absolute; left: 50%; top: 7px; width: 8px; height: 12px; margin-left: -4px; border-radius: 2px; background: #3fbf62; box-shadow: 0 0 0 2px #fff; } /* 12-o'clock tick so the target is obvious */
  #skDial .nd { position: absolute; left: 50%; top: 8px; width: 8px; height: 40px; margin-left: -4px; border-radius: 4px; background: #1d2a3a; transform-origin: 50% 100%; z-index: 1; }
  #skDial .lb { display: inline-block; margin-top: 6px; padding: 4px 10px; border-radius: 12px; background: #1d2a3acc; color: #fff; font-size: 14px; font-weight: 800; }
  #skDial.ok .lb { background: #3fbf62; } #skDial.bad .lb { background: #d4483c; }
  #skDial.ok .ring { box-shadow: 0 0 0 6px #3fbf6688, 0 4px 18px rgba(20,80,40,.4); }
  #skDial.bad .ring { box-shadow: 0 0 0 6px #d4483c66, 0 4px 14px rgba(20,40,80,.3); }
  #skHint { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(98px + env(safe-area-inset-bottom)); background: #1d2a3acc; color: #f4fbff; border-radius: 14px; padding: 6px 14px; font-size: 13px; text-align: center; max-width: 92vw; }
  #skBtns { position: absolute; left: 8px; right: 8px; bottom: calc(12px + env(safe-area-inset-bottom)); display: flex; gap: 8px; justify-content: center; }
  .skB { flex: 1; max-width: 150px; min-height: 70px; border: 3px solid #f4fbff; border-radius: 20px; font-size: 18px; font-weight: 800; color: #fff; box-shadow: 0 8px 20px rgba(20,40,80,.35); line-height: 1.05; padding: 4px 2px; }
  .skB small { display: block; font-size: 11px; font-weight: 700; opacity: .9; margin-top: 2px; } .skB.dn { transform: scale(.95); filter: brightness(1.15); }
  #skPump { max-width: 210px; flex: 1.5; background: linear-gradient(#58c876, #2f9a52); } #skPump.go { box-shadow: 0 0 0 5px #9ff0b4, 0 8px 20px rgba(20,40,80,.35); }
  #skOllie { background: linear-gradient(#4fb3f0, #2a78c8); } #skFlip { background: linear-gradient(#b07cf0, #7a45c8); } #skGrab { background: linear-gradient(#f0a03a, #d9701f); }
  #skReady, #skRes { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(94vw, 500px); background: #f4fbfff5; border: 3px solid #fff; border-radius: 22px; padding: 12px 14px 14px; box-shadow: 0 10px 30px rgba(20,40,80,.4); pointer-events: auto; }
  #skReady h3, #skRes h3 { margin: 0 0 4px; font-size: 19px; } .skSub { font-size: 12.5px; opacity: .75; margin-bottom: 8px; line-height: 1.35; }
  .skHow { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; font-size: 13px; margin: 6px 0 10px; align-items: center; } .skHow b { font-size: 18px; text-align: center; }
  .skGo { width: 100%; min-height: 56px; border: 3px solid #f4fbff; border-radius: 20px; background: linear-gradient(#4fb3f0, #2a78c8); color: #fff; font-size: 20px; font-weight: 800; box-shadow: 0 6px 16px rgba(20,40,80,.35); }
  .skRow { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid #d5e3ee; font-size: 14px; } .skRow .v { margin-left: auto; font-weight: 900; font-size: 15px; }
  .skChips { display: flex; flex-wrap: wrap; gap: 5px; padding: 6px 0; border-bottom: 1px solid #d5e3ee; } .skChip { background: #e3f3e6; border: 2px solid #3fbf62; border-radius: 12px; padding: 2px 8px; font-size: 12px; } .skChip.bail { background: #fbe4e1; border-color: #d4483c; }
  .skXpLine { font-size: 17px; margin: 8px 0 2px; } .skXpLine b { color: #d9701f; }
  .skRes2 { display: flex; gap: 8px; margin-top: 10px; } .skRes2 .skGo { min-height: 52px; font-size: 17px; } .skRes2 .skGo.alt { background: linear-gradient(#7d8a99, #556271); }
  @media (max-width: 640px) { #skCall .big { font-size: 22px; } .skB { min-height: 72px; font-size: 16px; } #skHint { bottom: calc(100px + env(safe-area-inset-bottom)); font-size: 12px; } #skPumpCue { font-size: 32px; padding: 12px 26px; top: 42%; } #skDial { right: 8px; width: 132px; top: calc(128px + env(safe-area-inset-top)); } #skDial .ring { width: 116px; height: 116px; } #skDial .nd { width: 10px; height: 50px; top: 8px; margin-left: -5px; } #skDial .lb { font-size: 16px; padding: 5px 12px; } }
  `; document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'skateHud'; hud.hidden = true; (document.getElementById('ui') || document.body).appendChild(hud);
  hud.innerHTML = `<div id="skTop"><div class="skPill">🛹 <b class="skT">skate ramp</b> <span id="skLv"></span><span class="skXp"><i id="skXpBar" style="width:0"></i></span></div>
    <div class="skPill"><span class="skStat" id="skTime">⏱ 40</span><span class="skStat" id="skScore">⭐ 0</span></div><button id="skExit" aria-label="leave the skate game" title="leave (Esc)">✕</button></div>
  <div id="skCall" hidden></div>
  <div id="skPumpCue" hidden>⬇ PUMP NOW</div>
  <div id="skDial" hidden><div class="ring"><div class="nd" id="skNd"></div></div><span class="lb" id="skDl">line it up</span></div>
  <div id="skHint" hidden></div>
  <div id="skBtns" hidden><button class="skB" id="skPump" aria-label="pump"><span class="skSpd"><i id="skSpd" style="width:0"></i></span><span id="skCue">⬇ Pump</span><small>${coarse ? 'or tap the ramp' : 'Space · click'}</small></button><button class="skB" id="skOllie" data-trick="ollie" aria-label="ollie">🛹 Ollie<small>${coarse ? 'tap' : 'Z'}</small></button><button class="skB" id="skFlip" data-trick="kickflip" aria-label="kickflip">🌀 Flip<small>${coarse ? 'hold' : 'hold X'}</small></button><button class="skB" id="skGrab" data-trick="grab" aria-label="grab spin">✋ Grab<small>${coarse ? 'hold' : 'hold C'}</small></button></div>
  <div id="skReady" hidden></div><div id="skRes" hidden></div>`;
  const $ = (id) => hud.querySelector('#' + id);
  const el = { lv: $('skLv'), xp: $('skXpBar'), time: $('skTime'), score: $('skScore'), call: $('skCall'), pumpCue: $('skPumpCue'), dial: $('skDial'), nd: $('skNd'), dl: $('skDl'), hint: $('skHint'), spd: $('skSpd'), cue: $('skCue'), btns: $('skBtns'), pump: $('skPump'), ready: $('skReady'), res: $('skRes') };
  el.dial.style.setProperty('--skWedge', WEDGE_DEG + 'deg');
  const hint = (t) => { el.hint.hidden = !t; if (t && el.hint.textContent !== t) el.hint.textContent = t; };
  function xpBar() { if (!skills) return; const p = skills.progress('agility'); el.lv.textContent = `Agility Lv ${p.L}`; el.xp.style.width = Math.round(p.frac * 100) + '%'; }
  const CALLC = { good: '#3fbf62', great: '#f0a030', bad: '#d4483c', info: '#2a78c8', trick: '#7a45c8' };
  function call(text, kind = 'info', sub = '', dur = 1.3) { G.call = { text, kind, sub, until: G.t + dur }; el.call.innerHTML = `<span class="big" style="background:${CALLC[kind] || CALLC.info}">${esc(text)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}`; el.call.hidden = false; }

  function renderReady() {
    el.ready.innerHTML = `<h3>🛹 Ramp run · ${RUN_SEC} seconds</h3><div class="skSub">Mochi borrowed the practice board. Build speed, pop tricks, land level. Clean landings score, crooked ones bail.</div>
      <div class="skHow"><b>⬇</b><span><b style="font-size:13px">Pump</b> on the way <i>down</i> each side, in the green zone (${coarse ? 'tap the ramp or Pump' : 'Space or click'}).</span>
      <b>🛹</b><span><b style="font-size:13px">Ollie</b> in the air: safe, small points (${coarse ? 'Ollie' : 'Z'}).</span>
      <b>🌀</b><span><b style="font-size:13px">Kickflip</b> / <b style="font-size:13px">✋ Grab</b>: hold to spin, let go when the dial is back in the green (${coarse ? 'hold Flip / Grab' : 'hold X / C'}). Full turns score big.</span></div>
      <button class="skGo" id="skDrop">🛹 Drop in</button>`;
  }
  $('skExit').addEventListener('click', () => stop());
  el.ready.addEventListener('click', (e) => { if (e.target.closest('#skDrop')) dropIn(); });
  el.res.addEventListener('click', (e) => { if (e.target.closest('#skAgain')) toReady(); else if (e.target.closest('#skDone')) stop(); });
  function setPhase() {
    const ride = G.phase === 'ride' || G.phase === 'bail';
    el.ready.hidden = G.phase !== 'ready'; el.res.hidden = G.phase !== 'result'; el.btns.hidden = !ride; if (!ride) { el.dial.hidden = true; el.call.hidden = G.phase !== 'result' ? true : el.call.hidden; }
    if (G.phase === 'ready') { renderReady(); hint(''); } else if (ride && G.t - (G.rideT || 0) < 7) hint(coarse ? 'pump in the green on the way down · tricks in the air' : 'Space = pump (in the green, going down) · Z ollie · hold X flip · hold C grab'); else hint('');
    xpBar(); hudStats();
  }
  function hudStats() { const s = Math.max(0, Math.ceil(G.left)); el.time.textContent = `⏱ ${s}`; el.time.classList.toggle('low', s <= 5 && G.phase === 'ride'); el.score.textContent = `⭐ ${G.score}`; }

  /* ── physics helpers ── */
  const energy = () => 0.5 * G.v * G.v + PHYS.g * surf(G.u).h; /* per unit mass */
  const E_MAX = PHYS.g * (RAMP.R + PHYS.airMax);
  function setEnergyAt(u, E, dir) { G.u = u; const h = surf(u).h; G.v = dir * Math.sqrt(Math.max(0, 2 * (E - PHYS.g * h))); }
  function addEnergy(dE) { const E = Math.min(E_MAX, Math.max(0, energy() + dE)); setEnergyAt(G.u, E, Math.sign(G.v) || 1); }

  /* ── input ── */
  function pump() {
    if (!G.on || G.phase !== 'ride') return; if (G.air) { tryOllieTap(); return; }
    if (G.pumpLock) return; const q = pumpQuality(G.u, G.v); G.pumpLock = true; flashBtn(el.pump);
    if (q === 'perfect') { addEnergy(PHYS.perfect); call('perfect pump!', 'good', '', 0.8); sfx('tink'); mochi.flap?.(0.4); }
    else if (q === 'good') { addEnergy(PHYS.good); call('early pump', 'info', 'wait for the green', 0.8); sfx('click'); }
    else { G.v *= PHYS.miss; call('mistimed', 'bad', 'pump while rolling down', 0.9); sfx('thunk'); }
  }
  function tryOllieTap() { /* a pump press in the air does nothing (keeps taps from turning into accidental tricks) */ }
  function press(kind) {
    if (!G.on || G.phase !== 'ride') return; G.held[kind] = true;
    if (G.air) { if (!G.trick) startTrick(kind); else if (G.trick.kind === kind && kind !== 'ollie') G.trick.holding = true; return; }
    const s = surf(G.u); if (G.u * G.v > 0 && s.phi > 0.9) { G.queued = kind; return; } /* near the lip on the way up: pops at takeoff */
    call('tricks go in the air', 'info', '', 0.8);
  }
  function release(kind) { G.held[kind] = false; if (G.trick && G.trick.kind === kind && G.trick.holding) { G.trick.holding = false; const n = turnsOf(G.trick.ang) * Math.PI * 2; if (Math.abs(G.trick.ang - n) < CATCH) G.trick.snap = n; } if (G.queued === kind && !G.air) G.queued = null; }
  function startTrick(kind) {
    const T = TRICKS[kind]; G.trick = { kind, ang: 0, holding: kind !== 'ollie' && !!G.held[kind], snap: null, t0: G.t };
    if (kind === 'ollie') { G.air.vy += 0.5; G.air.extra = 0.5; sfx('click'); } /* no mochi.hop() here: its body-hop lifts him off the deck */
    else sfx('click');
    call(T.name, 'trick', kind === 'ollie' ? '' : 'let go when the dial is green', 0.9);
  }
  function flashBtn(b) { b.classList.add('dn'); setTimeout(() => b.classList.remove('dn'), 120); }
  /* buttons: pointerdown so a tap is instant; tricks hold until the finger lifts */
  el.pump.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pump(); });
  for (const b of hud.querySelectorAll('[data-trick]')) {
    const k = b.dataset.trick; b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* old browsers */ } b.classList.add('dn'); press(k); });
    const up = () => { b.classList.remove('dn'); release(k); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  }
  addEventListener('pointerdown', (e) => { if (!G.on || G.phase !== 'ride' || e.target !== dom) return; pump(); }); /* tap the ramp = pump */
  const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  const TK = { z: 'ollie', '1': 'ollie', x: 'kickflip', '2': 'kickflip', c: 'grab', '3': 'grab', arrowup: 'kickflip', arrowleft: 'ollie', arrowright: 'grab' };
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!G.on) { if (walkNear && !e.repeat && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); start(); } return; }
    const k = e.key.toLowerCase(); e.preventDefault();
    if (k === 'escape') { stop(); return; }
    if (e.repeat) return;
    if (G.phase === 'ready') { if (k === 'enter' || k === ' ') dropIn(); return; }
    if (G.phase === 'result') { if (k === 'enter') toReady(); return; }
    if (k === ' ' || k === 'arrowdown' || k === 's') pump(); else if (TK[k]) press(TK[k]);
  });
  addEventListener('keyup', (e) => { if (!G.on) return; const k = e.key.toLowerCase(); if (TK[k]) release(TK[k]); });
  addEventListener('blur', () => { if (G.on) for (const k of Object.keys(G.held)) if (G.held[k]) release(k); });

  /* ── flow ── */
  function resetRide() { G.u = -LH; G.v = 0; G.air = null; G.trick = null; G.queued = null; G.pumpLock = false; G.bail = null; G.held = {}; }
  function toReady() { G.phase = 'ready'; G.left = RUN_SEC; G.score = 0; G.landed = []; G.bails = 0; G.best = 0; G.bestAir = 0; G.result = null; resetRide(); G.call = null; el.call.hidden = true; setPhase(); }
  function dropIn() { if (G.phase !== 'ready') return; resetRide(); G.v = 0.9; G.phase = 'ride'; G.left = RUN_SEC; G.rideT = G.t; setPhase(); sfx('click'); mochi.flap?.(0.6); call('drop in!', 'info', 'pump on the way down', 1.2); say(pick1(['wheee', 'here i go!', 'cowabunga!']), 2.2); }
  function finish() {
    G.phase = 'result'; G.air = null; G.trick = null; G.bail = null; G.u = 0; G.v = 0; const landed = G.landed.length; const xp = xpForRun({ score: G.score, landed, bails: G.bails });
    const res = skills ? skills.grant('agility', xp, { src: 'skategame' }) : null;
    G.result = { score: G.score, landed, bails: G.bails, xp, gain: res?.gain ?? xp, before: res?.before ?? 1, after: res?.after ?? 1 };
    const title = landed >= 6 && G.bails <= 1 ? '🌟 Ramp legend!' : landed >= 3 ? '😎 Sick run!' : landed >= 1 ? '🛹 Nice rolling' : G.bails ? '🩹 Bumpy run' : '🙂 Warm-up lap';
    const counts = {}; for (const l of G.landed) counts[l.label] = (counts[l.label] || 0) + 1;
    const chips = Object.entries(counts).map(([k, n]) => `<span class="skChip">${esc(k)}${n > 1 ? ' ×' + n : ''}</span>`).join('') + (G.bails ? `<span class="skChip bail">bails ×${G.bails}</span>` : '');
    const lv = skills ? skills.progress('agility') : { L: 1, toNext: 0 }; const up = res && res.after > res.before;
    el.res.innerHTML = `<h3>${title}</h3><div class="skRow">⭐ Score<span class="v">${G.score}</span></div><div class="skRow">✅ Tricks landed<span class="v">${landed}</span></div><div class="skRow">🩹 Bails<span class="v">${G.bails}</span></div>${G.best ? `<div class="skRow">🏆 Best trick<span class="v">${esc(G.bestLabel)} · ${G.best}</span></div>` : ''}
      ${chips ? `<div class="skChips">${chips}</div>` : ''}<div class="skXpLine">+<b>${G.result.gain}</b> Agility XP</div><div class="skSub">${up ? `🎉 level up! Agility ${res.before} → ${res.after}` : `Agility level ${lv.L}${lv.next ? ` · ${Math.round(lv.toNext)} xp to next` : ''}`}</div>
      <div class="skRes2"><button class="skGo" id="skAgain">🛹 Skate again</button><button class="skGo alt" id="skDone">Done</button></div>`;
    call(landed >= 3 ? 'run complete!' : 'time!', landed >= 3 ? 'great' : 'info', '', 1.6); sfx(landed ? 'ping' : 'tink'); mochi.hop?.(0.5);
    say(landed >= 6 ? 'i am the ramp king' : landed >= 3 ? 'did you see that?!' : landed ? 'getting the hang of it' : 'my feathers are dizzy', 3);
    setPhase();
  }
  function land() { /* back on the coping, rolling down */
    const A = G.air; const s = A.side; const air = A.peak; G.air = null; G.u = s * LH; G.v = -s * Math.max(0.2, Math.abs(A.vy)) * PHYS.landKeep; G.pumpLock = false; G.bestAir = Math.max(G.bestAir, air);
    const tr = G.trick; G.trick = null; G.queued = null;
    if (tr && (tr.holding || offLevel(tr.ang) > LEVEL_TOL)) { bailNow(tr); return; }
    let pts, label, counted = false;
    if (tr) { const r = trickScore(tr.kind, tr.ang, air); pts = r.pts; label = r.label; counted = tr.kind === 'ollie' || r.turns > 0; }
    else { pts = Math.round(air * 60); label = 'air'; }
    G.score += pts; if (counted) { G.landed.push({ label, pts }); if (pts > G.best) { G.best = pts; G.bestLabel = label; } }
    const p = surf(G.u); for (let i = 0; i < (counted ? 7 : 3); i++) puff('star', p.x - s * 0.15, p.h + 0.2);
    if (counted) { call('STUCK IT!', pts >= 600 ? 'great' : 'good', `${label} +${pts}`, 1.5); sfx('ping'); mochi.flap?.(0.6); if (pts >= 600 || Math.random() < 0.3) say(pick1(['stuck it!', 'clean!', 'yesss', 'smooth']), 1.8); }
    else { call(`+${pts}`, 'info', label === 'air' ? 'air · try a trick next time' : `${label} · no full turn`, 1.0); sfx('tink'); }
  }
  function bailNow(tr) {
    G.bails++; const s = Math.sign(G.u) || 1; G.bail = { t: 0, side: s, from: G.u, boardSpin: tr?.ang || 0, kind: tr?.kind };
    G.phase = 'bail'; call('BAIL!', 'bad', tr?.holding ? 'still spinning when you landed' : 'landed crooked · let go in the green', 1.6); sfx('thunk'); say(pick1(['oof!', 'ow ow ow', 'my tail feathers!', 'i meant to do that']), 2);
    const p = surf(G.u); for (let i = 0; i < 5; i++) puff('dust', p.x, p.h + 0.1);
  }
  function endBail() { G.phase = 'ride'; G.bail = null; resetRide(); setEnergyAt(0, PHYS.g * 0.95, -G_lastSide()); G.pumpLock = false; call('back on the board', 'info', '', 0.9); }
  let lastSide = 1; const G_lastSide = () => lastSide;

  /* ── rider pose (ramp-local) ── */
  const R = { x: 0, y: 0, tilt: 0, spin: 0, flip: 0, tuck: 0, off: false, mx: 0, my: 0, mtilt: 0, mroll: 0, bx: 0, by: 0, btilt: 0, bflipZ: 0 };
  function computePose() {
    let x, y, tilt; const n = (a) => [-Math.sin(a), Math.cos(a)];
    if (G.air) { const A = G.air; const p = Math.min(1, Math.max(0, A.y / Math.max(0.01, A.peak))); const up = Math.sin(Math.PI / 2 * p); x = A.side * (RAMP.FL + RAMP.R - AIR_IN * up); y = RAMP.R + A.y * AIR_VIS; tilt = A.side * (Math.PI / 2) * (1 - up); }
    else { const s = surf(G.u); x = s.x; y = s.h; tilt = s.a; }
    const [nx, ny] = n(tilt);
    R.bx = x + nx * BOARD_UP; R.by = y + ny * BOARD_UP; R.btilt = tilt;
    const vis = Math.sign(tilt) * Math.min(Math.abs(tilt) * 0.6, 0.75); const [mx, my] = n(tilt); /* feet stay on the deck (board normal) but he leans less than the board, so a steep wall never lays him on his side */
    R.mx = x + mx * (BOARD_UP + FEET_UP); R.my = y + my * (BOARD_UP + FEET_UP); R.mtilt = vis; R.spin = 0; R.flip = 0; R.tuck = 0; R.mroll = 0; R.off = false;
    if (G.trick) { if (G.trick.kind === 'kickflip') R.flip = G.trick.ang; else if (G.trick.kind === 'grab') { R.spin = G.trick.ang; R.tuck = 1; } else if (G.trick.kind === 'ollie') { const k = Math.min(1, (G.t - G.trick.t0) / 0.35); R.flip = 0; R.olliePitch = Math.sin(k * Math.PI) * 0.45; } }
    if (G.phase === 'ready') { /* standing on the left deck, tail on the coping, ready to drop in */
      const dx = -(RAMP.FL + RAMP.R + 0.08); R.mx = dx; R.my = RAMP.DECK; R.mtilt = 0; R.bx = dx + 0.12; R.by = RAMP.DECK + 0.05; R.btilt = -0.32; }
    if (G.phase === 'result') { /* hops off on the flat, board parked beside him */
      R.mx = -0.15; R.my = 0; R.mtilt = 0; R.bx = 0.42; R.by = 0.06; R.btilt = 0; }
    if (G.bail) { /* tumble: Mochi slides/rolls to the flat, the board skitters off upside-down */
      const b = G.bail, k = Math.min(1, b.t / 1.1), e = 1 - Math.pow(1 - k, 2); const s0 = surf(b.from), s1 = surf(-b.side * 0.25);
      R.mx = s0.x + (s1.x - s0.x) * e + b.side * 0.0; R.my = (s0.h + (s1.h - s0.h) * e) + 0.05 + Math.sin(k * Math.PI) * 0.25; R.mtilt = 0; R.mroll = -b.side * e * Math.PI * 2.5; R.my += 0.26 * Math.abs(Math.sin(R.mroll)); R.off = true; /* one roll, ends sprawled on his side facing the camera */
      const s2 = surf(b.side * 0.5 + (-b.side) * 1.4 * e); R.bx = s2.x; R.by = s2.h + 0.06 + Math.sin(k * Math.PI) * 0.35; R.btilt = s2.a; R.bflipZ = Math.PI * Math.min(1, k * 1.4);
    } else R.bflipZ = 0;
  }
  /* applied by main.js after it sets heading/y: puts Mochi on the board in world space */
  const _p = new THREE.Vector3(); const camYaw = () => RAMP.ROT; /* Mochi faces the camera side of the ramp (+z local) */
  function pose() {
    if (!G.on) return; computePose(); const r = mochi.root;
    _p.set(R.mx, R.my, LANE); frame.localToWorld(_p); r.position.copy(_p);
    r.rotation.order = 'YXZ'; r.rotation.set(0, camYaw() + R.spin, R.mtilt + R.mroll);
    if (mochi.pose) mochi.pose.sway = 0; if ((G.phase === 'ride' || G.phase === 'bail') && mochi.anim && mochi.anim.hop >= 0) mochi.anim.hop = -1; /* a leftover body-hop would lift his feet off the deck */
    board.position.set(R.bx, R.by, LANE); board.rotation.set(0, R.spin, R.btilt + (R.olliePitch || 0) * (G.trick?.kind === 'ollie' ? 1 : 0)); flipper.rotation.set(R.flip, 0, 0);
    if (G.bail) { board.rotation.set(R.bflipZ, 0, R.btilt); flipper.rotation.set(0, 0, 0); }
    const dz = G.bail ? Math.min(1, Math.max(0, (G.bail.t - 0.7) / 0.3)) : 0; /* head of a Mochi lying on his side is off to one side */
    dizzy.forEach((sp, i) => { sp.visible = dz > 0; if (!dz) return; const a = G.t * 4 + i * 2.094; const hx = R.mx + G.bail.side * 0.5, hy = R.my + 0.3; sp.position.set(hx + Math.cos(a) * 0.28, hy + Math.sin(a) * 0.08 + 0.05, LANE + Math.sin(a) * 0.28); sp.material.opacity = dz; });
    if (G.trick?.kind !== 'ollie') R.olliePitch = 0;
  }

  /* ── camera: side-on to the half-pipe; on a tall phone it gets closer and follows Mochi left/right ── */
  const _cp = new THREE.Vector3(), _ct = new THREE.Vector3();
  function camGoal() {
    const tall = innerHeight > innerWidth;
    if (tall) { const cx = THREE.MathUtils.clamp(R.mx * 0.5, -0.85, 0.85); _cp.set(cx, 2.25, LANE + 5.8); _ct.set(cx, 1.38, LANE); }
    else { _cp.set(0, 2.5, LANE + 6.9); _ct.set(0, 1.25, LANE); }
    if (G.phase === 'ready' || G.phase === 'result') { _ct.y -= tall ? 0.85 : 0.35; _cp.y -= tall ? 0.6 : 0.2; } /* the card covers the bottom: lift the ramp into view */
    frame.localToWorld(_cp); frame.localToWorld(_ct);
  }
  function snapCam() { computePose(); camGoal(); camera.position.copy(_cp); controls.target.copy(_ct); camera.lookAt(_ct); }

  /* ── enter / leave ── */
  let saved = null, btn = null;
  function start() {
    if (G.on || document.body.classList.contains('chopping') || document.body.classList.contains('mining')) return; hideWalkup(); G.on = true; document.body.classList.add('skating'); hud.hidden = false; rig.visible = true; btn?.classList.add('on');
    try { if (life?.current) life.cancel(); } catch { /* keep going */ }
    saved = { pos: camera.position.clone(), tgt: controls.target.clone(), en: controls.enabled, auto: controls.autoRotate, order: mochi.root.rotation.order, scale: mochi.root.scale.x }; mochi.root.scale.setScalar(saved.scale * RIDE_SCALE);
    controls.autoRotate = false; controls.enabled = false; onEnter();
    const pk = findParked(); if (pk) pk.visible = false;
    G.t = 0; G.frozen = false; toReady(); snapCam(); mochi.hop?.(0.4); say(pick1(['ramp time!', 'let me borrow that board', 'gnarly']), 2.6);
  }
  function stop() {
    if (!G.on) return; G.on = false; G.phase = 'off'; G.result = null; hud.hidden = true; rig.visible = false; document.body.classList.remove('skating'); btn?.classList.remove('on'); for (const p of puffs) { p.life = 0; p.sp.visible = false; }
    const pk = findParked(); if (pk) pk.visible = true; dizzy.forEach((d) => { d.visible = false; });
    const r = mochi.root; r.rotation.set(0, r.rotation.y, 0); r.rotation.order = saved?.order || 'XYZ'; r.scale.setScalar(saved?.scale || 1); if (mochi.pose) mochi.pose.sway = 0;
    const sp = surf(0); _p.set(0.2, sp.h, 0.9); frame.localToWorld(_p); r.position.x = _p.x; r.position.z = _p.z; /* hop off onto the flat, in front of the sign */
    if (saved) { controls.enabled = saved.en; controls.autoRotate = saved.auto; camera.position.copy(saved.pos); controls.target.copy(saved.tgt); controls.update(); saved = null; }
    onExit();
  }

  /* toolbar button: right after the cook button (fish, cook, skate) */
  { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'skateBtn'; btn.title = 'skate the half-pipe'; btn.innerHTML = '🛹<span class="fl"> skate</span>'; btn.setAttribute('aria-label', 'skate ramp game'); btn.addEventListener('click', (e) => { e.currentTarget.blur(); G.on ? stop() : start(); });
    const after = document.getElementById('cookBtn') || document.getElementById('fishBtn'); tools.insertBefore(btn, after ? after.nextSibling : tools.firstChild); } }

  /* walk-up prompt (same pattern as "🔥 cook here?") */
  const walkBtn = document.createElement('button'); walkBtn.id = 'skateWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true;
  walkBtn.innerHTML = `<span class="wt">🛹 skate here?</span><small>${coarse ? 'tap to ride the half-pipe' : 'click or press K to skate'}</small>`; walkBtn.setAttribute('aria-label', 'start the skate ramp game');
  (document.getElementById('app') || document.body).appendChild(walkBtn);
  let walkNear = false, walkWas = false;
  const hideWalkup = () => { walkNear = false; walkBtn.hidden = true; };
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); if (!G.on) start(); });
  function updateWalkup() {
    if (!walk?.on || G.on) { hideWalkup(); walkWas = false; return; }
    const p = walk.pos || camera.position; walkNear = Math.hypot(p.x - RP.x, p.z - RP.z) < 4.2; walkBtn.hidden = !walkNear;
    if (walkNear && !walkWas && walk.pitch > -0.1) walk.pitch = -0.15;
    walkWas = walkNear;
  }

  /* ── per-frame ── */
  function step(dt) {
    if (G.phase === 'bail') { G.bail.t += dt; G.left -= dt; if (G.bail.t > 1.6) { if (G.left <= 0) finish(); else endBail(); } return; }
    if (G.phase !== 'ride') return;
    G.left -= dt;
    if (G.air) {
      const A = G.air; A.vy -= PHYS.g * dt; A.y += A.vy * dt; A.t += dt;
      const tr = G.trick; if (tr) { if (tr.holding) tr.ang += TRICKS[tr.kind].rate * dt; else if (tr.snap != null) { const d = tr.snap - tr.ang; tr.ang += Math.sign(d) * Math.min(Math.abs(d), dt * 6); if (Math.abs(d) < 1e-3) tr.snap = null; } }
      if (A.y <= 0 && A.vy < 0) land();
    } else {
      const s = surf(G.u); const vPrev = G.v;
      G.v += -PHYS.g * Math.sin(s.a) * dt; G.v *= 1 - PHYS.fric * dt; G.u += G.v * dt;
      if (Math.sign(vPrev) !== Math.sign(G.v) && vPrev !== 0) G.pumpLock = false; /* turned around below the lip */
      if (Math.sign(G.u) !== Math.sign(G.u - G.v * dt)) { /* crossed the middle */ }
      if (Math.abs(G.u) >= LH) { /* off the lip: straight up */
        const side = Math.sign(G.u); lastSide = side; const vy = Math.min(Math.abs(G.v), Math.sqrt(2 * PHYS.g * PHYS.airMax)); G.u = side * LH;
        G.air = { side, y: 0, vy, peak: (vy * vy) / (2 * PHYS.g), t: 0 }; G.pumpLock = false;
        if (G.queued) { const k = G.queued; G.queued = null; startTrick(k); }
      }
    }
    if (G.air) G.air.peak = Math.max(G.air.peak, G.air.y);
    if (G.left <= 0 && !G.air) finish();
  }
  function update(dt, t) {
    if (!G.on) { updateWalkup(); return; }
    hideWalkup(); dt = Math.min(dt, 0.1);
    if (!G.frozen) { G.t += dt; const sub = Math.ceil(dt / 0.02); for (let i = 0; i < sub; i++) step(dt / sub); }
    computePose(); camGoal(); const k = Math.min(1, dt * 4); camera.position.lerp(_cp, k); controls.target.lerp(_ct, k); camera.lookAt(controls.target);
    G.face = null;
    /* HUD */
    if (G.call && G.t > G.call.until && G.phase !== 'result') { G.call = null; el.call.hidden = true; }
    const ride = G.phase === 'ride';
    const q = ride && !G.air ? pumpQuality(G.u, G.v) : 'off'; const go = q === 'perfect' && !G.pumpLock; el.pump.classList.toggle('go', go); const cue = G.air ? '✈ air!' : go ? '⬇ PUMP NOW' : '⬇ Pump'; if (el.cue.textContent !== cue) el.cue.textContent = cue;
    el.pumpCue.hidden = !go; el.pumpCue.classList.toggle('go', go);
    if (ride && !el.hint.hidden && (G.t - G.rideT > 7 || G.landed.length)) hint(''); /* the how-to line clears once the run is going */
    el.spd.style.width = Math.round(Math.min(1, (G.air ? PHYS.g * (RAMP.R + G.air.y) + 0.5 * G.air.vy * G.air.vy : energy()) / E_MAX) * 100) + '%';
    const tr = G.trick; el.dial.hidden = !(tr && tr.kind !== 'ollie' && G.air);
    if (!el.dial.hidden) { const deg = (tr.ang * 180 / Math.PI); el.nd.style.transform = `rotate(${deg % 360}deg)`; const ok = offLevel(tr.ang) <= LEVEL_TOL; el.dial.classList.toggle('ok', ok); el.dial.classList.toggle('bad', !ok && !tr.holding); const n = turnsOf(tr.ang); el.dl.textContent = tr.holding ? (ok ? 'LET GO!' : (n ? `${n * 360}°…` : 'spinning…')) : ok ? (n ? `${n * 360}° · level ✓` : 'level ✓') : 'crooked!'; }
    hudStats();
    stepPuffs(G.frozen ? 0 : dt);
  }

  return {
    get on() { return G.on; }, get phase() { return G.phase; }, get y() { return null; }, get face() { return G.face; }, get state() { return G; }, get walkupOn() { return !walkBtn.hidden; },
    start, stop, update, pose, pump, press, release, frame, RP, LH,
    debug: {
      freeze: (v = true) => { G.frozen = v; }, drop: dropIn, finish,
      advance: (sec) => { const n = Math.round(sec / 0.02); for (let i = 0; i < n; i++) { G.t += 0.02; step(0.02); } },
      /* run the sim until fn(G) is true (max sec) */
      until: (fn, max = 20) => { for (let i = 0; i < max / 0.02; i++) { if (fn(G)) return true; G.t += 0.02; step(0.02); } return fn(G); },
      autoPump: (max = 10) => { for (let i = 0; i < max / 0.02; i++) { if (G.phase === 'ride' && !G.air && !G.pumpLock && pumpQuality(G.u, G.v) === 'perfect' && surf(G.u).phi < 0.6) pump(); if (G.air) return true; G.t += 0.02; step(0.02); } return false; },
      setLeft: (s) => { G.left = s; }, q: () => pumpQuality(G.u, G.v), snap: () => snapCam(),
    },
  };
}

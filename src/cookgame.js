// 🔥 Campfire cooking mini-game (cute + PG). Skewer fish + veggies over the fire, flip before a side burns, pull it off when it is done.
// Doneness is tracked per SIDE of every item: raw -> cooking -> perfect -> burnt. An item is perfect when BOTH sides are in the sweet spot.
// Cooking XP goes through the shared RuneScape-style skills system (skills.grant). Nothing touches the inventory or the brain.
import * as THREE from 'three';
import { act } from './meta.js';
import { topH } from './layout.js';
import { loadPantry, savePantry } from './forage.js';

/* ── doneness model ── */
export const D = { RAW: 0.45, PERFECT: 0.8, BURN: 1.15, CRISP: 1.55 }; /* per-side thresholds (1.0 = golden centre of the sweet spot) */
const BASE_RATE = 0.22; /* doneness per second on the side facing the flames, rate 1.0, heat 1.0 (~4s to golden) */
const SIDE_IDLE = 0.1; /* the side that faces away still warms a little */
const MAX_SLOTS = 3;
const CKEY = 'mochi.cookpick.v1';

/* pantry. xp = base Cooking XP for a perfect one, lvl = Cooking level to unlock. rate is unused: everything on one stick cooks at the same speed */
export const PANTRY = [
  { id: 'trout', name: 'trout', emoji: '🐟', kind: 'fish', rate: 0.95, xp: 30, lvl: 1, raw: 0xf6d2c4, cooked: 0xd89a45, shape: 'fish', size: 1 },
  { id: 'carrot', name: 'carrot', emoji: '🥕', kind: 'veg', rate: 0.8, xp: 24, lvl: 1, raw: 0xff9a35, cooked: 0xb35512, shape: 'carrot' },
  { id: 'potato', name: 'potato', emoji: '🥔', kind: 'veg', rate: 0.6, xp: 28, lvl: 1, raw: 0xeddcae, cooked: 0xc8872f, shape: 'potato' },
  { id: 'kale', name: 'kale', emoji: '🥬', kind: 'veg', rate: 1.45, xp: 26, lvl: 1, raw: 0x5cbf46, cooked: 0xb3a52e, shape: 'kale' },
  { id: 'whitefish', name: 'whitefish', emoji: '🐠', kind: 'fish', rate: 1.0, xp: 34, lvl: 3, raw: 0xf1e4da, cooked: 0xd9a258, shape: 'fish', size: 1.05 },
  { id: 'mushroom', name: 'mushroom', emoji: '🍄', kind: 'veg', rate: 1.1, xp: 36, lvl: 6, raw: 0xf1e8da, cooked: 0xb27b44, shape: 'mushroom' },
  { id: 'pumpkin', name: 'pumpkin', emoji: '🎃', kind: 'veg', rate: 0.7, xp: 42, lvl: 12, raw: 0xf8b44c, cooked: 0xc45f1a, shape: 'chunk' },
  { id: 'bull', name: 'bull trout', emoji: '🐡', kind: 'fish', rate: 0.55, xp: 70, lvl: 20, raw: 0xf1c6b4, cooked: 0xc98c4c, shape: 'fish', size: 1.3 },
  // 🧺 wild picks: only cookable while you have some foraged in the pantry (forage.js → mochi.pantry.v1); used up when you pull the skewer
  { id: 'rosehips', name: 'rose hips', emoji: '🌹', kind: 'veg', rate: 1.3, xp: 30, lvl: 1, raw: 0xd0402a, cooked: 0x7a2412, shape: 'berries', wild: true },
  { id: 'strawberry', name: 'wild strawberry', emoji: '🍓', kind: 'veg', rate: 1.4, xp: 28, lvl: 1, raw: 0xe8384a, cooked: 0x8a1e22, shape: 'berries', wild: true },
  { id: 'juniper', name: 'juniper berries', emoji: '🫐', kind: 'veg', rate: 1.35, xp: 34, lvl: 1, raw: 0x6f86b8, cooked: 0x34405e, shape: 'berries', wild: true },
  { id: 'asparagus', name: 'wild asparagus', emoji: '🌱', kind: 'veg', rate: 1.2, xp: 40, lvl: 1, raw: 0x86b850, cooked: 0x6b7a26, shape: 'spear', wild: true },
  { id: 'huckleberry', name: 'huckleberries', emoji: '🫐', kind: 'veg', rate: 1.4, xp: 50, lvl: 1, raw: 0x4a3488, cooked: 0x24183e, shape: 'berries', wild: true },
  { id: 'pinenuts', name: 'pine nuts', emoji: '🌰', kind: 'veg', rate: 1.6, xp: 52, lvl: 1, raw: 0xe6cfa0, cooked: 0x9a6a30, shape: 'berries', wild: true },
  { id: 'morel', name: 'morels', emoji: '🍄', kind: 'veg', rate: 1.05, xp: 66, lvl: 1, raw: 0xb39468, cooked: 0x6a4a28, shape: 'mushroom', wild: true },
  { id: 'chokecherry', name: 'chokecherries', emoji: '🍒', kind: 'veg', rate: 1.35, xp: 72, lvl: 1, raw: 0x6a1426, cooked: 0x2e0a12, shape: 'berries', wild: true },
  // 🌾 farm harvests (farm.js): same pantry, cooked like the wild picks
  { id: 'farmpotato', name: 'farm potatoes', emoji: '🥔', kind: 'veg', rate: 0.9, xp: 34, lvl: 1, raw: 0xc9a46a, cooked: 0x8a5a24, shape: 'potato', wild: true },
  { id: 'farmcarrot', name: 'farm carrots', emoji: '🥕', kind: 'veg', rate: 1.1, xp: 30, lvl: 1, raw: 0xf08a24, cooked: 0xb85a14, shape: 'carrot', wild: true },
  { id: 'farmpeas', name: 'snap peas', emoji: '🫛', kind: 'veg', rate: 1.3, xp: 26, lvl: 1, raw: 0x7cc050, cooked: 0x4a7a28, shape: 'berries', wild: true },
  { id: 'farmcorn', name: 'sweet corn', emoji: '🌽', kind: 'veg', rate: 0.8, xp: 40, lvl: 1, raw: 0xf5d142, cooked: 0xc08a14, shape: 'chunk', wild: true },
  { id: 'farmpumpkin', name: 'farm pumpkin', emoji: '🎃', kind: 'veg', rate: 0.7, xp: 46, lvl: 1, raw: 0xf8b44c, cooked: 0xc45f1a, shape: 'chunk', wild: true },
  { id: 'farmberry', name: 'garden strawberries', emoji: '🍓', kind: 'veg', rate: 1.4, xp: 30, lvl: 1, raw: 0xe8384a, cooked: 0x8a1e22, shape: 'berries', wild: true },
  { id: 'farmcherry', name: 'Flathead cherries', emoji: '🍒', kind: 'veg', rate: 1.3, xp: 60, lvl: 1, raw: 0x8a1230, cooked: 0x3e0a18, shape: 'berries', wild: true },
  { id: 'farmgarlic', name: 'garlic', emoji: '🧄', kind: 'veg', rate: 1.0, xp: 36, lvl: 1, raw: 0xf1e8da, cooked: 0xb88a44, shape: 'chunk', wild: true },
  { id: 'chanterelle', name: 'chanterelles', emoji: '🍄', kind: 'veg', rate: 1.1, xp: 90, lvl: 1, raw: 0xf2b040, cooked: 0xa8641c, shape: 'mushroom', wild: true },
];
const PBY = Object.fromEntries(PANTRY.map((p) => [p.id, p]));
export const XP_FACTOR = { perfect: 1, cooking: 0.4, raw: 0.1, burnt: 0.15 };
export const ALL_PERFECT_BONUS = 0.25;

/* pure helpers (also used by the test harness) */
export function sideState(d, burn = D.BURN) { return d > burn ? 'burnt' : d >= D.PERFECT ? 'perfect' : d >= D.RAW ? 'cooking' : 'raw'; }
export function itemState(s0, s1, burn = D.BURN) {
  const mx = Math.max(s0, s1), mn = Math.min(s0, s1);
  if (mx > burn) return 'burnt'; if (mn >= D.PERFECT) return 'perfect';
  return (s0 + s1) / 2 < D.RAW ? 'raw' : 'cooking';
}
export function xpFor(states, defs) {
  let xp = 0; states.forEach((s, i) => { xp += (defs[i]?.xp || 20) * (XP_FACTOR[s] ?? 0); });
  if (states.length >= 2 && states.every((s) => s === 'perfect')) xp *= 1 + ALL_PERFECT_BONUS;
  return Math.max(1, Math.round(xp));
}
const pick1 = (a) => a[Math.floor(Math.random() * a.length)];
const LABEL = { raw: 'raw', cooking: 'cooking', perfect: 'PERFECT', burnt: 'burnt' };
const COL = { raw: '#9aa4ad', cooking: '#e7a53a', perfect: '#4fbf6a', burnt: '#d4483c' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── food meshes: one geometry per part, vertex colours blend the two sides (local -y = side 0 = faces the flames at angle 0) ── */
const CHAR = new THREE.Color(0x1a110c);
function part(geo, x = 0, y = 0, z = 0) { geo.translate(x, y, z); return geo; }
function foodParts(def) {
  const S = def.size || 1; const sph = (rx, ry, rz, x = 0, y = 0, z = 0) => part(new THREE.SphereGeometry(1, 14, 10).scale(rx, ry, rz), x, y, z);
  switch (def.shape) {
    case 'fish': return [sph(0.13 * S, 0.08 * S, 0.065 * S), part(new THREE.ConeGeometry(0.07 * S, 0.1 * S, 6).rotateZ(-Math.PI / 2).scale(1, 1, 0.5), -0.17 * S)];
    case 'carrot': return [part(new THREE.ConeGeometry(0.06, 0.28, 12).rotateZ(-Math.PI / 2), 0.0)];
    case 'potato': return [sph(0.11, 0.085, 0.08)];
    case 'kale': return [sph(0.045, 0.1, 0.08, -0.075, 0.0, 0.0), sph(0.045, 0.09, 0.075, 0.0, 0.01, 0.01), sph(0.045, 0.1, 0.08, 0.075, -0.005, -0.01)];
    case 'berries': return [sph(0.05, 0.05, 0.05, -0.07, 0, 0), sph(0.055, 0.055, 0.055, 0, 0.015, 0.01), sph(0.05, 0.05, 0.05, 0.07, -0.005, -0.01), sph(0.045, 0.045, 0.045, 0.035, 0.05, 0.03)];
    case 'spear': return [part(new THREE.CylinderGeometry(0.03, 0.035, 0.3, 8).rotateZ(-Math.PI / 2), 0), part(new THREE.ConeGeometry(0.04, 0.07, 8).rotateZ(-Math.PI / 2), 0.18)];
    case 'mushroom': return [sph(0.1, 0.07, 0.1, 0, 0.02), sph(0.045, 0.06, 0.045, 0, -0.07)];
    default: return [part(new THREE.BoxGeometry(0.15, 0.1, 0.11, 3, 3, 3), 0, 0, 0)];
  }
}
const FOOD_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x24160a, emissiveIntensity: 0.55 }); /* lit so the models read as round 3D food; a little emissive keeps the shaded side from going black */
function makeFood(def) {
  const g = new THREE.Group(); const meshes = []; const parts = foodParts(def);
  for (const geo of parts) {
    geo.computeBoundingBox(); const n = geo.attributes.position.count; geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.Mesh(geo, FOOD_MAT); m.castShadow = false; g.add(m); meshes.push(m);
  }
  if (def.kind === 'fish') { /* tiny eye (not recoloured) */
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.014 * (def.size || 1), 8, 6), new THREE.MeshStandardMaterial({ color: 0x111111 })); e.position.set(0.085 * (def.size || 1), 0.025, 0.055 * (def.size || 1)); g.add(e);
  }
  g.userData.meshes = meshes; g.userData.def = def; return g;
}
const _c = new THREE.Color(), _a = new THREE.Color(), _b = new THREE.Color(), _t = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function sideColor(def, d, out) { /* raw -> golden (perfect zone) -> dark brown -> charred black */
  out.set(def.raw).lerp(_t.set(def.cooked), smooth(0.08, 0.85, d));
  if (d > 0.9) out.lerp(_t.set(def.cooked).multiplyScalar(0.5), smooth(0.9, 1.2, d));
  if (d > 1.1) out.lerp(CHAR, smooth(1.1, 1.45, d)); return out;
}
function paintFood(food, s0, s1) {
  const def = food.userData.def; sideColor(def, s0, _a); const c0 = _a.clone(); sideColor(def, s1, _b); const c1 = _b.clone(); /* c0 under (local -y), c1 over (+y) */
  const bk = smooth(1.12, 1.42, Math.max(s0, s1)) * 0.95;
  for (const m of food.userData.meshes) {
    const pos = m.geometry.attributes.position, col = m.geometry.attributes.color; const bb = m.geometry.boundingBox; const h = Math.max(0.02, (bb.max.y - bb.min.y) / 2), cy = (bb.max.y + bb.min.y) / 2;
    for (let i = 0; i < pos.count; i++) { const t = smooth(-1.4, 1.4, (pos.getY(i) - cy) / h); _c.copy(c0).lerp(c1, t); if (bk > 0) _c.lerp(CHAR, bk); col.setXYZ(i, _c.r, _c.g, _c.b); }
    col.needsUpdate = true;
  }
}

function softTex(inner, outer) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createCookGame({ scene, camera, controls, dom, mochi, life, ZONES, music, walk = null, skills = null, say = () => {}, onEnter = () => {}, onExit = () => {}, coarse = false }) {
  const Z = ZONES.find((z) => z.id === 'campfire'); const FIRE = { x: Z.pos[0], z: Z.pos[1] }; const fy = () => topH(FIRE.x, FIRE.z);
  const sfx = (k) => { try { music?.sfx?.(k); } catch { /* audio is optional */ } };
  const M = () => mochi.root.position;
  const G = { on: false, phase: 'off', slots: [], items: [], ang: 0, angT: 0, t: 0, heat: 1, lift: 0, result: null, face: null, flips: 0, fresh: true, started: 0 };
  try { const s = JSON.parse(localStorage.getItem(CKEY) || 'null'); G.slots = Array.isArray(s) ? s.filter((id) => PBY[id]).slice(0, MAX_SLOTS) : []; } catch { /* default below */ }
  if (!G.slots.length) G.slots = ['trout', 'carrot', 'kale'];
  const lvl = () => (skills ? skills.level('cooking') : 1);
  const burnAt = () => D.BURN + Math.min(0.12, lvl() * 0.0012 + (skills?.speed ? skills.speed('cooking') * 0.4 : 0)); /* a seasoned cook gets a slightly wider sweet spot */
  const stock = (p) => (p.wild ? (loadPantry()[p.id] || 0) - G.slots.filter((s) => s === p.id).length : Infinity);
  const unlocked = (p) => lvl() >= p.lvl && stock(p) > 0;

  /* ── 3D rig: forked stakes + skewer + halo flames. rig.rotation.y puts the skewer across the camera's view ── */
  const rig = new THREE.Group(); rig.visible = false; scene.add(rig);
  const holder = new THREE.Group(); holder.position.z = 0.3; rig.add(holder); /* skewer sits toward the player, out of the brightest flames */
  const stick = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.9 }), wood = new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.8 });
  const SPAN = 0.72; /* stake x */
  for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.95, 6), stick); st.position.set(s * SPAN, 0.42, 0); holder.add(st); const f = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 5), stick); f.position.set(s * SPAN - s * 0.045, 0.93, 0); f.rotation.z = s * 0.5; holder.add(f); const f2 = f.clone(); f2.position.x = s * SPAN + s * 0.045; f2.rotation.z = -s * 0.5; holder.add(f2); }
  const skewerY = 0.9; const sk = new THREE.Group(); sk.position.y = skewerY; holder.add(sk); /* sk.rotation.x spins the skewer */
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.72, 6).rotateZ(Math.PI / 2), wood); sk.add(rod);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 6).rotateZ(-Math.PI / 2), wood); tip.position.x = 0.89; sk.add(tip);
  const foods = new THREE.Group(); sk.add(foods);
  const PIPTEX = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#2a160c'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 23, 0, 7); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const pips = []; /* a little status dot floating over each item: grey raw / amber cooking / green perfect / red burnt */
  const PIPC = { raw: 0xaab3bb, cooking: 0xf0a52e, perfect: 0x3fcf62, burnt: 0xe0463a };
  /* ── particles: sizzle steam, burnt smoke, perfect sparkles ── */
  const TEX = { steam: softTex('rgba(255,255,255,.75)', 'rgba(255,255,255,0)'), smoke: softTex('rgba(40,36,34,.85)', 'rgba(40,36,34,0)'), star: softTex('rgba(255,235,150,1)', 'rgba(255,200,60,0)') };
  const puffs = []; for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.steam, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; sp.renderOrder = 6; scene.add(sp); puffs.push({ sp, life: 0, max: 1, vy: 0, vx: 0, s0: 0.2, s1: 0.5 }); }
  function puff(kind, x, y, z) {
    const p = puffs.find((q) => q.life <= 0); if (!p) return; const m = p.sp.material; m.map = TEX[kind]; m.opacity = 0; m.needsUpdate = true;
    p.life = p.max = kind === 'star' ? 0.7 : kind === 'smoke' ? 1.8 : 1.2; p.vy = kind === 'star' ? 0.5 : 0.45; p.vx = (Math.random() - 0.5) * 0.15; p.s0 = kind === 'star' ? 0.16 : 0.18; p.s1 = kind === 'smoke' ? 0.75 : kind === 'star' ? 0.3 : 0.45; p.kind = kind; p.sp.position.set(x, y, z); p.sp.visible = true;
  }
  function stepPuffs(dt) { for (const p of puffs) { if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) { p.sp.visible = false; continue; } const k = 1 - p.life / p.max; p.sp.position.y += p.vy * dt; p.sp.position.x += p.vx * dt; p.sp.scale.setScalar(p.s0 + (p.s1 - p.s0) * k); p.sp.material.opacity = Math.sin(Math.min(1, k * 1.2) * Math.PI) * (p.kind === 'smoke' ? 0.75 : p.kind === 'star' ? 0.7 : 0.4); } }
  const foodWorld = (i) => { const v = new THREE.Vector3(foodX(i, G.items.length), 0, 0); sk.localToWorld(v); return v; };
  const foodX = (i, n) => (n === 1 ? 0 : (i - (n - 1) / 2) * (n === 2 ? 0.58 : 0.46));

  /* ── DOM ── */
  const css = document.createElement('style'); css.textContent = `
  body.cooking #ui > :not(#cookHud):not(#bubble) { display: none !important; }
  body.cooking .tools, body.cooking #fishWalkup, body.cooking #cookWalkup, body.cooking #eprompt { display: none !important; }
  #cookBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  @media (max-width: 640px) { #cookBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 100px); padding: 10px 14px; font-size: 15px; } }
  #cookWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; pointer-events: auto; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#f08a3a, #d4552a); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(80,30,10,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; animation: ckWalkPulse 1.6s ease-in-out infinite; }
  #cookWalkup .wt, #cookWalkup small { white-space: nowrap; }
  #cookWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; }
  #cookWalkup:active { transform: translateX(-50%) scale(.97); }
  #cookWalkup[hidden] { display: none !important; }
  @keyframes ckWalkPulse { 50% { box-shadow: 0 8px 22px rgba(80,30,10,.4), 0 0 0 6px #ffffff55; } }
  @media (max-width: 640px) { #cookWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; } #cookWalkup small { font-size: 13px; } }
  body.touchwalk #cookWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; }
  #cookHud { position: fixed; inset: 0; pointer-events: none; z-index: 30; font: 700 13px var(--font, system-ui), system-ui, sans-serif; color: #2a1a10; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  #cookHud[hidden] { display: none !important; }
  #cookHud button { font: inherit; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
  #ckTop { position: absolute; left: 10px; right: 10px; top: calc(10px + env(safe-area-inset-top)); display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .ckPill { background: #fff8ec; border: 2px solid #fff; border-radius: 16px; padding: 6px 12px; box-shadow: 0 4px 14px rgba(40,20,10,.25); display: flex; gap: 8px; align-items: center; }
  .ckPill b { font-size: 14px; } @media (max-width: 640px) { .ckT { display: none; } } .ckXp { width: 70px; height: 7px; border-radius: 5px; background: #e6d8c0; overflow: hidden; } .ckXp i { display: block; height: 100%; background: #e8923a; }
  #ckExit { width: 40px; height: 40px; border-radius: 50%; border: 2px solid #fff; background: #fff8ec; font-size: 18px; box-shadow: 0 4px 14px rgba(40,20,10,.25); }
  #ckHint { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(224px + env(safe-area-inset-bottom)); background: #2a1a10cc; color: #fff8ec; border-radius: 14px; padding: 6px 14px; font-size: 13px; text-align: center; max-width: 92vw; }
  #ckHint[hidden], #ckCards[hidden], #ckBtns[hidden], #ckPick[hidden], #ckRes[hidden] { display: none !important; }
  #ckCards { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(96px + env(safe-area-inset-bottom)); display: flex; gap: 8px; }
  .ckCard { width: 124px; background: #fff8ecf2; border: 2px solid #fff; border-radius: 16px; padding: 7px 8px 8px; box-shadow: 0 6px 16px rgba(40,20,10,.28); text-align: center; }
  .ckCard .em { font-size: 24px; line-height: 1; } .ckCard .nm { font-size: 11px; opacity: .7; }
  .ckCard .st { display: inline-block; margin-top: 3px; padding: 2px 9px; border-radius: 10px; color: #fff; font-size: 12px; letter-spacing: .3px; }
  .ckBar { position: relative; height: 10px; margin: 6px 0 2px; border-radius: 6px; background: linear-gradient(90deg, #aab3bb 0 30%, #e7a53a 30% 52%, #4fbf6a 52% 74%, #d4483c 74% 100%); }
  .ckBar .dot { position: absolute; top: -3px; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
  .ckBar .dot.dn { background: #2a1a10; } .ckBar .dot.up { background: #fff8ec; border-color: #2a1a10; }
  .ckLeg { font-size: 9px; opacity: .6; }
  #ckBtns { position: absolute; left: 10px; right: 10px; bottom: calc(14px + env(safe-area-inset-bottom)); display: flex; gap: 10px; justify-content: center; }
  .ckBig { flex: 1; max-width: 230px; min-height: 64px; border: 3px solid #fff8ec; border-radius: 22px; font-size: 21px; font-weight: 800; color: #fff; box-shadow: 0 8px 20px rgba(40,20,10,.35); }
  .ckBig small { display: block; font-size: 11px; font-weight: 700; opacity: .9; } .ckBig:active { transform: scale(.97); }
  #ckFlip { background: linear-gradient(#f0a03a, #d9701f); } #ckPull { background: linear-gradient(#58c876, #2f9a52); }
  #ckPick, #ckRes { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(94vw, 520px); background: #fff8ecf5; border: 3px solid #fff; border-radius: 22px; padding: 12px 14px 14px; box-shadow: 0 10px 30px rgba(40,20,10,.4); pointer-events: auto; }
  #ckPick h3, #ckRes h3 { margin: 0 0 4px; font-size: 18px; } .ckSub { font-size: 12px; opacity: .7; margin-bottom: 8px; }
  .ckSlots { display: flex; gap: 8px; justify-content: center; margin: 4px 0 10px; } .ckSlot { width: 78px; height: 62px; border-radius: 14px; border: 2px dashed #c9b392; background: #f3e8d4; font-size: 28px; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; }
  .ckSlot small { font-size: 10px; opacity: .65; margin-top: 2px; } .ckSlot.full { border-style: solid; border-color: #e8923a; background: #fff2dd; }
  .ckPantry { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin-bottom: 10px; }
  .ckChip { border: 2px solid #e2d3b6; background: #fff; border-radius: 14px; padding: 6px 10px; font-size: 13px; min-height: 40px; } .ckChip[disabled] { opacity: .45; } .ckChip.ckWild { border-color: #a8d48a; background: #f3fbe9; } .ckChip.ckWild b { color: #4e8a32; }
  .ckGo { width: 100%; min-height: 58px; border: 3px solid #fff8ec; border-radius: 20px; background: linear-gradient(#f08a3a, #d4552a); color: #fff; font-size: 20px; font-weight: 800; box-shadow: 0 6px 16px rgba(80,30,10,.35); }
  .ckRow { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid #ead9bd; font-size: 14px; } .ckRow .v { margin-left: auto; padding: 2px 10px; border-radius: 10px; color: #fff; font-size: 12px; }
  .ckXpLine { font-size: 17px; margin: 8px 0 2px; } .ckXpLine b { color: #d4552a; }
  .ckRes2 { display: flex; gap: 8px; margin-top: 10px; } .ckRes2 .ckGo { min-height: 52px; font-size: 17px; } .ckRes2 .ckGo.alt { background: linear-gradient(#8a7a66, #5d5143); }
  @media (max-width: 640px) { .ckCard { width: 31vw; max-width: 126px; padding: 6px 5px 7px; } #ckCards { bottom: calc(92px + env(safe-area-inset-bottom)); gap: 6px; } .ckBig { min-height: 66px; } }
  `; document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'cookHud'; hud.hidden = true; (document.getElementById('ui') || document.body).appendChild(hud);
  hud.innerHTML = `<div id="ckTop"><div class="ckPill">🔥 <b class="ckT">campfire cooking</b> <span id="ckLv"></span><span id="ckHeat" style="font-size:12px;opacity:.75"></span><span class="ckXp"><i id="ckXpBar" style="width:0"></i></span></div><button id="ckExit" aria-label="leave the campfire game" title="leave (Esc)">✕</button></div>
  <div id="ckHint" hidden></div><div id="ckCards" hidden></div>
  <div id="ckBtns" hidden><button class="ckBig" id="ckFlip" aria-label="flip the skewer">🔄 Flip<small>tap anywhere · Space</small></button><button class="ckBig" id="ckPull" aria-label="pull the skewer off the fire">✋ Pull off<small>Enter</small></button></div>
  <div id="ckPick" hidden></div><div id="ckRes" hidden></div>`;
  const $ = (id) => hud.querySelector('#' + id); const el = { lv: $('ckLv'), heat: $('ckHeat'), xp: $('ckXpBar'), hint: $('ckHint'), cards: $('ckCards'), btns: $('ckBtns'), pick: $('ckPick'), res: $('ckRes') };
  const hint = (t) => { el.hint.hidden = !t; if (t && el.hint.textContent !== t) el.hint.textContent = t; };
  function xpBar() { if (!skills) return; const p = skills.progress('cooking'); el.lv.textContent = `Cooking Lv ${p.L}`; el.xp.style.width = Math.round(p.frac * 100) + '%'; }

  /* pick screen */
  function renderPick() {
    const slot = (i) => { const id = G.slots[i]; const p = id && PBY[id]; return `<div class="ckSlot ${p ? 'full' : ''}" data-slot="${i}" role="button" aria-label="${p ? 'remove ' + p.name : 'empty slot'}">${p ? p.emoji + `<small>${esc(p.name)} ✕</small>` : '<small>empty</small>'}</div>`; };
    const chip = (p, i) => { const ok = unlocked(p); if (p.wild) { const pan = loadPantry(); if (!(p.id in pan)) return ''; const n = Math.max(0, stock(p)); return `<button class="ckChip ckWild" data-add="${p.id}" ${ok ? '' : 'disabled'} title="${ok ? 'foraged wild pick' : 'go forage more'}">${p.emoji} ${esc(p.name)} <b>×${n}</b></button>`; } return `<button class="ckChip" data-add="${p.id}" ${ok ? '' : 'disabled'} title="${ok ? '' : 'unlocks at cooking level ' + p.lvl}">${ok ? p.emoji + ' ' + esc(p.name) : '🔒 lvl ' + p.lvl}</button>`; };
    el.pick.innerHTML = `<h3>🔥 Build your skewer</h3><div class="ckSub">Up to 3 on a stick. One flip turns the whole stick, and everything on it cooks at the same speed. Pull off when they are all green.</div>
      <div class="ckSlots">${[0, 1, 2].map(slot).join('')}</div><div class="ckPantry">${PANTRY.map(chip).join('')}</div>${PANTRY.some((p) => p.wild && p.id in loadPantry()) ? '' : '<div class="ckSub" style="margin-top:4px">🧺 forage wild picks round the island (rose hips, huckleberries, morels…) to cook them here</div>'}<button class="ckGo" id="ckGo" ${G.slots.length ? '' : 'disabled'}>🔥 Start cooking</button>`;
  }
  el.pick.addEventListener('click', (e) => {
    const a = e.target.closest('[data-add]'), s = e.target.closest('[data-slot]'), go = e.target.closest('#ckGo');
    if (a) { const p = PBY[a.dataset.add]; if (p && unlocked(p) && G.slots.length < MAX_SLOTS) { G.slots.push(p.id); sfx('click'); } else if (G.slots.length >= MAX_SLOTS) say('the skewer is full. tap one to take it off', 2); }
    else if (s) { const i = +s.dataset.slot; if (G.slots[i]) { G.slots.splice(i, 1); sfx('click'); } }
    else if (go) { if (G.slots.length) startCook(); return; }
    buildItems(); renderPick();
  });
  $('ckExit').addEventListener('click', () => stop());
  $('ckFlip').addEventListener('click', (e) => { e.stopPropagation(); flip(); });
  $('ckPull').addEventListener('click', (e) => { e.stopPropagation(); pull(); });
  el.res.addEventListener('click', (e) => { if (e.target.closest('#ckAgain')) { G.phase = 'pick'; G.lift = 0; buildItems(); setPhase(); } else if (e.target.closest('#ckDone')) stop(); });

  function renderCards() {
    el.cards.innerHTML = G.items.map((it, i) => { const st = itemState(it.s[0], it.s[1], burnAt()); const x = (v) => Math.min(100, (Math.min(v, 1.6) / 1.6) * 100);
      const dn = Math.cos(G.ang) >= 0 ? 0 : 1; /* which side is facing the flames */
      return `<div class="ckCard" data-i="${i}"><div class="em">${it.def.emoji}</div><div class="nm">${esc(it.def.name)}</div><div class="ckBar"><span class="dot dn" style="left:${x(it.s[dn])}%"></span><span class="dot up" style="left:${x(it.s[1 - dn])}%"></span></div><div class="ckLeg">● on the flames  ○ top side</div><div class="st" style="background:${COL[st]}">${LABEL[st]}</div></div>`; }).join('');
  }
  function setPhase() {
    el.pick.hidden = G.phase !== 'pick'; el.btns.hidden = G.phase !== 'cook'; el.cards.hidden = G.phase !== 'cook'; el.res.hidden = G.phase !== 'result';
    if (G.phase === 'pick') { renderPick(); hint(''); } else if (G.phase === 'cook') hint(coarse ? 'tap to flip before a side burns · pull off when ALL are green' : 'click or Space to flip · Enter to pull off when all are green'); else hint('');
    xpBar();
  }

  /* items on the skewer */
  function buildItems() {
    while (foods.children.length) foods.remove(foods.children[0]);
    G.items = G.slots.map((id) => ({ def: PBY[id], s: [0, 0], food: null, prev: 'raw' }));
    G.items.forEach((it, i) => { it.food = makeFood(it.def); it.food.scale.setScalar(innerHeight > innerWidth ? 1.3 : 1.12); it.food.position.x = foodX(i, G.items.length); foods.add(it.food); paintFood(it.food, 0, 0); });
    for (const p of pips) { holder.remove(p); p.material.dispose(); } pips.length = 0;
    G.items.forEach((it, i) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: PIPTEX, color: PIPC.raw, transparent: true, depthTest: false, toneMapped: false })); sp.scale.setScalar(0.1); sp.renderOrder = 8; sp.position.set(foodX(i, G.items.length), skewerY + 0.27, 0); holder.add(sp); pips.push(sp); it.pip = sp; });
    try { localStorage.setItem(CKEY, JSON.stringify(G.slots)); } catch { /* private mode */ }
  }

  /* ── controls ── */
  function flip() { if (!G.on || G.phase !== 'cook') return; G.angT += Math.PI; G.flips++; sfx('click'); }
  function startCook() { if (!G.slots.length) return; buildItems(); G.phase = 'cook'; G.ang = G.angT = 0; G.flips = 0; G.started = G.t; G.lift = 0; G.result = null; setPhase(); renderCards(); sfx('sizzle'); mochi.hop?.(0.4); G.warned = false; say(pick1(['do not burn it!', 'flip it in time!', 'hot hot hot']), 2.6); }
  function pull() {
    if (!G.on || G.phase !== 'cook') return; const burn = burnAt(); const states = G.items.map((it) => itemState(it.s[0], it.s[1], burn)); const defs = G.items.map((i) => i.def);
    G.items.forEach((it) => paintFood(it.food, it.s[0], it.s[1])); const xp = xpFor(states, defs); const res = skills ? skills.grant('cooking', xp, { src: 'cookgame' }) : null; { const pan = loadPantry(); let used = false; for (const d of defs) if (d.wild && pan[d.id] > 0) { pan[d.id]--; used = true; } if (used) savePantry(pan); } // wild picks get eaten
    try { act('cook', { n: 1, items: defs.length, perfect: states.filter((q) => q === 'perfect').length }); } catch { /* extras are optional */ }
    G.result = { states, xp, gain: res?.gain ?? xp, level: res?.after ?? 1, before: res?.before ?? 1, allPerfect: states.length >= 2 && states.every((s) => s === 'perfect') }; G.phase = 'result';
    const np = states.filter((s) => s === 'perfect').length, nb = states.filter((s) => s === 'burnt').length;
    G.result.title = np === states.length ? '🌟 Perfect skewer!' : np ? '😋 Nicely done' : nb === states.length ? '🔥 Charcoal surprise' : nb ? '😅 A little crispy' : '🤔 Needs more fire';
    sfx(np === states.length ? 'ping' : nb ? 'thunk' : 'tink'); mochi.hop?.(0.6); if (np) for (let i = 0; i < G.items.length; i++) if (states[i] === 'perfect') { const w = foodWorld(i); for (let k = 0; k < 3; k++) puff('star', w.x + (Math.random() - 0.5) * 0.2, w.y + 0.1, w.z); }
    say(np === states.length ? 'perfect. chef mochi!' : nb === states.length ? 'charcoal. try again' : np ? 'mostly perfect' : 'needs more fire', 3);
    const rows = G.items.map((it, i) => `<div class="ckRow"><span style="font-size:22px">${it.def.emoji}</span>${esc(it.def.name)}<span class="v" style="background:${COL[states[i]]}">${LABEL[states[i]]}</span></div>`).join('');
    const lv = skills ? skills.progress('cooking') : { L: 1, toNext: 0 }; const up = res && res.after > res.before;
    el.res.innerHTML = `<h3>${G.result.title}</h3>${rows}<div class="ckXpLine">+<b>${G.result.gain}</b> Cooking XP${G.result.allPerfect ? ' <span style="font-size:12px">(perfect bonus!)</span>' : ''}</div><div class="ckSub">${up ? `🎉 level up! Cooking ${res.before} → ${res.after}` : `Cooking level ${lv.L}${lv.next ? ` · ${Math.round(lv.toNext)} xp to next` : ''}`}</div>
      <div class="ckRes2"><button class="ckGo" id="ckAgain">🔥 Cook another</button><button class="ckGo alt" id="ckDone">Done</button></div>`;
    setPhase(); renderCards();
  }
  /* canvas tap = flip */
  let tapAt = null;
  addEventListener('pointerdown', (e) => { if (!G.on || G.phase !== 'cook') return; if (e.target !== dom) return; tapAt = [e.clientX, e.clientY, performance.now()]; });
  addEventListener('pointerup', (e) => { if (!tapAt || !G.on || G.phase !== 'cook') { tapAt = null; return; } const [x, y, t0] = tapAt; tapAt = null; if (e.target !== dom) return; if (Math.hypot(e.clientX - x, e.clientY - y) < 16 && performance.now() - t0 < 600) flip(); });
  const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!G.on) { if (walkNear && !e.repeat && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); start(); } return; }
    const k = e.key.toLowerCase();
    if (k === 'escape') { stop(); return; }
    if (G.phase === 'cook') { if (k === ' ' || k === 'f' || k === 'arrowup') { e.preventDefault(); if (!e.repeat) flip(); } else if (k === 'enter' || k === 'e' || k === 'p' || k === 'arrowdown') { e.preventDefault(); if (!e.repeat) pull(); } }
    else if (G.phase === 'pick') { if (k === 'enter') { e.preventDefault(); if (G.slots.length) startCook(); } else if (/^[1-8]$/.test(k)) { const p = PANTRY[+k - 1]; if (p && unlocked(p) && G.slots.length < MAX_SLOTS) { G.slots.push(p.id); buildItems(); renderPick(); } } else if (k === 'backspace') { G.slots.pop(); buildItems(); renderPick(); } }
    else if (G.phase === 'result') { if (k === 'enter') { G.phase = 'pick'; buildItems(); setPhase(); } }
  });

  /* ── enter / leave ── */
  let saved = null; let btn = null;
  function layoutRig() { /* fixed geometry: skewer across the view, Mochi beside the fire */
    const A = 2.92; /* camera sits at this angle around the fire: the middle of the gap between two seat logs, so no log blocks the view */
    const dx = -Math.cos(A), dz = -Math.sin(A); /* view direction (camera -> fire) */
    G.dir = { x: dx, z: dz }; G.lat = { x: -dz, z: dx }; /* lateral = screen-right looking along dir */
    rig.position.set(FIRE.x, fy() - 0.03, FIRE.z); rig.rotation.y = Math.atan2(-G.lat.z, G.lat.x); /* rotate the rig's local +x onto screen-right */
  }
  /* Mochi stands on bare ground beside the fire: right of the skewer, toward the camera, never on a seat log (logs lie radially at these angles) */
  const LOGS = [0.4, 2.3, 4.2];
  function standSpot() {
    const tall = innerHeight > innerWidth, wl = tall ? 0.75 : 1.05, wd = tall ? 0.3 : 0.4; const want = { x: G.lat.x * wl - G.dir.x * wd, z: G.lat.z * wl - G.dir.z * wd }; let best = null, bd = 1e9;
    for (let a = 0; a < 6.283; a += 0.04) for (const r of [1.3, 1.6, 1.9]) {
      if (LOGS.some((la) => Math.abs(Math.atan2(Math.sin(a - la), Math.cos(a - la))) < 0.5)) continue;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, d = Math.hypot(x - want.x, z - want.z); if (d < bd) { bd = d; best = { x: FIRE.x + x, z: FIRE.z + z }; }
    }
    return best || { x: FIRE.x + want.x, z: FIRE.z + want.z };
  }
  function start() {
    if (G.on || document.body.classList.contains('chopping') || document.body.classList.contains('mining')) return; hideWalkup(); G.on = true; document.body.classList.add('cooking'); hud.hidden = false; rig.visible = true; btn?.classList.add('on');
    try { if (life?.current) life.cancel(); } catch { /* keep going */ }
    saved = { pos: camera.position.clone(), tgt: controls.target.clone(), en: controls.enabled, auto: controls.autoRotate };
    controls.autoRotate = false; controls.enabled = false; onEnter(); layoutRig();
    const m = M(); const sp = standSpot(); const sx = sp.x, sz = sp.z; m.x = sx; m.z = sz; mochi.hop?.(0.5);
    G.phase = 'pick'; G.ang = G.angT = 0; G.lift = 0; G.camK = 1; snapCam(); buildItems(); setPhase(); say('what to cook?', 3);
  }
  function stop() {
    if (!G.on) return; G.on = false; G.phase = 'off'; G.result = null; hud.hidden = true; rig.visible = false; document.body.classList.remove('cooking'); btn?.classList.remove('on'); for (const p of puffs) { p.life = 0; p.sp.visible = false; }
    if (mochi.pose) mochi.pose.sway = 0;
    if (saved) { controls.enabled = saved.en; controls.autoRotate = saved.auto; camera.position.copy(saved.pos); controls.target.copy(saved.tgt); controls.update(); saved = null; }
    onExit();
  }
  function camGoal(out) { /* behind the player's side of the fire, looking across the skewer; taller frame on phones */
    const tall = innerHeight > innerWidth; const back = tall ? 5.6 : 2.5, up = tall ? 2.9 : 1.5, side = tall ? 0.3 : 0.4;
    const tx = FIRE.x + G.lat.x * side, tz = FIRE.z + G.lat.z * side, ty = fy() + (tall ? 0.35 : 0.5);
    out.pos.set(FIRE.x - G.dir.x * back + G.lat.x * side, fy() + up, FIRE.z - G.dir.z * back + G.lat.z * side); out.tgt.set(tx, ty, tz); return out;
  }
  const _g = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  function snapCam() { camGoal(_g); camera.position.copy(_g.pos); controls.target.copy(_g.tgt); camera.lookAt(_g.tgt); }

  /* toolbar button */
  { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'cookBtn'; btn.title = 'cook at the campfire'; btn.innerHTML = '🔥<span class="fl"> cook</span>'; btn.setAttribute('aria-label', 'campfire cooking game'); btn.addEventListener('click', (e) => { e.currentTarget.blur(); G.on ? stop() : start(); }); const fb = document.getElementById('fishBtn'); tools.insertBefore(btn, fb ? fb.nextSibling : tools.firstChild); } }

  /* walk-up prompt (same pattern as fishing's "fish here?") */
  const walkBtn = document.createElement('button'); walkBtn.id = 'cookWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true;
  walkBtn.innerHTML = `<span class="wt">🔥 cook here?</span><small>${coarse ? 'tap to start cooking' : 'click or press C to start cooking'}</small>`; walkBtn.setAttribute('aria-label', 'start cooking at the campfire');
  (document.getElementById('app') || document.body).appendChild(walkBtn);
  let walkNear = false;
  const hideWalkup = () => { walkNear = false; walkBtn.hidden = true; };
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); if (!G.on) start(); });
  let walkWas = false;
  function updateWalkup() {
    if (!walk?.on || G.on) { hideWalkup(); walkWas = false; return; }
    const p = walk.pos || camera.position; walkNear = Math.hypot(p.x - FIRE.x, p.z - FIRE.z) < 3.4; walkBtn.hidden = !walkNear;
    if (walkNear && !walkWas && walk.pitch > -0.1) walk.pitch = -0.2; /* tip the view down toward the fire the first moment the prompt appears */
    walkWas = walkNear;
  }

  /* ── per-frame ── */
  const _v = new THREE.Vector3();
  function update(dt, t) {
    if (!G.on) { updateWalkup(); return; }
    hideWalkup(); dt = Math.min(dt, 0.1); G.t += dt;
    const m = M(); G.face = Math.atan2(FIRE.x - G.dir.x * 0.9 - m.x, FIRE.z - G.dir.z * 0.9 - m.z); /* look at the skewer, turned a little toward the camera */
    /* camera */
    camGoal(_g); const k = Math.min(1, dt * 3); camera.position.lerp(_g.pos, k); controls.target.lerp(_g.tgt, k); camera.lookAt(controls.target);
    /* heat + flames */
    G.heat = 1 + 0.22 * Math.sin(G.t * 0.8) + 0.12 * Math.sin(G.t * 2.3 + 1);
    if (el.heat) el.heat.textContent = G.phase === 'cook' ? (G.heat > 1.15 ? '🔥 hot' : G.heat < 0.85 ? '🔥 low' : '🔥 steady') : '';
    /* skewer motion */
    const lift = G.phase === 'pick' ? 0.55 : G.phase === 'result' ? 0.55 : 0; G.lift += (lift - G.lift) * Math.min(1, dt * 5); sk.position.y = skewerY + G.lift; for (const it of G.items) if (it.pip) { it.pip.position.y = skewerY + G.lift + 0.27; it.pip.material.color.setHex(PIPC[itemState(it.s[0], it.s[1], burnAt())]); it.pip.visible = G.phase !== 'pick'; }
    const da = G.angT - G.ang; G.ang += Math.sign(da) * Math.min(Math.abs(da), dt * 11); sk.rotation.x = G.ang;
    if (G.phase === 'pick' || G.phase === 'result') sk.rotation.x += Math.sin(G.t * 1.5) * 0.05;
    if (mochi.pose) mochi.pose.sway = 0.08;
    if (G.phase === 'cook') {
      const burn = burnAt(); const dn0 = Math.max(0, Math.cos(G.ang)), dn1 = Math.max(0, -Math.cos(G.ang)); let crisp = 0;
      G.items.forEach((it, i) => {
        const r = BASE_RATE * G.heat; /* same rate for every item on the stick, so they stay in sync */
        it.s[0] += r * (SIDE_IDLE + (1 - SIDE_IDLE) * dn0) * dt; it.s[1] += r * (SIDE_IDLE + (1 - SIDE_IDLE) * dn1) * dt;
        const st = itemState(it.s[0], it.s[1], burn);
        it._p = (it._p || 0) + dt; if (it._p > 0.1) { it._p = 0; paintFood(it.food, it.s[0], it.s[1]); }
        if (st !== it.prev) { if (st === 'perfect') { sfx('ping'); const w = foodWorld(i); for (let q = 0; q < 3; q++) puff('star', w.x + (Math.random() - 0.5) * 0.15, w.y + 0.12, w.z); } if (st === 'burnt') { sfx('thunk'); if (!G.warned) { G.warned = true; say(pick1(['uh oh. burning!', 'smoke! help!', 'oops. crispy']), 3); } } it.prev = st; }
        const w = foodWorld(i);
        if (Math.random() < dt * (st === 'burnt' ? 6 : st === 'cooking' || st === 'perfect' ? 2.2 : 1)) puff(st === 'burnt' ? 'smoke' : 'steam', w.x + (Math.random() - 0.5) * 0.15, w.y + (st === 'burnt' ? 0.15 : 0.4), w.z);
        if (Math.max(it.s[0], it.s[1]) > D.CRISP) crisp++;
      });
      if (Math.random() < dt * 1.2) sfx('sizzle');
      renderCardsT = (renderCardsT || 0) + dt; if (renderCardsT > 0.06) { renderCardsT = 0; renderCards(); }
      if (G.items.length && crisp === G.items.length) { hint('everything burned to a crisp!'); pull(); }
    } else if (G.phase === 'result') { renderCardsT = (renderCardsT || 0) + dt; if (renderCardsT > 0.2) { renderCardsT = 0; renderCards(); } }
    stepPuffs(dt);
  }
  let renderCardsT = 0;

  return {
    get on() { return G.on; }, get phase() { return G.phase; }, get y() { return null; }, get face() { return G.face; }, get state() { return G; }, get walkupOn() { return !walkBtn.hidden; },
    start, stop, update, flip, pull, pantry: PANTRY, FIRE,
    debug: { settle: () => { G.ang = G.angT; sk.rotation.x = G.ang; }, setSlots: (s) => { G.slots = s.slice(0, MAX_SLOTS); buildItems(); if (G.phase === 'pick') renderPick(); }, begin: startCook, advance: (sec) => { const n = Math.round(sec / 0.05); for (let i = 0; i < n; i++) update(0.05, G.t); }, burnAt },
  };
}

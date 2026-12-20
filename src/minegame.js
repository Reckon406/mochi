// ⛏️ Mining mini-game (cute + PG). A rocky outcrop on the River Overlook hill has ore rocks: stone, copper, iron, silver, gold, garnet and a Yogo sapphire
// (Montana's own sapphire). Walk up to one ("⛏️ mine copper?"), tap ⛏️ mine, or ?mine=1 / ?mine=<ore>. Time each strike: a marker swings along the meter;
// hit it on the glinting vein. Perfect = 2 cracks + combo (every 3rd perfect pays a bonus ore, perfects can turn up a bonus gem), good = 1, miss = clonk.
// Harder ores have a narrower vein that drifts. Ores go on the collection shelf beside the outcrop (first find of each ore pays bonus XP).
// Mining XP + perks via skills.js (pick / vein / gem / oreyield). Everything is local to the visitor (localStorage); nothing touches the brain.
import * as THREE from 'three';
import { act, bonus } from './meta.js';

export const ORES = [
  { id: 'stone',    name: 'stone',         emoji: '🪨', lvl: 1,  hp: 5,  xp: 40,  t: 1, rock: 0x8f8a84, ore: 0xb9b3aa, gem: false },
  { id: 'copper',   name: 'copper',        emoji: '🟠', lvl: 8,  hp: 6,  xp: 65,  t: 1.4, rock: 0x7f7670, ore: 0xd07a3a, gem: false },
  { id: 'iron',     name: 'iron',          emoji: '🔩', lvl: 18, hp: 7,  xp: 95,  t: 1.8, rock: 0x76706c, ore: 0xa0583a, gem: false },
  { id: 'silver',   name: 'silver',        emoji: '🥈', lvl: 30, hp: 8,  xp: 140, t: 2.2, rock: 0x6e6a6a, ore: 0xe4ecf2, gem: false, drift: 0.12 },
  { id: 'gold',     name: 'gold',          emoji: '🥇', lvl: 45, hp: 9,  xp: 200, t: 2.6, rock: 0x6c645c, ore: 0xffc93a, gem: false, drift: 0.18 },
  { id: 'garnet',   name: 'garnet',        emoji: '🔴', lvl: 60, hp: 10, xp: 270, t: 3.0, rock: 0x5e5a60, ore: 0xb3203e, gem: true, drift: 0.24 },
  { id: 'sapphire', name: 'Yogo sapphire', emoji: '💎', lvl: 75, hp: 11, xp: 360, t: 3.4, rock: 0x56545e, ore: 0x3a6cff, gem: true, drift: 0.3 },
];
export const PICKS = [[0, 'stone pickaxe', 0x9a9288], [12, 'bronze pickaxe', 0xb9722e], [30, 'iron pickaxe', 0x8a9199], [50, 'steel pickaxe', 0xd3dce4], [75, 'mithril pickaxe', 0x6aa8ff]];
export const pickFor = (lv) => [...PICKS].reverse().find((a) => lv >= a[0]);
export const oreOf = (k) => ORES.find((o) => o.id === k) || null;
export function tuneFor(ore, { pick = 0, vein = 0, speed = 0 } = {}) {
  const t = ore?.t ?? 1; const wide = 1 + Math.min(0.7, vein + pick * 0.8);
  const sweetW = Math.max(0.1, Math.min(0.38, (0.21 - 0.03 * (t - 1)) * wide));
  return { sweetW, goodW: Math.min(0.9, sweetW * 2.3), mSpeed: 0.72 + 0.16 * (t - 1), drift: ore?.drift || 0, swingK: 1 + Math.min(0.6, pick * 0.6 + speed), hp: ore?.hp || 5 };
}
export const qualityOf = (m, c, sweetW, goodW) => { const d = Math.abs(m - c); return d <= sweetW / 2 ? 'perfect' : d <= goodW / 2 ? 'good' : 'miss'; };
export function xpForRock({ id = 'stone', swings = 1, perfects = 0, hits = 0, misses = 0, bonus = 0 } = {}) {
  const acc = hits / Math.max(1, swings), ps = perfects / Math.max(1, swings); const f = Math.min(1.6, Math.max(0.4, 0.45 + 0.5 * acc + 0.4 * ps + (misses === 0 ? 0.15 : 0)));
  return Math.max(1, Math.round((oreOf(id)?.xp || 40) * f + 10 * bonus));
}
const KEY = 'mochi.mine.v1';
export function loadMine(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) { let j = null; try { j = JSON.parse(storage?.getItem(KEY) || 'null'); } catch { /* fresh */ } return { ores: { ...(j?.ores || {}) }, gems: j?.gems | 0, best: j?.best | 0, rocks: j?.rocks | 0 }; }
const saveMine = (S) => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ease = (u) => u * u * (3 - 2 * u); const lerp = (a, b, u) => a + (b - a) * u;
function softTex(inner, outer) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function signTex(a, b) { const c = document.createElement('canvas'); c.width = 512; c.height = 192; const x = c.getContext('2d'); x.fillStyle = '#7a5232'; x.beginPath(); x.roundRect(4, 4, 504, 184, 22); x.fill(); x.fillStyle = '#fff3dc'; x.beginPath(); x.roundRect(16, 16, 480, 160, 16); x.fill();
  x.fillStyle = '#4a3322'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 64px system-ui, sans-serif'; x.fillText(a, 256, 76); x.font = '700 30px system-ui, sans-serif'; x.fillText(b, 256, 140); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createMineGame({ scene, camera, controls, dom, mochi, life = null, music, walk = null, skills = null, site, groundY, say: _say = () => {}, onEnter = () => {}, onExit = () => {}, coarse = false }) {
  const sfx = (k) => { try { music?.sfx?.(k); } catch { /* audio is optional */ } };
  const perk = (k) => (skills?.perk?.(k) || 0) + (k === 'pick' || k === 'vein' ? bonus[k]() : 0); /* + the smithing pickaxe upgrade (smith.js) */
  const lv = () => skills?.level?.('mining') ?? 1;
  const ST = loadMine();
  const G = { on: false, phase: 'off', t: 0, N: null, tu: null, hp: 0, hpMax: 1, m: 0, dir: 1, c: 0.5, cv: 0, gw: 0.5, cool: 0, intro: 0, swings: 0, hits: 0, perfects: 0, goods: 0, misses: 0, run: 0, combo: 0, best: 0, bonus: 0, gems: 0, got: 0, swingT: -1, swingK: 1, shake: 0, call: null, result: null, frozen: false, face: 0, tagT: 0, fromWalk: false, mp: new THREE.Vector3(), side: 1, breakT: 0, first: false, pending: null };

  /* ── the outcrop: boulders on the hillside, 7 ore rocks in an arc, a sign and the collection shelf ── */
  const site3 = new THREE.Group(); site3.name = 'mineSite'; site3.position.set(site.x, groundY(site.x, site.z), site.z); site3.rotation.y = site.yaw; scene.add(site3);
  const flat = (c, r = 0.95, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true, ...extra });
  const RG = new THREE.DodecahedronGeometry(1, 0), OG = new THREE.OctahedronGeometry(1, 0);
  const local = (lx, lz) => { const c = Math.cos(site.yaw), s = Math.sin(site.yaw); return [site.x + lx * c + lz * s, site.z - lx * s + lz * c]; };
  const placeY = (m, lx, lz, dy = 0) => { const [wx, wz] = local(lx, lz); m.position.set(lx, groundY(wx, wz) - site3.position.y + dy, lz); };
  const backs = []; { const back = flat(0x7d7872); for (let i = 0; i < 9; i++) { const a = -1.25 + i * 0.31; const r = 6.0 + (i % 2) * 0.6; const m = new THREE.Mesh(RG, back); const s = 1.3 + (i * 37 % 10) / 9; m.scale.set(s * 1.3, s * 1.1, s); placeY(m, Math.sin(a) * r, -Math.cos(a) * r * 0.55 - 1.2, s * 0.35); m.rotation.set(i, i * 2.1, 0); m.castShadow = true; m.receiveShadow = true; site3.add(m); backs.push(m); } }
  /* extra rocks of each ore in front of the outcrop (3 more per ore = 4 per tier), checked on dry walkable ground clear of obstacles */
  const EXTRA_ROCKS = [[0, -2.75, 0.8], [1, -0.75, 0.3], [2, 1.25, 0.3], [3, 0.25, 2.05], [4, 3.25, 1.05], [5, 2.25, 2.8], [6, 4.25, 2.8], [0, -4.25, 2.3], [1, -1.75, 2.55], [2, -0.25, 4.05], [3, -2.75, 4.3], [4, 3.25, 4.55], [5, 8, 0.3], [6, 6, 3.8], [0, -7.25, 0.05], [1, -5.25, 4.05], [2, -1.25, 5.8], [3, 1.25, 5.55], [4, 8.25, 2.55], [5, 5, 5.55], [6, 8, 4.55]];
  const ROCK_SPOTS = ORES.map((o, i) => { const a = -1.0 + i * (2.0 / (ORES.length - 1)); return [i, Math.sin(a) * 4.6, -Math.cos(a) * 2.0 + 0.2]; }).concat(EXTRA_ROCKS);
  const nodes = ROCK_SPOTS.map(([i, lx, lz], ni) => { const o = ORES[i];
    const g = new THREE.Group(); placeY(g, lx, lz, 0); site3.add(g);
    const rm = flat(o.rock); const body = new THREE.Mesh(RG, rm); const sc = 0.62 + o.t * 0.06; body.scale.set(sc * 1.15, sc * 0.95, sc); body.position.y = sc * 0.7; body.rotation.set(0.3 + ni, ni * 1.3, 0.2); body.castShadow = true; g.add(body);
    const om = flat(o.ore, o.gem ? 0.25 : 0.5, { metalness: o.gem ? 0.1 : o.id === 'stone' ? 0 : 0.55, emissive: o.gem ? o.ore : 0x000000, emissiveIntensity: o.gem ? 0.35 : 0 });
    const chunks = []; for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(OG, om); const u = k / 6 * Math.PI * 2 + ni; const cs = (o.gem ? 0.13 : 0.11) * (0.8 + (k % 3) * 0.2); c.scale.set(cs, cs * (o.gem ? 1.6 : 1), cs); c.position.set(Math.cos(u) * sc * 0.82, sc * (0.55 + (k % 3) * 0.22), Math.sin(u) * sc * 0.82); c.rotation.set(u, u * 2, 0.4); g.add(c); chunks.push(c); }
    const [wx, wz] = local(lx, lz);
    return { i: ni, ore: o, g, body, chunks, rm, om, sc, x: wx, z: wz, y: g.position.y + site3.position.y, regrow: 0, shake: 0, grow: 0, rubble: null };
  });
  const sign = new THREE.Group(); placeY(sign, -6.2, 1.8, 0); site3.add(sign); { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.1), flat(0x7a5232)); p.position.y = 0.8; sign.add(p); const b = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.49), new THREE.MeshStandardMaterial({ map: signTex('⛏️ MINE', 'stone · ore · gems'), side: THREE.DoubleSide })); b.position.set(0, 1.45, 0.06); sign.add(b); sign.rotation.y = 0.4; }
  /* collection shelf: one cubby per ore, a lump shows up once you have found it and grows with how many you have */
  const shelf = new THREE.Group(); placeY(shelf, 6.4, 1.6, 0); shelf.rotation.y = -0.45; site3.add(shelf); const lumps = [];
  { const wd = flat(0x8a5a36, 0.9); const bx = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wd); m.position.set(x, y, z); m.castShadow = true; shelf.add(m); };
    bx(1.9, 0.07, 0.42, 0, 0.55, 0); bx(1.9, 0.07, 0.42, 0, 1.05, 0); bx(1.9, 0.07, 0.42, 0, 0.05, 0); bx(0.07, 1.1, 0.42, -0.95, 0.55, 0); bx(0.07, 1.1, 0.42, 0.95, 0.55, 0); bx(1.9, 1.1, 0.04, 0, 0.55, -0.2);
    const st = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), new THREE.MeshStandardMaterial({ map: signTex('rock shelf', "mochi's collection"), side: THREE.DoubleSide })); st.position.set(0, 1.35, 0); shelf.add(st);
    ORES.forEach((o, i) => { const row = i < 4 ? 0 : 1; const col = row === 0 ? i : i - 4; const x = row === 0 ? -0.66 + col * 0.44 : -0.44 + col * 0.44; const m = new THREE.Mesh(o.gem ? OG : RG, nodes[i].om); m.position.set(x, row === 0 ? 0.68 : 0.18, 0.02); m.visible = false; m.castShadow = true; shelf.add(m); lumps.push(m); }); }
  function refreshShelf() { ORES.forEach((o, i) => { const n = ST.ores[o.id] | 0; const m = lumps[i]; m.visible = n > 0; const s = 0.07 + Math.min(0.06, Math.log2(1 + n) * 0.012); m.scale.set(s, s * (o.gem ? 1.5 : 0.8), s); }); }
  refreshShelf();

  /* ── fx ── */
  const fx = new THREE.Group(); scene.add(fx); const TEX = { dust: softTex('rgba(200,195,185,0.9)', 'rgba(180,175,165,0)'), star: softTex('rgba(255,240,150,1)', 'rgba(255,205,60,0)'), spark: softTex('rgba(255,250,220,1)', 'rgba(255,180,60,0)') };
  const chips = []; { const g = new THREE.TetrahedronGeometry(0.05, 0); for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(g, flat(0x8f8a84)); m.visible = false; fx.add(m); chips.push({ m, v: new THREE.Vector3(), life: 0 }); } }
  const sprites = []; for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.dust, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; sp.renderOrder = 6; fx.add(sp); sprites.push({ sp, life: 0, max: 1, v: new THREE.Vector3(), kind: 'dust' }); }
  function chipBurst(p, n, col, power = 1) { let k = 0; for (const c of chips) { if (k >= n) break; if (c.life > 0) continue; k++; c.m.material.color.setHex(col); c.m.position.copy(p); c.v.set((Math.random() - 0.5) * 2.6 * power, (1.4 + Math.random() * 2.2) * power, (Math.random() - 0.5) * 2.6 * power); c.life = 0.8 + Math.random() * 0.5; c.m.visible = true; } }
  function puff(kind, p, n = 1, spread = 1) { for (let i = 0; i < n; i++) { const q = sprites.find((x) => x.life <= 0); if (!q) return; q.kind = kind; q.sp.material.map = TEX[kind]; q.sp.material.needsUpdate = true; q.life = q.max = kind === 'dust' ? 1.0 : 0.6; q.v.set((Math.random() - 0.5) * 1.6 * spread, kind === 'dust' ? 0.3 + Math.random() * 0.6 : 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6 * spread); q.sp.position.copy(p); q.sp.visible = true; } }
  function stepFx(dt) {
    for (const c of chips) { if (c.life <= 0) continue; c.life -= dt; if (c.life <= 0) { c.m.visible = false; continue; } c.v.y -= 9 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 9; c.m.rotation.z += dt * 7; }
    for (const q of sprites) { if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) { q.sp.visible = false; continue; } const k = 1 - q.life / q.max; q.sp.position.addScaledVector(q.v, dt); q.sp.scale.setScalar(q.kind === 'dust' ? 0.5 + k : 0.18 + k * 0.25); q.sp.material.opacity = Math.sin(Math.min(1, k * 1.2) * Math.PI) * (q.kind === 'dust' ? 0.6 : 1); }
  }

  /* ── the pickaxe: handle along local +y from the grip (y = 0) to the head; the pick points along local ±z (forward tip = toward the rock) ── */
  const PK_L = 0.85; const pmat = { wood: new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.9 }), head: new THREE.MeshStandardMaterial({ color: 0x9a9288, roughness: 0.45, metalness: 0.6 }) };
  const pickaxe = new THREE.Group(); pickaxe.visible = false; scene.add(pickaxe); {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, PK_L + 0.18, 8), pmat.wood); h.position.y = PK_L / 2 - 0.09; h.castShadow = true; pickaxe.add(h);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.06, -0.34), new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0, -0.1, 0.42));
    const head = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.045, 6, false), pmat.head); head.position.y = PK_L; head.castShadow = true; pickaxe.add(head);
    for (const z of [-0.34, 0.42]) { const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 6), pmat.head); tip.position.set(0, PK_L + (z > 0 ? -0.13 : -0.09), z + Math.sign(z) * 0.04); tip.rotation.x = Math.sign(z) * 1.9; pickaxe.add(tip); }
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1 })); band.position.y = PK_L; pickaxe.add(band); }
  const setPickLook = () => { const a = pickFor(lv()); pmat.head.color.setHex(bonus.pickColor() || a[2]); pmat.head.emissive.setHex(a[0] >= 75 ? 0x2a5aa8 : 0); pmat.head.emissiveIntensity = a[0] >= 75 ? 0.8 : 0; return a; };
  /* swing angle (radians, about Mochi's right axis): 0 = handle straight up, + = tipped forward toward the rock */
  const A = { ready: -0.55, wind: -1.15, hit: 1.55 };
  function swingAng() {
    const H = G.hitA ?? A.hit;
    if (G.swingT < 0) return A.ready + Math.sin(G.t * 2.4) * 0.04;
    const t = G.swingT;
    if (t < 0.09) return lerp(A.ready, A.wind, ease(t / 0.09));
    if (t < 0.18) { const u = (t - 0.09) / 0.09; return lerp(A.wind, H, u * u); }
    if (t < 0.3) return H - Math.sin((t - 0.18) * 30) * 0.05 * (1 - (t - 0.18) / 0.12);
    if (t < 0.6) return lerp(H, A.ready, ease((t - 0.3) / 0.3));
    G.swingT = -1; return A.ready;
  }
  let HAND = new THREE.Vector3(0.24, 0.42, 0.18); /* Mochi-local, set from his size at start */
  const _e = new THREE.Euler(), _inv = new THREE.Matrix4();
  function handWorld(out) { const r = mochi.root; r.updateWorldMatrix(true, false); return out.copy(HAND).applyMatrix4(r.matrixWorld); }
  function measure() { const r = mochi.root; const y0 = r.rotation.y; r.rotation.y = 0; r.updateWorldMatrix(true, true); const bb = new THREE.Box3().setFromObject(r); r.rotation.y = y0; r.updateWorldMatrix(true, true); const s = r.scale.x || 1; const H = (bb.max.y - bb.min.y) / s, W = (bb.max.x - bb.min.x) / s, Dp = (bb.max.z - bb.min.z) / s;
    HAND = new THREE.Vector3(W * 0.24, H * 0.33, H * 0.24); G.mH = H * s; G.mD = Dp * s; G.pk = Math.max(1, (H * s) / 1.45); pickaxe.scale.setScalar(G.pk); }
  function pose() {
    if (!G.on) return; const r = mochi.root; r.position.copy(G.mp); const a = swingAng(); { const lg = G.swingT >= 0 && G.swingT < 0.3 ? Math.max(0, Math.sin(Math.min(1, G.swingT / 0.2) * Math.PI * 0.5)) * (G.swingT < 0.2 ? 1 : 1 - (G.swingT - 0.2) / 0.1) : 0; r.position.x += Math.sin(G.face) * 0.14 * lg; r.position.z += Math.cos(G.face) * 0.14 * lg; } const sw = G.swingT >= 0 && G.swingT < 0.3 ? Math.max(0, Math.sin(Math.min(1, G.swingT / 0.18) * Math.PI)) : 0;
    r.rotation.set(0.12 * sw, G.face, 0); if (mochi.pose) { mochi.pose.sway = 0; mochi.pose.peck = 0; }
    handWorld(pickaxe.position); _e.set(a, G.face, 0, 'YXZ'); pickaxe.quaternion.setFromEuler(_e);
  }
  /* angle at which the forward pick tip meets the front of the rock */
  function solveHit() { const N = G.N; const r = mochi.root; r.updateWorldMatrix(true, false); _inv.copy(r.matrixWorld).invert(); const rl = new THREE.Vector3(N.x, N.y + N.sc * 0.75, N.z).applyMatrix4(_inv); const s = r.scale.x || 1;
    let best = A.hit, bc = 1e9; for (let a = 0.6; a <= 2.4; a += 0.02) { const k = G.pk || 1; const hy = HAND.y * s + (Math.cos(a) * (PK_L - 0.12) - Math.sin(a) * 0.46) * k, hz = HAND.z * s + (Math.sin(a) * (PK_L - 0.12) + Math.cos(a) * 0.46) * k; const d = Math.hypot(hz - rl.z, hy - rl.y) - N.sc * 0.95; const cst = Math.abs(d); if (cst < bc) { bc = cst; best = a; } } return best; }

  /* ── DOM (same look as the chop game, in slate purple) ── */
  const css = document.createElement('style'); css.textContent = `
  body.mining #ui > :not(#mineHud):not(#bubble) { display: none !important; }
  body.mining .tools, body.mining #fishWalkup, body.mining #cookWalkup, body.mining #skateWalkup, body.mining #boatWalkup, body.mining #chopWalkup, body.mining #mineWalkup, body.mining #forageWalkup, body.mining #lettersWalkup, body.mining #eprompt, body.mining #bubbles, body.mining #genHud, body.mining #genPrompt { display: none !important; }
  body.cooking #mineWalkup, body.fishing #mineWalkup, body.skating #mineWalkup, body.boating #mineWalkup, body.chopping #mineWalkup { display: none !important; }
  #mineBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  @media (max-width: 640px) { #mineBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 340px); padding: 10px 14px; font-size: 15px; } }
  #mineWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#9a8cb8, #5f5480); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(40,30,60,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
  #mineWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; white-space: nowrap; } #mineWalkup.dim { background: linear-gradient(#9a9aa4, #6e6e78); } #mineWalkup[hidden] { display: none !important; }
  @media (max-width: 640px) { #mineWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); min-height: 64px; font-size: 22px; } } body.touchwalk #mineWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); }
  #mineHud { position: fixed; inset: 0; pointer-events: none; z-index: 30; font: 700 13px var(--font, system-ui), system-ui, sans-serif; color: #2a1a10; -webkit-user-select: none; user-select: none; }
  #mineHud[hidden], #mineHud [hidden] { display: none !important; } #mineHud button { font: inherit; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; touch-action: none; }
  #mnTop { position: absolute; left: 10px; right: 10px; top: calc(10px + env(safe-area-inset-top)); display: flex; gap: 8px; align-items: center; }
  .mnPill { background: #fff8ec; border: 2px solid #fff; border-radius: 16px; padding: 6px 12px; box-shadow: 0 4px 14px rgba(60,30,10,.25); display: flex; gap: 8px; align-items: center; white-space: nowrap; }
  .mnXp { width: 64px; height: 7px; border-radius: 5px; background: #e2dcea; overflow: hidden; } .mnXp i { display: block; height: 100%; background: #7a6aa8; }
  #mnExit { width: 40px; height: 40px; border-radius: 50%; border: 2px solid #fff; background: #fff8ec; font-size: 18px; box-shadow: 0 4px 14px rgba(60,30,10,.25); flex: none; margin-left: auto; }
  #mnRockRow { position: absolute; left: 50%; transform: translateX(-50%); top: calc(62px + env(safe-area-inset-top)); }
  .mnHp { width: 92px; height: 11px; border-radius: 7px; background: #e2dcea; overflow: hidden; border: 1px solid #c4bad4; } .mnHp i { display: block; height: 100%; background: linear-gradient(90deg, #b9a8e8, #7a6aa8); transition: width .18s; } #mnCombo { font-weight: 900; color: #d4652a; min-width: 3.4em; }
  #mnCall { position: absolute; left: 50%; top: calc(112px + env(safe-area-inset-top)); transform: translateX(-50%); text-align: center; white-space: nowrap; }
  #mnCall .big { display: inline-block; padding: 6px 18px; border-radius: 18px; border: 3px solid #fff; color: #fff; font-size: 26px; font-weight: 900; box-shadow: 0 8px 20px rgba(60,30,10,.35); } #mnCall .sub { display: block; margin-top: 4px; font-size: 14px; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
  #mnHint { position: absolute; left: 50%; transform: translateX(-50%); top: calc(108px + env(safe-area-inset-top)); background: #2a1a10cc; color: #fff8ec; border-radius: 14px; padding: 6px 14px; font-size: 13px; text-align: center; max-width: 92vw; }
  #mnMeterWrap { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(108px + env(safe-area-inset-bottom)); width: min(92vw, 520px); }
  #mnMeter { position: relative; height: 40px; border-radius: 22px; background: linear-gradient(#5a5468, #39344a); border: 3px solid #fff8ec; box-shadow: 0 8px 20px rgba(20,10,40,.4); overflow: hidden; }
  #mnGood { position: absolute; top: 0; bottom: 0; background: #ffd66b77; } #mnSweet { position: absolute; top: 3px; bottom: 3px; border-radius: 14px; background: linear-gradient(#fff6b0, #f0c040); box-shadow: 0 0 14px #ffe680; border: 2px solid #fffbe0; }
  #mnSweet::after { content: '✨'; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); font-size: 16px; }
  #mnMark { position: absolute; top: -2px; bottom: -2px; width: 8px; margin-left: -4px; border-radius: 4px; background: #fff; box-shadow: 0 0 8px #fff, 0 0 2px #000; }
  #mnTag { position: absolute; bottom: 52px; transform: translateX(-50%); font-size: 18px; font-weight: 900; color: #fff; text-shadow: 0 2px 6px rgba(0,0,0,.65); white-space: nowrap; opacity: 0; transition: opacity .3s; }
  #mnSwing { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(92vw, 520px); min-height: 78px; border: 3px solid #fff8ec; border-radius: 24px; font-size: 30px; font-weight: 900; color: #fff; background: linear-gradient(#9a8cb8, #5f5480); box-shadow: 0 8px 20px rgba(40,30,60,.4); line-height: 1; }
  #mnSwing small { display: block; font-size: 12px; font-weight: 700; opacity: .92; margin-top: 4px; } #mnSwing.dn { transform: translateX(-50%) scale(.97); filter: brightness(1.15); }
  #mnRes { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(94vw, 500px); background: #fff8ecf5; border: 3px solid #fff; border-radius: 22px; padding: 12px 14px 14px; box-shadow: 0 10px 30px rgba(60,30,10,.4); pointer-events: auto; }
  #mnRes h3 { margin: 0 0 4px; font-size: 19px; } .mnSub { font-size: 12.5px; opacity: .75; margin: 4px 0 6px; line-height: 1.35; }
  .mnRow { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid #e8d9c0; font-size: 14px; } .mnRow .v { margin-left: auto; font-weight: 900; font-size: 15px; }
  .mnCol { display: flex; gap: 4px; flex-wrap: wrap; font-size: 18px; margin: 2px 0 2px; } .mnCol span { opacity: .25; filter: grayscale(1); } .mnCol span.got { opacity: 1; filter: none; }
  .mnXpLine { font-size: 17px; margin: 8px 0 2px; } .mnXpLine b { color: #6a5a98; }
  .mnRes2 { display: flex; gap: 8px; margin-top: 10px; } .mnGo { flex: 1; min-height: 52px; border: 3px solid #fff8ec; border-radius: 20px; background: linear-gradient(#9a8cb8, #5f5480); color: #fff; font-size: 17px; font-weight: 800; box-shadow: 0 6px 16px rgba(40,30,60,.35); } .mnGo.alt { background: linear-gradient(#a08a72, #6e5a46); } .mnGo[disabled] { filter: grayscale(.7); opacity: .7; }
  @media (max-width: 640px) { .mnPill { gap: 6px; padding: 6px 10px; } .mnXp { width: 40px; } .mnT { display: none; } #mnCall .big { font-size: 22px; } #mnHint { font-size: 12px; } #mnRes .mnRow { padding: 4px 0; font-size: 13px; } }
  `; document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'mineHud'; hud.hidden = true; (document.getElementById('ui') || document.body).appendChild(hud);
  hud.innerHTML = `<div id="mnTop"><div class="mnPill">⛏️ <b class="mnT">mining</b> <span id="mnLv"></span><span class="mnXp"><i id="mnXpBar" style="width:0"></i></span></div><button id="mnExit" aria-label="leave the mine game" title="leave (Esc)">✕</button></div>
  <div id="mnRockRow"><div class="mnPill"><span id="mnRock"></span><span class="mnHp"><i id="mnHpBar" style="width:100%"></i></span><span id="mnCombo"></span></div></div>
  <div id="mnCall" hidden></div><div id="mnHint" hidden></div>
  <div id="mnMeterWrap"><div id="mnMeter"><i id="mnGood"></i><i id="mnSweet"></i><b id="mnMark"></b></div><span id="mnTag"></span></div>
  <button id="mnSwing" aria-label="swing the pickaxe">⛏️ STRIKE<small>${coarse ? 'tap here or anywhere' : 'Space / click'}</small></button><div id="mnRes" hidden></div>`;
  const $ = (id) => hud.querySelector('#' + id);
  const el = { lv: $('mnLv'), xp: $('mnXpBar'), rock: $('mnRock'), hp: $('mnHpBar'), combo: $('mnCombo'), call: $('mnCall'), hint: $('mnHint'), meter: $('mnMeterWrap'), good: $('mnGood'), sweet: $('mnSweet'), mark: $('mnMark'), tag: $('mnTag'), swing: $('mnSwing'), res: $('mnRes') };
  const hint = (t) => { el.hint.hidden = !t; if (t && el.hint.textContent !== t) el.hint.textContent = t; };
  const CALLC = { good: '#3fbf62', great: '#f0a030', bad: '#d4483c', info: '#6a5a98', gem: '#3a6cff' };
  function call(text, kind = 'info', sub = '', dur = 1.2) { G.call = { until: G.t + dur }; el.call.innerHTML = `<span class="big" style="background:${CALLC[kind] || CALLC.info}">${esc(text)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}`; el.call.hidden = false; }
  function xpBar() { if (!skills) return; const p = skills.progress('mining'); el.lv.textContent = `Mining Lv ${p.L}`; el.xp.style.width = Math.round(p.frac * 100) + '%'; }
  function hudStats() { const f = G.hpMax ? G.hp / G.hpMax : 0; el.hp.style.width = (f * 100).toFixed(0) + '%'; el.rock.textContent = G.N ? `${G.N.ore.emoji} ${G.N.ore.name}` : ''; el.combo.textContent = G.combo >= 2 ? `🔥 x${G.combo}` : ''; }
  function placeZones() { const tu = G.tu; if (!tu) return; el.good.style.left = ((G.c - G.gw / 2) * 100).toFixed(1) + '%'; el.good.style.width = (G.gw * 100).toFixed(1) + '%'; el.sweet.style.left = ((G.c - tu.sweetW / 2) * 100).toFixed(1) + '%'; el.sweet.style.width = (tu.sweetW * 100).toFixed(1) + '%'; }
  function showTag(txt, color) { el.tag.textContent = txt; el.tag.style.color = color; el.tag.style.left = (G.m * 100).toFixed(1) + '%'; el.tag.style.opacity = 1; G.tagT = 0.55; }
  el.swing.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.swing.classList.add('dn'); swing(); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.swing.addEventListener(ev, () => el.swing.classList.remove('dn'));
  $('mnExit').addEventListener('click', () => stop());
  el.res.addEventListener('click', (e) => { if (e.target.closest('#mnNext')) nextRock(); else if (e.target.closest('#mnDone')) stop(); });
  dom.addEventListener('pointerdown', () => { if (G.on && G.phase === 'mine') swing(); });
  const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!G.on) { if (walkNode && !e.repeat && (e.key === 'x' || e.key === 'X')) { e.preventDefault(); if (canMine(walkNode)) start(walkNode); } return; }
    const k = e.key.toLowerCase(); e.preventDefault(); if (k === 'escape') { stop(); return; } if (e.repeat) return;
    if (G.phase === 'mine' && (k === ' ' || k === 'enter')) swing(); else if (G.phase === 'result' && (k === ' ' || k === 'enter')) nextRock();
  });
  addEventListener('keyup', (e) => { if (G.on && (e.key === ' ' || e.key === 'Enter')) el.swing.classList.remove('dn'); });

  /* ── the game ── */
  const canMine = (N) => !!N && N.regrow <= 0 && !N.grow && lv() >= N.ore.lvl;
  const tuneNow = (N) => tuneFor(N.ore, { pick: perk('pick'), vein: perk('vein'), speed: skills?.speed?.('mining') || 0 });
  function newSweet() { const gw = G.gw, lo = gw / 2 + 0.04, hi = 1 - gw / 2 - 0.04; let c = lo + Math.random() * (hi - lo); for (let i = 0; i < 6 && Math.abs(c - G.m) < 0.16; i++) c = lo + Math.random() * (hi - lo); G.c = c; G.cv = (Math.random() < 0.5 ? -1 : 1) * G.tu.drift; placeZones(); }
  function layout(N) { /* stand on the open (front) side of the rock, facing it */
    const ax = Math.sin(site.yaw), az = Math.cos(site.yaw); const dx = N.x - site.x, dz = N.z - site.z; let ux = ax + dx * 0.15, uz = az + dz * 0.15; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    const D = N.sc * 0.75 + 0.5 + 0.7 * (G.pk || 1); G.mp.set(N.x + ux * D, 0, N.z + uz * D); G.mp.y = groundY(G.mp.x, G.mp.z); G.face = Math.atan2(N.x - G.mp.x, N.z - G.mp.z); G.dir3 = { x: -ux, z: -uz }; G.side = 1; G.side = pickSide(N); }
  function clearView(N) { /* the big back boulders would fill the frame behind the rock you're mining: tuck away the ones near it */ for (const m of backs) m.visible = !N || Math.hypot(m.position.x - N.g.position.x, m.position.z - N.g.position.z) > 4.6; }
  /* phone: hide small plants/bushes/trees sitting between the camera and the rock (they covered the pickaxe tip); restored when mining stops */
  const vegHidden = []; const _vp = new THREE.Vector3(), _vf = new THREE.Vector3();
  function clearVeg(on) { for (const o of vegHidden) o.visible = true; vegHidden.length = 0; if (!on || innerHeight <= innerWidth) return;
    camera.getWorldDirection(_vf); const cp = camera.position;
    const skip = (o) => { for (let q = o; q; q = q.parent) { const n = q.name || ''; if (/^(mineSite|mochi|pet|smithy|blob-shadows|ground|details|farm|sky)/.test(n) || q === mochi?.root) return true; } return false; };
    scene.traverse((o) => { if (!o.isMesh || !o.visible || skip(o)) return; o.getWorldPosition(_vp); const d = _vp.distanceTo(cp); if (d > 7) return; const v = _vp.clone().sub(cp); const along = v.dot(_vf); if (along < -0.5) return; const lat = Math.sqrt(Math.max(0, d * d - along * along)); if (lat > 3.2) return;
      let g = o; while (g.parent && g.parent.parent && g.parent.parent !== scene && g.parent.children.length <= 20) g = g.parent; if (g.visible && !vegHidden.includes(g)) { g.visible = false; vegHidden.push(g); } }); }
  /* phone: the leafy AI tree behind the pickaxe is one instance of a real-world InstancedMesh, so shrink just that instance (and any other instanced tree/bush) while mining */
  const instHidden = []; const _im = new THREE.Matrix4(), _ic = new THREE.Vector3(), _lc = new THREE.Vector3();
  function clearInst(on) { for (const [im, i, m] of instHidden) { im.setMatrixAt(i, m); im.instanceMatrix.needsUpdate = true; } instHidden.length = 0; if (!on || innerHeight <= innerWidth) return;
    camera.getWorldDirection(_vf); const cp = camera.position;
    scene.traverse((o) => { if (!o.isInstancedMesh || !o.visible) return; for (let q = o; q; q = q.parent) { const n = q.name || ''; if (/^(mineSite|mochi|pet|smithy|blob-shadows|ground|farm|sky|bitterroot-backdrop)/.test(n)) return; }
      o.updateMatrixWorld(); const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getCenter(_lc); const h = g.boundingBox.max.y - g.boundingBox.min.y;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _im); _ic.copy(_lc).applyMatrix4(_im).applyMatrix4(o.matrixWorld); const sc = new THREE.Vector3().setFromMatrixScale(_im); if (h * sc.y < 0.9) continue;
        const v = _ic.clone().sub(cp); const along = v.dot(_vf); if (along < 0.5 || along > 30) continue; const lat = Math.sqrt(Math.max(0, v.lengthSq() - along * along)); if (lat > 1.6 + along * 0.42 + Math.max(sc.x, sc.z) * 0.6) continue;
        instHidden.push([o, i, _im.clone()]); const z = _im.clone().scale(new THREE.Vector3(0.0001, 0.0001, 0.0001)); o.setMatrixAt(i, z); }
      if (instHidden.some((e) => e[0] === o)) o.instanceMatrix.needsUpdate = true; }); }
  function beginRock(N) {
    clearView(N);
    G.N = N; G.tu = tuneNow(N); G.hpMax = G.hp = G.tu.hp; G.swingK = G.tu.swingK; G.gw = G.tu.goodW; G.m = 0.04; G.dir = 1; G.cool = 0; G.intro = 1.0; G.swings = G.hits = G.perfects = G.goods = G.misses = G.run = G.combo = G.best = G.bonus = G.gems = G.got = 0; G.swingT = -1; G.result = null; G.phase = 'mine'; G.call = null; el.call.hidden = true; G.first = false; G.pending = null;
    setPickLook(); layout(N); pose(); G.hitA = solveHit(); newSweet(); el.res.hidden = true; el.meter.hidden = false; el.swing.hidden = false; el.tag.style.opacity = 0; hint(coarse ? 'tap STRIKE (or anywhere) when the marker is on the ✨ vein' : 'press Space (or click) when the marker is on the ✨ vein'); hudStats(); xpBar(); snapCam();
  }
  function swing() {
    if (!G.on || G.phase !== 'mine' || G.cool > 0 || G.intro > 0) return;
    const q = qualityOf(G.m, G.c, G.tu.sweetW, G.gw); G.swings++; G.cool = 0.64 / G.swingK; G.swingT = 0; G.pending = { t: 0.18 / G.swingK, q }; sfx('click');
    showTag(q === 'perfect' ? 'PERFECT!' : q === 'good' ? 'good' : 'miss', q === 'perfect' ? '#fff08a' : q === 'good' ? '#ffe37a' : '#ff8a7a');
    G.run = q === 'miss' ? G.run + 1 : 0; G.gw = G.run >= 2 ? Math.min(0.9, G.tu.goodW * 1.35) : G.tu.goodW; placeZones(); hint('');
  }
  const _rp = new THREE.Vector3(); const rockPoint = () => _rp.set(G.N.x + G.dir3.x * -G.N.sc * 0.7, G.N.y + G.N.sc * 0.9, G.N.z + G.dir3.z * -G.N.sc * 0.7);
  function impact(q) {
    const N = G.N, p = rockPoint().clone(); G.shake = Math.max(G.shake, q === 'perfect' ? 0.5 : 0.25);
    if (q === 'miss') { G.misses++; G.combo = 0; sfx('clonk'); puff('dust', p, 2, 0.5); call('clonk…', 'bad', G.run >= 2 ? 'steady… the vein is a bit wider now' : '', 0.7); N.shake = 0.15; }
    else if (q === 'good') { G.goods++; G.hits++; G.hp = Math.max(0, G.hp - 1); sfx('clink'); chipBurst(p, 6, N.ore.rock); puff('spark', p, 3, 0.8); N.shake = 0.5; mochi.flap?.(0.35); }
    else { G.perfects++; G.hits++; G.combo++; G.best = Math.max(G.best, G.combo); G.hp = Math.max(0, G.hp - 2); sfx('clink'); sfx('ping'); chipBurst(p, 10, N.ore.rock, 1.3); chipBurst(p, 5, N.ore.ore, 1.2); puff('spark', p, 6, 1.2); puff('star', p, 3, 1); N.shake = 1; mochi.flap?.(0.6);
      const gemC = Math.min(0.2, 0.02 + perk('gem')); if (Math.random() < gemC) { G.gems++; ST.gems++; call('💎 GEM!', 'gem', 'a sparkly bonus gem', 1.1); sfx('tink'); }
      else if (G.combo % 3 === 0) { G.bonus++; call(`COMBO x${G.combo}!`, 'great', '+1 bonus ore', 1.0); sfx('tink'); } else call('PERFECT!', 'good', G.combo >= 2 ? `combo x${G.combo}` : '', 0.7); }
    if (q !== 'miss' && G.hp > 0 && G.hp <= G.hpMax * 0.34 && !G.warned) { G.warned = true; sfx('crack'); }
    hudStats(); if (G.hp <= 0 && q !== 'miss') breakRock();
  }
  function breakRock() {
    const N = G.N; G.phase = 'break'; G.breakT = 0; G.warned = false; el.meter.hidden = true; el.swing.hidden = true; hint('');
    const extra = Math.floor(perk('oreyield') + Math.random() * 0.999); const total = 1 + G.bonus + extra; G.extra = extra; G.got = total; G.first = !(ST.ores[N.ore.id] > 0);
    ST.ores[N.ore.id] = (ST.ores[N.ore.id] | 0) + total; ST.rocks++; saveMine(ST); refreshShelf();
    sfx('crack'); call('CRACK!', 'great', `+${total} ${N.ore.emoji} ${N.ore.name}`, 1.6); mochi.hop?.(0.55); mochi.flap?.(1);
    const p = rockPoint().clone(); chipBurst(p, 24, N.ore.rock, 1.6); chipBurst(p, 12, N.ore.ore, 1.5); puff('dust', p, 8, 1.6); puff('star', p, 6, 1.4);
    N.regrow = 10; /* was 45 s */ N.body.visible = false; for (const c of N.chunks) c.visible = false;
    if (!N.rubble) { const g = new THREE.Group(); for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(RG, N.rm); const s = N.sc * (0.22 + k * 0.05); m.scale.setScalar(s); m.position.set((k - 1.5) * N.sc * 0.4, s * 0.5, ((k * 7) % 3 - 1) * N.sc * 0.3); m.rotation.set(k, k * 2, 0); g.add(m); } N.g.add(g); N.rubble = g; } N.rubble.visible = true;
  }
  function finish() {
    G.phase = 'result'; const N = G.N; let xp = xpForRock({ id: N.ore.id, swings: G.swings, perfects: G.perfects, hits: G.hits, misses: G.misses, bonus: G.bonus + G.gems }); if (G.first) xp += Math.round(N.ore.xp * 0.5); /* first find of an ore */
    const res = skills ? skills.grant('mining', xp, { src: 'minegame' }) : null; const score = G.perfects * 30 + G.goods * 15 + G.best * 20 + G.got * 25 + G.gems * 60 + (G.misses === 0 ? 100 : 0); const nb = score > ST.best; if (nb) { ST.best = score; saveMine(ST); }
    G.result = { score, xp, gain: res?.gain ?? xp, ore: N.ore.id, got: G.got, gems: G.gems, before: res?.before ?? 1, after: res?.after ?? 1, first: G.first };
    try { act('mine', { ore: N.ore.id, got: G.got, n: G.got, gems: G.gems, perfects: G.perfects }); if (G.gems) act('gem', { n: G.gems }); } catch { /* extras are optional */ }
    const title = G.misses === 0 && G.swings > 0 ? '🌟 Flawless strike!' : G.perfects >= G.swings * 0.6 ? '⛏️ Nice mining!' : '🪨 Cracked it!'; const p = skills ? skills.progress('mining') : { L: 1 }; const up = res && res.after > res.before; const nxt = pickRock(N); const pk = pickFor(lv());
    const found = ORES.filter((o) => ST.ores[o.id] > 0).length;
    el.res.innerHTML = `<h3>${title}</h3><div class="mnRow">${N.ore.emoji} ${esc(N.ore.name)}<span class="v">${G.swings} strike${G.swings === 1 ? '' : 's'} · ${pk[1]}</span></div>
      <div class="mnRow">🎯 Perfect strikes<span class="v">${G.perfects} / ${G.swings}${G.best >= 2 ? ` · best combo x${G.best}` : ''}</span></div>
      <div class="mnRow">🪨 Ore<span class="v">+${G.got}${G.bonus ? ` (${G.bonus} combo)` : ''}${G.extra ? ' · lucky!' : ''}${G.gems ? ` · 💎 +${G.gems}` : ''} · have ${ST.ores[N.ore.id]}</span></div>
      <div class="mnSub">🗄️ rock shelf ${found}/${ORES.length}${G.first ? ` · <b>first ${esc(N.ore.name)}! +${Math.round(N.ore.xp * 0.5)} bonus xp</b>` : ''}</div><div class="mnCol">${ORES.map((o) => `<span class="${ST.ores[o.id] > 0 ? 'got' : ''}" title="${esc(o.name)}: ${ST.ores[o.id] | 0}">${o.emoji}</span>`).join('')}</div>
      <div class="mnXpLine">+<b>${G.result.gain}</b> Mining XP${res?.lucky ? ' 🍀' : ''}</div><div class="mnSub">${up ? `🎉 level up! Mining ${res.before} → ${res.after}` : `Mining level ${p.L}${p.next ? ` · ${Math.round(p.toNext)} xp to next` : ''}`}${nb ? ' · ⭐ new best score ' + score : ''}</div>
      <div class="mnRes2"><button class="mnGo" id="mnNext" ${nxt ? '' : 'disabled'}>${nxt ? `⛏️ Next: ${esc(nxt.ore.name)}` : '🪨 rocks are regrowing'}</button><button class="mnGo alt" id="mnDone">Done</button></div>`;
    el.res.hidden = false; sfx('ping'); hudStats();
  }
  const pickRock = (not) => { const ok = nodes.filter((N) => N !== not && canMine(N)); if (!ok.length) return null; ok.sort((a, b) => b.ore.lvl - a.ore.lvl); return ok[0]; };
  function nextRock() { if (G.phase !== 'result') return; const N = pickRock(G.N); if (!N) return; beginRock(N); clearVeg(true); clearInst(true); sfx('click'); }

  /* ── camera: from the side and a bit in front, so Mochi, the rock and the swing all show above the meter ── */
  const _cp = new THREE.Vector3(), _ct = new THREE.Vector3(), _sh = new THREE.Vector3(); let shakeOn = false;
  /* camera side: on tall phone screens shoot from the far side of the rock, where a leafy tree stood right in front of the lens and hid the node */
  function pickSide() { return innerHeight > innerWidth ? -1 : 1; }
  function camGoal() {
    const N = G.N; if (!N) return; const tall = innerHeight > innerWidth; const dx = G.dir3.x, dz = G.dir3.z; const px = dz * G.side, pz = -dx * G.side; const mx = (N.x + G.mp.x) / 2, mz = (N.z + G.mp.z) / 2; const gy = Math.min(N.y, G.mp.y);
    const res = G.phase === 'result'; const dist = (tall ? 8.2 : 6.0) + (res ? 0.8 : 0); const up = (tall ? 3.0 : 2.2) + (res ? 0.6 : 0);
    _cp.set(mx + px * dist - dx * 2.0, gy + up, mz + pz * dist - dz * 2.0); const cg = groundY(_cp.x, _cp.z); _cp.y = Math.max(_cp.y, cg + 1.0);
    _ct.set(mx, gy + (tall ? 0.5 : 0.9) - (res ? (tall ? 1.8 : 0.9) : 0), mz);
  }
  function snapCam() { camGoal(); camera.position.copy(_cp); controls.target.copy(_ct); camera.lookAt(_ct); shakeOn = false; }

  /* ── enter / leave ── */
  let saved = null, btn = null;
  function start(which) {
    if (G.on) return false; const b = document.body.classList; if (['fishing', 'cooking', 'skating', 'boating', 'chopping'].some((k) => b.contains(k))) return false;
    let N = which && typeof which === 'object' ? which : typeof which === 'string' ? nodes.find((q) => q.ore.id === which) : null; if (!canMine(N)) N = pickRock(null);
    if (!N) { _say(nodes.some((q) => q.regrow <= 0) ? 'these rocks are too tough for my pickaxe. Mining levels unlock them' : 'the rocks are regrowing. back soon 🪨', 3); return false; }
    hideWalkup(); G.fromWalk = !!walk?.on; saved = { pos: camera.position.clone(), tgt: controls.target.clone(), q: camera.quaternion.clone(), en: controls.enabled, auto: controls.autoRotate, order: mochi.root.rotation.order, mpos: mochi.root.position.clone(), myaw: mochi.root.rotation.y, walkOn: !!walk?.on, wyaw: walk?.yaw ?? 0, wpitch: walk?.pitch ?? 0 };
    G.on = true; document.body.classList.add('mining'); hud.hidden = false; btn?.classList.add('on'); try { if (life?.current) life.cancel(); } catch { /* keep going */ }
    controls.autoRotate = false; controls.enabled = false; onEnter(); mochi.root.rotation.set(0, mochi.root.rotation.y, 0); measure(); pickaxe.visible = true;
    beginRock(N); pose(); clearVeg(true); clearInst(true); return true;
  }
  function stop() {
    if (!G.on) return; clearView(null); clearVeg(false); clearInst(false); const sv = saved; saved = null; G.on = false; G.phase = 'off'; hud.hidden = true; document.body.classList.remove('mining'); btn?.classList.remove('on'); pickaxe.visible = false; G.pending = null; for (const c of chips) { c.life = 0; c.m.visible = false; } for (const q of sprites) { q.life = 0; q.sp.visible = false; }
    const r = mochi.root; r.rotation.set(0, r.rotation.y, 0); if (sv) r.rotation.order = sv.order;
    if (sv) { controls.enabled = sv.en; controls.autoRotate = sv.auto; camera.position.copy(sv.pos); controls.target.copy(sv.tgt); camera.quaternion.copy(sv.q); controls.update(); if (sv.walkOn) { walk.set(true); walk.yaw = sv.wyaw; walk.pitch = sv.wpitch; } }
    onExit();
  }
  { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'mineBtn'; btn.title = 'mine ore at the rocky outcrop'; btn.innerHTML = '⛏️<span class="fl"> mine</span>'; btn.setAttribute('aria-label', 'mining game'); btn.addEventListener('click', (e) => { e.currentTarget.blur(); G.on ? stop() : start(); });
    const after = document.getElementById('chopBtn') || document.getElementById('boatBtn'); tools.insertBefore(btn, after ? after.nextSibling : tools.firstChild); } }
  const walkBtn = document.createElement('button'); walkBtn.id = 'mineWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true; walkBtn.innerHTML = '<span class="wt">⛏️ mine?</span><small></small>'; (document.getElementById('app') || document.body).appendChild(walkBtn);
  let walkNode = null, walkKey = '';
  const hideWalkup = () => { walkNode = null; walkBtn.hidden = true; };
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); if (!G.on && canMine(walkNode)) start(walkNode); });
  function updateWalkup() {
    const p = walk?.pos; const b = document.body.classList; if (!walk?.on || !p || ['fishing', 'cooking', 'skating', 'boating', 'chopping'].some((k) => b.contains(k))) { if (!walkBtn.hidden) hideWalkup(); return; }
    let best = null, bd = 1.8; for (const N of nodes) { const d = Math.hypot(p.x - N.x, p.z - N.z) - N.sc; if (d < bd) { bd = d; best = N; } } walkNode = best; walkBtn.hidden = !best; if (!best) return;
    const ok = canMine(best), regrow = best.regrow > 0 || !!best.grow; const key = best.ore.id + ok + regrow; if (key !== walkKey) { walkKey = key; walkBtn.classList.toggle('dim', !ok);
      walkBtn.querySelector('.wt').textContent = regrow ? `🪨 ${best.ore.name} is regrowing` : ok ? `⛏️ mine ${best.ore.name}?` : `🔒 ${best.ore.name}`;
      walkBtn.querySelector('small').textContent = regrow ? 'try another rock' : ok ? `${coarse ? 'tap' : 'click or press X'} · ${best.ore.xp} xp` : `needs Mining level ${best.ore.lvl} (you are ${lv()})`; }
  }
  function update(dt, t) {
    for (const N of nodes) { if (N.regrow > 0) { N.regrow -= dt; if (N.regrow <= 0) { N.regrow = 0; N.body.visible = true; for (const c of N.chunks) c.visible = true; if (N.rubble) N.rubble.visible = false; N.g.scale.setScalar(0.3); N.grow = 0.3; } } if (N.grow) { N.grow = Math.min(1, N.grow + dt * 0.8); N.g.scale.setScalar(N.grow); if (N.grow >= 1) N.grow = 0; }
      if (N.shake > 0) { N.shake = Math.max(0, N.shake - dt * 3); N.body.position.x = Math.sin(t * 50) * 0.02 * N.shake; } if (N.ore.gem) for (const c of N.chunks) c.rotation.y += dt * 0.6; }
    if (!G.on) { updateWalkup(); stepFx(dt);
      return; }
    hideWalkup(); dt = Math.min(dt, 0.1); G.t += dt;
    if (!G.frozen) {
      G.intro = Math.max(0, G.intro - dt);
      if (G.phase === 'mine') {
        if (G.cool > 0) { G.cool -= dt; if (G.cool <= 0) { G.cool = 0; newSweet(); } }
        else if (G.intro <= 0) { G.m += G.dir * G.tu.mSpeed * dt; if (G.m >= 1) { G.m = 1; G.dir = -1; } else if (G.m <= 0) { G.m = 0; G.dir = 1; } }
        if (G.cv) { const lo = G.gw / 2 + 0.02, hi = 1 - G.gw / 2 - 0.02; G.c += G.cv * dt; if (G.c < lo || G.c > hi) { G.c = Math.max(lo, Math.min(hi, G.c)); G.cv = -G.cv; } placeZones(); } /* silver and up: the vein drifts */
      }
      if (G.pending) { G.pending.t -= dt; if (G.pending.t <= 0) { const q = G.pending.q; G.pending = null; if (G.phase === 'mine') impact(q); } }
      if (G.swingT >= 0) G.swingT += dt * G.swingK;
      if (G.phase === 'break') { G.breakT += dt; if (G.breakT > 1.4) finish(); }
    }
    el.mark.style.left = (G.m * 100).toFixed(1) + '%'; if (G.tagT > 0) { G.tagT -= dt; if (G.tagT <= 0) el.tag.style.opacity = 0; }
    if (G.shake > 0 && !G.frozen) G.shake = Math.max(0, G.shake - dt * 2);
    if (shakeOn) camera.position.sub(_sh);
    camGoal(); const k = Math.min(1, dt * 4); camera.position.lerp(_cp, k); controls.target.lerp(_ct, k); camera.lookAt(controls.target);
    if (G.shake > 0) { const a = G.shake * G.shake * 0.12; _sh.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a); camera.position.add(_sh); shakeOn = true; } else shakeOn = false;
    if (G.call && G.t > G.call.until && G.phase !== 'result') { G.call = null; el.call.hidden = true; }
    if (G.phase === 'result') { el.call.hidden = !G.call; el.call.style.top = 'auto'; el.call.style.bottom = `calc(${(el.res.offsetHeight || 340) + 26}px + env(safe-area-inset-bottom))`; } else if (el.call.style.bottom) { el.call.style.bottom = ''; el.call.style.top = ''; }
    if (!G.frozen) stepFx(dt);
  }
  return {
    get on() { return G.on; }, get phase() { return G.phase; }, get y() { return null; }, get face() { return G.face; }, get state() { return G; }, get walkupOn() { return !walkBtn.hidden; }, get store() { return ST; },
    start, stop, update, pose, nodes, site: site3, shelf, /* smith.js + Biscuit use these */
    addOre(id, n = 1) { if (!oreOf(id)) return false; ST.ores[id] = (ST.ores[id] | 0) + n; saveMine(ST); refreshShelf(); return true; },
    spendOre(id, n = 1) { if ((ST.ores[id] | 0) < n) return false; ST.ores[id] -= n; saveMine(ST); refreshShelf(); return true; },
    oreCount(id) { return ST.ores[id] | 0; },
    debug: {
      freeze: (v = true) => { G.frozen = v; }, snap: () => snapCam(),
      hit: (q = 'perfect') => { G.cool = 0; G.intro = 0; const tu = G.tu; G.m = q === 'perfect' ? G.c : q === 'good' ? G.c + (tu.sweetW / 2 + 0.03) : (G.c > 0.5 ? 0.02 : 0.98); G.m = Math.max(0, Math.min(1, G.m)); swing(); },
      advance: (sec) => { const n = Math.round(sec / 0.02); for (let i = 0; i < n; i++) update(0.02, G.t); },
      geo: () => { pose(); const hb = new THREE.Box3().setFromObject(pickaxe); const N = G.N; return { hand: handWorld(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)), pickBB: [hb.min.toArray().map((v) => +v.toFixed(2)), hb.max.toArray().map((v) => +v.toFixed(2))], rock: [+N.x.toFixed(2), +N.y.toFixed(2), +N.z.toFixed(2), +N.sc.toFixed(2)], mp: G.mp.toArray().map((v) => +v.toFixed(2)), hitA: +(G.hitA || 0).toFixed(2), mH: G.mH, mD: G.mD }; },
    },
  };
}

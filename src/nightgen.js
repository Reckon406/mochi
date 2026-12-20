// 🪵 Wood generator + powered night lights + woodcutting (Dec 2026)
// The loop: Mochi (or you, in walk mode) crosses the ford to the wood yard on the far bank, chops trees (Woodcutting xp) or takes logs from the pile,
// carries them back across the river and feeds the wood-burning generator. While it has fuel, ~30 lamp posts all around the island glow at night
// (dark when it runs out). Everything is local to the visitor's browser. No network, no accounts.
import * as THREE from 'three';
import { DOCK, ZONES, BRIDGE, groundY, onIslet, bridgeParam, WATER_Y } from './layout.js';
import { girlHome, terrainH } from './landscape.js';
import { walkH } from './controls.js';

const KEY = 'mochi.gen.v1';
const FUEL_MAX = 1800;            // seconds of burn the hopper holds (30 min)
const START_FUEL = 150;           // first visit ever: the generator has a couple of minutes in it so the lamps get shown off
export const TREES = [
  { id: 'pine',  name: 'pine',  lvl: 1,  xp: 25,  fuel: 240, t: 1.0, trunk: 0x6b4a2e, crown: 0x2f5d3a, kind: 'cone',  h: 4.4 },
  { id: 'birch', name: 'birch', lvl: 10, xp: 45,  fuel: 300, t: 1.2, trunk: 0xe6e0d0, crown: 0x8fb85a, kind: 'round', h: 4.8 },
  { id: 'oak',   name: 'oak',   lvl: 25, xp: 80,  fuel: 420, t: 1.5, trunk: 0x5a3c24, crown: 0x4f7f38, kind: 'big',   h: 5.2 },
  { id: 'cedar', name: 'cedar', lvl: 45, xp: 140, fuel: 600, t: 1.9, trunk: 0x8a4a30, crown: 0x1f4a35, kind: 'cone2', h: 6.6 },
  { id: 'yew',   name: 'yew',   lvl: 60, xp: 220, fuel: 840, t: 2.4, trunk: 0x4a3426, crown: 0x22402c, kind: 'big',   h: 5.8 },
];
const PILE_FUEL = 200;            // a log from the pile: always allowed, no xp
const CARRY_BASE = 2;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createNightGen({ scene, camera, mochi, walk, skills, say, music, sky, controls, avoid, miniOn = () => false, isBusy = () => false, params, tier = 2, lite = false, isMobile = false, onRunEnd = () => {}, onRunStart = () => {} }) {
  const group = new THREE.Group(); group.name = 'nightgen'; scene.add(group);
  const V3 = THREE.Vector3;
  const G = girlHome();
  const dirx = DOCK.dx, dirz = DOCK.dz, perx = -DOCK.dz, perz = DOCK.dx;
  const yardAt = (u, v) => ({ x: G.land.x + dirx * u + perx * v, z: G.land.z + dirz * u + perz * v });
  const fy = (x, z) => Math.max(terrainH(x, z), WATER_Y + 0.12);
  const stand = (x, z) => walkH(x, z) ?? groundY(x, z);

  /* ─── state ─── */
  const S = { fuel: START_FUEL, carried: [], chopped: 0, delivered: 0, lampLevel: 0 };
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') { S.fuel = Math.max(0, Math.min(FUEL_MAX, (+j.fuel || 0) - Math.max(0, (Date.now() - (+j.at || Date.now())) / 1000))); S.delivered = j.delivered | 0; S.chopped = j.chopped | 0; } } catch { /* fresh */ }
  if (params.get('gen') === 'on') S.fuel = FUEL_MAX * 0.6; else if (params.get('gen') === 'off') S.fuel = 0;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ fuel: S.fuel, at: Date.now(), delivered: S.delivered, chopped: S.chopped })); } catch { /* private mode */ } };
  let saveT = 0;
  const lv = (sk = 'woodcutting') => skills?.level?.(sk) ?? 1;
  const perk = (k) => skills?.perk?.(k) || 0;
  const carryMax = () => CARRY_BASE + Math.floor(perk('carry'));
  const burnRate = () => 1 / (1 + Math.min(1, perk('burn')));  // seconds of fuel used per second

  /* ─── materials + helpers ─── */
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const M = { iron: mat(0x353a40, { roughness: 0.55, metalness: 0.6 }), ironL: mat(0x59616a, { roughness: 0.5, metalness: 0.6 }), wood: mat(0x8a5a36), woodD: mat(0x5e3b22), bark: mat(0x7b5636, { roughness: 1 }), cut: mat(0xd9b57a, { roughness: 0.9 }),
    stone: mat(0x8f8a84, { roughness: 1 }), post: mat(0x4a3322, { roughness: 0.9 }), brass: mat(0xb88a3a, { roughness: 0.4, metalness: 0.7 }) };
  const sh = (o) => { o.castShadow = true; o.receiveShadow = true; return o; };
  const logGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.75, 8); logGeo.rotateZ(Math.PI / 2);
  const capGeo = new THREE.CircleGeometry(0.095, 8); const capM = new THREE.MeshStandardMaterial({ color: 0xd9b57a, roughness: 0.9, side: THREE.DoubleSide });
  const mkLog = (barkColor = 0x7b5636) => { const g = new THREE.Group(); const b = sh(new THREE.Mesh(logGeo, mat(barkColor, { roughness: 1 }))); g.add(b);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(capGeo, capM); c.position.x = s * 0.376; c.rotation.y = Math.PI / 2; g.add(c); } return g; };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { tex: t, ctx: x, canvas: c }; };
  const signBoard = (text, sub, w = 1.7, h = 0.62) => { const t = canvasTex(512, Math.round(512 * h / w), (x, W, H) => { x.fillStyle = '#7a5230'; x.fillRect(0, 0, W, H); x.strokeStyle = '#3d2814'; x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10); x.fillStyle = '#fff1cf'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `800 ${sub ? 58 : 70}px system-ui, sans-serif`; x.fillText(text, W / 2, sub ? H * 0.38 : H / 2); if (sub) { x.font = `700 34px system-ui, sans-serif`; x.fillStyle = '#ffe3a0'; x.fillText(sub, W / 2, H * 0.74); } });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.9 })); return m; };
  const radialTex = canvasTex(128, 128, (x, W, H) => { const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); });
  const puffTex = canvasTex(64, 64, (x, W, H) => { const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2); g.addColorStop(0, 'rgba(230,230,230,.9)'); g.addColorStop(1, 'rgba(200,200,200,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); });

  /* ═════════ the generator: a wood-fired iron burner with chimney, flywheel, hopper and a fuel sign ═════════ */
  const GEN = { x: -16.6, z: 21.6 }; GEN.y = groundY(GEN.x, GEN.z); GEN.yaw = Math.atan2(-GEN.x, -GEN.z); // faces the island centre
  const gen = new THREE.Group(); gen.position.set(GEN.x, GEN.y, GEN.z); gen.rotation.y = GEN.yaw; group.add(gen);
  const add = (geo, m, x, y, z, parent = gen) => { const o = sh(new THREE.Mesh(geo, m)); o.position.set(x, y, z); parent.add(o); return o; };
  add(new THREE.BoxGeometry(2.3, 0.16, 1.7), M.stone, 0, 0.06, 0);
  add(new THREE.BoxGeometry(1.35, 1.15, 0.95), M.iron, 0, 0.78, 0);                 // boiler body
  add(new THREE.BoxGeometry(1.5, 0.12, 1.08), M.ironL, 0, 1.4, 0);                  // lid
  add(new THREE.CylinderGeometry(0.15, 0.17, 1.9, 12), M.ironL, 0.35, 2.28, -0.1);   // chimney
  add(new THREE.CylinderGeometry(0.28, 0.2, 0.14, 12), M.iron, 0.35, 3.28, -0.1);   // chimney cap
  add(new THREE.BoxGeometry(0.62, 0.55, 0.5), M.iron, -0.5, 1.76, 0.1).rotation.z = 0.12;            // hopper
  add(new THREE.BoxGeometry(0.5, 0.06, 0.4), M.woodD, -0.5, 2.06, 0.1).rotation.z = 0.12;
  const wheel = new THREE.Group(); wheel.position.set(0.82, 0.95, 0); gen.add(wheel);                // flywheel on the side
  { const r = sh(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 20), M.brass)); r.rotation.y = Math.PI / 2; wheel.add(r);
    for (let i = 0; i < 4; i++) { const sp = sh(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.05), M.brass)); sp.rotation.x = (i * Math.PI) / 4; wheel.add(sp); } add(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 10), M.iron, 0, 0, 0, wheel).rotation.z = Math.PI / 2; }
  const fireMat = new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: 0xff7a1e, emissiveIntensity: 0.05, roughness: 0.6 });
  const fireDoor = add(new THREE.BoxGeometry(0.62, 0.46, 0.06), fireMat, 0, 0.62, 0.5);               // glowing firebox window
  add(new THREE.BoxGeometry(0.72, 0.56, 0.05), M.ironL, 0, 0.62, 0.47);
  // ember lamps: 5 bulbs across the top show the fuel level
  const fuelBulbs = []; for (let i = 0; i < 5; i++) { const b = sh(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, emissive: 0xffa040, emissiveIntensity: 0, roughness: 0.4 }))); b.position.set(-0.45 + i * 0.22, 1.08, 0.5); gen.add(b); fuelBulbs.push(b); }
  // status sign on a pole in front
  const stat = canvasTex(512, 192, () => {}); const statMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshStandardMaterial({ map: stat.tex, roughness: 0.9, emissive: 0xffffff, emissiveMap: stat.tex, emissiveIntensity: 0.0 }));
  statMesh.scale.setScalar(0.85); statMesh.position.set(1.75, 1.15, 1.25); statMesh.rotation.set(-0.12, -0.55, 0); gen.add(statMesh); add(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), M.post, 1.55, 0.6, 1.2); add(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), M.post, 1.95, 0.6, 1.2);
  let statKey = '';
  function drawStatus(force) {
    const on = S.fuel > 0; const key = `${on}|${Math.floor(S.fuel / 3)}|${S.carried.length}`; if (!force && key === statKey) return; statKey = key; const x = stat.ctx, W = 512, H = 192;
    x.fillStyle = '#6a4626'; x.fillRect(0, 0, W, H); x.strokeStyle = '#2f1e0f'; x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff1cf'; x.font = '800 44px system-ui, sans-serif'; x.fillText('⚙ WOOD GENERATOR', W / 2, 46);
    x.fillStyle = '#2a1a0c'; x.fillRect(40, 84, W - 80, 30); x.fillStyle = on ? '#ffb347' : '#6b5a48'; x.fillRect(44, 88, Math.max(0, (W - 88) * Math.min(1, S.fuel / FUEL_MAX)), 22);
    x.fillStyle = on ? '#ffe9b8' : '#ffb0a0'; x.font = '700 34px system-ui, sans-serif'; x.fillText(on ? `🔥 running · ${mmss(S.fuel)} of fuel` : '🪵 out of wood · lights off', W / 2, 146);
    stat.tex.needsUpdate = true;
  }
  // visible log rack: one log per ~4 min of fuel
  const rack = new THREE.Group(); rack.position.set(-1.65, 0.25, 0.2); gen.add(rack); const rackLogs = [];
  for (let i = 0; i < 8; i++) { const l = mkLog(i % 2 ? 0x7b5636 : 0x6b4a2e); const row = i < 4 ? 0 : 1; const col = i < 4 ? i : i - 4; l.position.set(0, row * 0.2 + 0.1, (col - (row ? 1.5 : 1.5)) * 0.2 + (row ? 0.1 : 0)); l.rotation.y = Math.PI / 2; l.scale.set(0.8, 1, 1); rack.add(l); rackLogs.push(l); }
  add(new THREE.BoxGeometry(0.1, 0.55, 0.9), M.woodD, -0.45, 0.2, 0, rack); add(new THREE.BoxGeometry(0.1, 0.55, 0.9), M.woodD, 0.45, 0.2, 0, rack);
  const fireLight = new THREE.PointLight(0xff8a30, 0, 9, 1.6); fireLight.position.set(0, 0.7, 1.2); gen.add(fireLight);
  // chimney smoke
  const smoke = []; for (let i = 0; i < 7; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex.tex, transparent: true, depthWrite: false, opacity: 0, color: 0xd8d8d8 })); sp.userData.t = i / 7; group.add(sp); smoke.push(sp); }
  const chimneyTop = new V3(); gen.updateMatrixWorld(true); chimneyTop.set(0.35, 3.35, -0.1); gen.localToWorld(chimneyTop);
  const genSign = new THREE.Group(); { const p = add(new THREE.CylinderGeometry(0.06, 0.07, 1.9, 6), M.post, 0, 0.95, 0, genSign); const b = signBoard('WOOD ➜', 'across the ford', 1.5, 0.55); b.position.set(0, 1.7, 0.08); genSign.add(b); const b2 = b.clone(); b2.rotation.y = Math.PI; b2.position.z = -0.08; genSign.add(b2);
    const q = yardAt(6, -5); const hx = q.x - DOCK.x0, hz = q.z - DOCK.z0; genSign.position.set(DOCK.x0 + dirx * -1.2 + perx * 2.4 - 0 * hz, 0, DOCK.z0 + dirz * -1.2 + perz * 2.4); genSign.position.y = groundY(genSign.position.x, genSign.position.z); genSign.rotation.y = Math.atan2(dirx, dirz) + Math.PI / 2 * 0; group.add(genSign); }

  /* ═════════ the wood yard on the far bank ═════════ */
  const yard = new THREE.Group(); yard.name = 'woodyard'; group.add(yard);
  const trees = [];
  function buildTree(def, x, z, sc = 1) {
    const root = new THREE.Group(); root.position.set(x, fy(x, z), z); yard.add(root);
    const top = new THREE.Group(); root.add(top);
    const H = def.h * sc, tr = 0.2 * sc * (def.kind === 'big' ? 1.35 : 1);
    const trunk = sh(new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.75, tr, H * (def.kind === 'big' ? 0.55 : 0.7), 8), mat(def.trunk, { roughness: 1 }))); trunk.position.y = H * (def.kind === 'big' ? 0.275 : 0.35); top.add(trunk);
    const cm = mat(def.crown, { roughness: 0.95, flatShading: true });
    // keep a clear trunk up to ~2.6 m so walk-mode eye height (1.75 m) looks at bark, not leaves
    if (def.kind === 'cone' || def.kind === 'cone2') { const n = def.kind === 'cone2' ? 4 : 3; const coneH = H * 0.36; const firstY = 2.7 + coneH * 0.5; for (let i = 0; i < n; i++) { const c = sh(new THREE.Mesh(new THREE.ConeGeometry((1.05 - i * 0.2) * sc * (def.kind === 'cone2' ? 0.85 : 1), coneH, 9), cm)); c.position.y = firstY + i * coneH * 0.48; top.add(c); } }
    else { const R = (def.kind === 'big' ? 1.55 : 1.15) * sc; for (const [dx, dy, dz, k] of [[0, 0.84, 0, 1], [0.7, 0.78, 0.2, 0.7], [-0.6, 0.80, -0.3, 0.75], [0.1, 0.96, -0.5, 0.6]]) { const c = sh(new THREE.Mesh(new THREE.IcosahedronGeometry(R * k, 1), cm)); c.position.set(dx * R * 0.6, Math.max(H * dy, 2.7 + R * k), dz * R * 0.6); top.add(c); } }
    if (def.id === 'yew') { const bm = new THREE.MeshStandardMaterial({ color: 0x9a2b2b, roughness: 0.6 }); for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), bm); const a = i * 2.4; b.position.set(Math.cos(a) * 1.2 * sc, H * (0.6 + (i % 3) * 0.1), Math.sin(a) * 1.2 * sc); top.add(b); } }
    const stump = sh(new THREE.Mesh(new THREE.CylinderGeometry(tr * 0.95, tr * 1.1, 0.34 * sc, 8), mat(def.trunk, { roughness: 1 }))); stump.position.y = 0.17 * sc; stump.visible = false; root.add(stump);
    const cutTop = new THREE.Mesh(new THREE.CircleGeometry(tr * 0.95, 8), capM); cutTop.rotation.x = -Math.PI / 2; cutTop.position.y = 0.345 * sc; stump.add(cutTop); cutTop.position.y = 0.17 * sc + 0.002;
    const T = { def, root, top, stump, x, z, standing: true, fell: 0, regrow: 0, sc, lean: Math.random() * 6.28, shake: 0 }; trees.push(T); return T;
  }
  // layout: a little woodlot a few metres past the landing, set off to one side of the cottage
  const TREE_SPOTS = [[0, 6.5, -7.5], [1, 9.5, -10.0], [2, 12.5, -6.5], [3, 14.5, -11.5], [4, 17.0, -8.5], [0, 8.5, -13.5]];
  // more choppable trees: 3 extra per kind so every tier has 4-5 trees (21 total), spaced >= ~2.9 m on walkable far-bank ground
  TREE_SPOTS.push([0, 4, -12], [0, 3, -8.5], [0, 6.5, -10.5], [1, 5.5, -18], [1, 4.5, -15], [1, 9, -17.5], [2, 9, -4], [2, 9.5, -7], [2, 13, -3], [3, 12.5, -16], [3, 11.5, -12.5], [3, 17, -3], [4, 22.5, -3], [4, 21, -7], [4, 18, -11.5]);
  for (const [i, u, v] of TREE_SPOTS) { const p = yardAt(u, v); buildTree(TREES[i], p.x, p.z, 1.0 + (u % 3) * 0.04); }
  // log pile + chopping block + sign (the "free wood" supply, always stocked)
  const PILE = (() => { const p = yardAt(4.5, -4.2); return { x: p.x, z: p.z, y: fy(p.x, p.z) }; })();
  const pile = new THREE.Group(); pile.position.set(PILE.x, PILE.y, PILE.z); pile.rotation.y = Math.atan2(dirx, dirz) + 0.5; yard.add(pile);
  const pileLogs = []; { let k = 0; for (let row = 0; row < 4; row++) for (let c = 0; c < 4 - row; c++) { const l = mkLog(k % 2 ? 0x7b5636 : 0x6a4a2e); l.position.set(0, 0.11 + row * 0.19, (c - (3 - row) / 2) * 0.21); l.rotation.y = Math.sin(k) * 0.06; pile.add(l); pileLogs.push(l); k++; } }
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), M.post, 0, 0.45, -1.05, pile); add(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), M.post, 0, 0.45, 1.05, pile);
  const pileSign = new THREE.Group(); { add(new THREE.CylinderGeometry(0.06, 0.07, 1.9, 6), M.post, 0, 0.95, 0, pileSign); const b = signBoard('WOOD YARD', 'chop trees · take logs', 1.7, 0.62); b.position.set(0, 1.75, 0.08); pileSign.add(b); const b2 = b.clone(); b2.position.z = -0.08; b2.rotation.y = Math.PI; pileSign.add(b2);
    const p = yardAt(3.4, -1.8); pileSign.position.set(p.x, fy(p.x, p.z), p.z); pileSign.rotation.y = Math.atan2(-dirx, -dirz) + 0.3; yard.add(pileSign); }
  const block = new THREE.Group(); { const p = yardAt(6.8, -3.0); block.position.set(p.x, fy(p.x, p.z), p.z); yard.add(block); add(new THREE.CylinderGeometry(0.34, 0.38, 0.45, 10), M.bark, 0, 0.225, 0, block); const t = new THREE.Mesh(new THREE.CircleGeometry(0.34, 10), capM); t.rotation.x = -Math.PI / 2; t.position.y = 0.452; block.add(t);
    const axe = new THREE.Group(); add(new THREE.CylinderGeometry(0.025, 0.03, 0.8, 6), M.wood, 0, 0, 0, axe); add(new THREE.BoxGeometry(0.28, 0.17, 0.04), M.ironL, 0.1, 0.32, 0, axe); axe.position.set(0.0, 0.7, 0); axe.rotation.z = 0.35; block.add(axe); }
  // lanterns in the yard + at the ford so the trip is walkable at night (they are part of the powered lamp set below)

  /* ═════════ powered lamps all around ═════════ */
  const LAMPS = []; // {x,z,y,tag}
  const addLamp = (x, z, tag) => { if (!Number.isFinite(x) || !Number.isFinite(z)) return; const y = tag === 'yard' || tag === 'ford' ? fy(x, z) : groundY(x, z); if (LAMPS.some((l) => Math.hypot(l.x - x, l.z - z) < 4.0)) return; LAMPS.push({ x, z, y, tag }); };
  const Zs = (id) => ZONES.find((q) => q.id === id);
  // gathering spots: a lamp a couple of metres beside where Mochi stands (towards the island centre so it lights the path he walks)
  for (const id of ['hut', 'campfire', 'picnic', 'shop', 'market', 'garden', 'pond', 'ramp', 'museum', 'tree', 'music', 'meadow', 'gaming', 'hottub', 'vending', 'burrow', 'cliff', 'squirrel', 'pumpkins', 'knoll', 'grove', 'outmeadow', 'range']) {
    const z = Zs(id); if (!z) continue; const sx = z.spot[0], sz = z.spot[1]; const L = Math.hypot(sx, sz) || 1; const ox = -sx / L, oz = -sz / L; addLamp(sx + ox * 2.2 - oz * 1.3, sz + oz * 2.2 + ox * 1.3, id);
  }
  // paths: lamps along the walking routes between the spots
  const mid = (a, b, t = 0.5) => { const A = Zs(a), B = Zs(b); if (A && B) { const x = A.spot[0] + (B.spot[0] - A.spot[0]) * t, z = A.spot[1] + (B.spot[1] - A.spot[1]) * t; addLamp(x, z, 'path'); } };
  [['campfire', 'picnic'], ['picnic', 'shop'], ['shop', 'market'], ['market', 'vending'], ['vending', 'dock'], ['campfire', 'ramp'], ['hut', 'meadow'], ['meadow', 'music'], ['meadow', 'pond'], ['pond', 'campfire'], ['picnic', 'pumpkins'], ['gaming', 'hut'], ['museum', 'picnic'], ['garden', 'shop'], ['tree', 'music'], ['pond', 'picnic']].forEach(([a, b]) => mid(a, b));
  mid('market', 'burrow', 0.45); mid('garden', 'knoll', 0.5);
  // dock: land end + middle + tip. Bridge ends + islet, ford + landing + yard
  addLamp(DOCK.x0 + dirx * 0.5 + perx * 1.3, DOCK.z0 + dirz * 0.5 + perz * 1.3, 'dock'); addLamp(DOCK.x0 + dirx * 3.6 - perx * 1.2, DOCK.z0 + dirz * 3.6 - perz * 1.2, 'dock'); addLamp(DOCK.x1 - dirx * 0.5 + perx * 1.1, DOCK.z1 - dirz * 0.5 + perz * 1.1, 'dock');
  addLamp(BRIDGE.ax - BRIDGE.dx * 1.5 + BRIDGE.dz * 1.3, BRIDGE.az - BRIDGE.dz * 1.5 - BRIDGE.dx * 1.3, 'bridge'); addLamp(BRIDGE.bx + BRIDGE.dx * 1.2 + BRIDGE.dz * 1.3, BRIDGE.bz + BRIDGE.dz * 1.2 - BRIDGE.dx * 1.3, 'bridge');
  addLamp(GEN.x + 2.8, GEN.z - 1.4, 'gen');
  { const ax = DOCK.x1, az = DOCK.z1, bx = G.land.x, bz = G.land.z; for (const t of [0.35, 0.72]) addLamp(ax + (bx - ax) * t + perx * 1.8, az + (bz - az) * t + perz * 1.8, 'ford'); }
  for (const [u, v] of [[2.5, -1.6], [8.5, -5.0], [12.5, -9.0]]) { const p = yardAt(u, v); addLamp(p.x, p.z, 'yard'); }

  const NL = LAMPS.length;
  const postGeo = new THREE.CylinderGeometry(0.045, 0.065, 2.2, 6); postGeo.translate(0, 1.1, 0);
  const posts = new THREE.InstancedMesh(postGeo, M.post, NL); posts.castShadow = true; posts.frustumCulled = false;
  const capG = new THREE.ConeGeometry(0.2, 0.18, 8); capG.translate(0, 2.58, 0); const caps = new THREE.InstancedMesh(capG, M.iron, NL); caps.frustumCulled = false;
  const armG = new THREE.BoxGeometry(0.34, 0.04, 0.04); armG.translate(0.1, 2.16, 0); const arms = new THREE.InstancedMesh(armG, M.iron, NL); arms.frustumCulled = false;
  // MeshBasicMaterial: the bulb is not lit by its own PointLight, so a close view stays a warm amber glow instead of a blown-out white core + bloom streak
  const headM = new THREE.MeshBasicMaterial({ color: 0x2a1c12, toneMapped: true });
  const headG = new THREE.SphereGeometry(0.09, 12, 10); headG.translate(0, 2.28, 0); const heads = new THREE.InstancedMesh(headG, headM, NL); heads.frustumCulled = false;
  const shadeM = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, emissive: 0xc46820, emissiveIntensity: 0, roughness: 0.7, transparent: true, opacity: 0.28, depthWrite: false });
  const shadeG = new THREE.SphereGeometry(0.13, 12, 10); shadeG.translate(0, 2.28, 0); const shades = new THREE.InstancedMesh(shadeG, shadeM, NL); shades.frustumCulled = false;
  const poolG = new THREE.PlaneGeometry(1, 1); poolG.rotateX(-Math.PI / 2);
  const poolM = new THREE.MeshBasicMaterial({ map: radialTex.tex, color: 0xffa85a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pools = new THREE.InstancedMesh(poolG, poolM, NL); pools.frustumCulled = false; pools.renderOrder = 3;
  { const o = new THREE.Object3D(); LAMPS.forEach((l, i) => { o.position.set(l.x + 0.1, l.y, l.z); o.rotation.set(0, (i * 1.7) % 6.28, 0); o.scale.setScalar(1); o.updateMatrix(); posts.setMatrixAt(i, o.matrix); caps.setMatrixAt(i, o.matrix); arms.setMatrixAt(i, o.matrix); heads.setMatrixAt(i, o.matrix); shades.setMatrixAt(i, o.matrix);
    o.position.set(l.x + 0.1, l.y + 0.05, l.z); o.rotation.set(0, 0, 0); o.scale.setScalar((l.tag === 'path' || l.tag === 'ford' ? 7.5 : 9.0)); o.updateMatrix(); pools.setMatrixAt(i, o.matrix); }); }
  for (const im of [posts, caps, arms, heads, shades, pools]) { im.instanceMatrix.needsUpdate = true; group.add(im); }
  // a few real point lights follow the camera/focus (lights are costly, so only the nearest few lamps actually light the world); the glow pools cover the rest
  const K = lite ? 2 : isMobile ? 3 : tier >= 2 ? 7 : 5; const lights = []; for (let i = 0; i < K; i++) { const l = new THREE.PointLight(0xffb46a, 0, 15, 1.5); l.position.set(0, -50, 0); group.add(l); lights.push(l); }
  const moonFill = new THREE.AmbientLight(0x93a8e0, 0); scene.add(moonFill); // soft cool night fill: lifts the shadows without washing the colour out
  const focus = new V3(), _d = LAMPS.map(() => 0);

  /* ═════════ chips + carried logs ═════════ */
  const chips = []; { const g = new THREE.BoxGeometry(0.07, 0.025, 0.04); const m = new THREE.MeshStandardMaterial({ color: 0xd9b57a, roughness: 1 }); for (let i = 0; i < 10; i++) { const c = new THREE.Mesh(g, m); c.visible = false; group.add(c); chips.push({ m: c, v: new V3(), t: 0 }); } }
  const burst = (x, y, z) => { for (const c of chips) { c.m.position.set(x, y, z); c.v.set((Math.random() - 0.5) * 2.2, 1.4 + Math.random() * 1.6, (Math.random() - 0.5) * 2.2); c.t = 0.7 + Math.random() * 0.3; c.m.visible = true; } };
  const bundle = new THREE.Group(); const bundleLogs = []; for (let i = 0; i < 8; i++) { const l = mkLog(i % 2 ? 0x7b5636 : 0x6b4a2e); l.visible = false; bundle.add(l); bundleLogs.push(l); }
  const layBundle = (g, scale, n) => { bundleLogs.forEach((l, i) => { l.visible = i < n; const row = Math.floor(i / 3), c = i % 3; l.position.set(0, row * 0.17 * scale + (c === 1 ? 0.09 * scale : 0), (c - 1) * 0.17 * scale); l.scale.setScalar(scale); }); };
  const bundleCam = new THREE.Group(); // first-person: logs on your shoulder + the axe while chopping
  const axeCam = new THREE.Group(); { add(new THREE.CylinderGeometry(0.03, 0.035, 0.85, 6), M.wood, 0, 0, 0, axeCam); add(new THREE.BoxGeometry(0.3, 0.18, 0.05), M.ironL, 0.12, 0.38, 0, axeCam); axeCam.visible = false; }
  const handCam = new THREE.Group(); handCam.add(axeCam); camera.add(handCam); handCam.position.set(0.45, -0.42, -0.85); if (!camera.parent) scene.add(camera);
  const logsCam = new THREE.Group(); handCam.add(logsCam); logsCam.position.set(-0.85, -0.05, -0.1); logsCam.rotation.y = 0.5;
  const camLogs = []; for (let i = 0; i < 8; i++) { const l = mkLog(i % 2 ? 0x7b5636 : 0x6b4a2e); l.visible = false; logsCam.add(l); camLogs.push(l); }
  const mochiAxe = new THREE.Group(); { add(new THREE.CylinderGeometry(0.03, 0.035, 0.7, 6), M.wood, 0, 0, 0, mochiAxe); add(new THREE.BoxGeometry(0.26, 0.15, 0.05), M.ironL, 0.1, 0.3, 0, mochiAxe); }
  function syncCarried() {
    const n = Math.min(8, S.carried.length);
    camLogs.forEach((l, i) => { l.visible = i < n; const row = Math.floor(i / 3), c = i % 3; l.position.set(0, row * 0.16 + (c === 1 ? 0.08 : 0), (c - 1) * 0.17); l.rotation.set(0, Math.PI / 2, 0); });
    const showM = n > 0 && run.on; if (showM && !bundle.parent) mochi.root.add(bundle); if (!showM && bundle.parent) bundle.parent.remove(bundle);
    if (showM) { bundle.position.set(0, 0.95, -0.62); bundle.rotation.set(0, 0, 0); layBundle(bundle, 1.05, n); }
    hudDirty = true;
  }

  /* ═════════ chop / feed (shared by the player and Mochi) ═════════ */
  const chopTime = (T) => Math.max(0.9, 3.2 * T.def.t * (1 - Math.min(0.6, skills?.speed?.('woodcutting') || 0)) / (1 + Math.min(1.5, perk('chop'))));
  const canChop = (T) => T.standing && lv() >= T.def.lvl;
  function fellTree(T, fromX, fromZ) { T.standing = false; T.fell = 0.0001; T.lie = 0; T.regrow = 7 + T.def.t * 1.5; /* ~8.5-10.6 s (was 80-115 s) */ T.lean = Math.atan2(T.x - fromX, T.z - fromZ); burst(T.x, T.root.position.y + 1.0, T.z); try { music?.sfx?.('thunk'); } catch { /* sfx optional */ } }
  function yieldFor(T, who) {
    const extra = Math.floor(perk('cutyield') + Math.random()); const n = 1 + extra; let got = 0; const room = Math.max(0, carryMax() - S.carried.length);
    for (let i = 0; i < n && i < Math.max(room, 0); i++) { S.carried.push({ fuel: T.def.fuel, id: T.def.id }); got++; }
    S.chopped++; const base = T.def.xp; const full = who === 'player' || who === 'order'; skills?.grant?.('woodcutting', base * (full ? 1 : 0.5), { src: 'chop' }); syncCarried(); save();
    return { got, n, left: n - got };
  }
  function takeFromPile() { if (S.carried.length >= carryMax()) { say(`can't carry more than ${carryMax()} logs. take them to the generator`, 2.4); return false; } S.carried.push({ fuel: PILE_FUEL, id: 'pile' }); syncCarried(); try { music?.sfx?.('click'); } catch { /* optional */ } return true; }
  function feed(who) {
    if (!S.carried.length) return 0; let add = 0; const n = S.carried.length; for (const l of S.carried) add += l.fuel; add *= (1 + Math.min(1, perk('burn'))); const was = S.fuel; S.fuel = Math.min(FUEL_MAX, S.fuel + add); S.carried.length = 0; S.delivered += n;
    const full = who === 'player' || who === 'order'; skills?.grant?.('woodcutting', 15 * n * (full ? 1 : 0.5), { src: 'feedgen' });
    syncCarried(); drawStatus(true); save(); try { music?.sfx?.('thunk'); } catch { /* optional */ }
    for (let i = 0; i < 6; i++) setTimeout(() => burst(GEN.x, GEN.y + 1.5, GEN.z), i * 60);
    say(was <= 0 ? `generator's running! ${mmss(S.fuel)} of power. lights on 💡` : `+${n} log${n > 1 ? 's' : ''} in. ${mmss(S.fuel)} of power left`, 3.2);
    return n;
  }

  /* ═════════ Mochi's wood run (a short scripted trip he can do on his own or when you send him) ═════════ */
  const run = { on: false, who: 'auto', phase: '', route: [], k: 0, tree: null, t: 0, wait: 0, onDone: null, cd: 0 };
  const posNow = () => mochi.root.position;
  function routeFromHere(to) { // island walking route: avoid props, use the bridge if he's out on the islet
    const p = posNow(); const pts = []; const bp = bridgeParam(p.x, p.z);
    if (onIslet(p.x, p.z) || (bp.t > 0 && bp.t < 1 && Math.abs(bp.lat) < 1.2)) { pts.push({ x: BRIDGE.bx + BRIDGE.dx * 0.7, z: BRIDGE.bz + BRIDGE.dz * 0.7 }, { x: BRIDGE.ax - BRIDGE.dx * 0.8, z: BRIDGE.az - BRIDGE.dz * 0.8 }); }
    const from = pts.length ? pts[pts.length - 1] : { x: p.x, z: p.z }; try { for (const q of avoid(from, to)) pts.push({ x: q.x, z: q.y ?? q.z }); } catch { pts.push(to); }
    return pts;
  }
  const dockLand = { x: DOCK.x0 + dirx * 0.8, z: DOCK.z0 + dirz * 0.8 }, dockTip = { x: DOCK.x1 - dirx * 0.3, z: DOCK.z1 - dirz * 0.3 };
  const ford = (() => { const a = dockTip, b = G.land; const n = Math.max(4, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2.5)); const out = []; for (let i = 1; i <= n; i++) out.push({ x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n }); return out; })();
  function beside(T, d = 2.15) { const a = Math.atan2(G.land.x - T.x, G.land.z - T.z); return { x: T.x + Math.sin(a) * d, z: T.z + Math.cos(a) * d }; } // stand on the landing side, far enough that the crown doesn't swallow him
  const genFront = { x: GEN.x + Math.sin(GEN.yaw) * 2.2, z: GEN.z + Math.cos(GEN.yaw) * 2.2 };
  function pickTree() { const ok = trees.filter(canChop); if (!ok.length) return null; ok.sort((a, b) => b.def.xp - a.def.xp || Math.hypot(a.x - PILE.x, a.z - PILE.z) - Math.hypot(b.x - PILE.x, b.z - PILE.z)); return ok[0]; }
  function startRun(opts = {}) {
    if (run.on || miniOn() || isBusy()) return false; run.on = true; run.who = opts.user ? 'order' : 'auto'; run.onDone = opts.onDone || null; run.t = 0; run.wait = 0; run.tree = null;
    run.route = [...routeFromHere(dockLand), dockTip, ...ford, { x: G.land.x + dirx * 2.5 + perx * -2.0, z: G.land.z + dirz * 2.5 + perz * -2.0 }]; run.k = 0; run.phase = 'out';
    if (opts.home) { run.route = [{ x: G.land.x + dirx * 2, z: G.land.z + dirz * 2 }, ...ford.slice().reverse(), dockTip, dockLand, ...avoidFrom(dockLand, genFront)]; run.phase = 'back'; } // already on the far bank (the chop game): straight home with the logs
    say(opts.home ? 'hauling the logs home 🪵' : S.fuel > 0 ? 'topping up the generator. back soon 🪵' : 'the lights are out. wood run across the river!', 3); mochi.mods.hurry = 1; onRunStart(); syncCarried(); hudDirty = true; return true;
  }
  function endRun(done) { const cb = run.onDone; run.on = false; run.phase = ''; run.tree = null; run.cd = 60; try { mochi.hold.remove(mochiAxe); } catch { /* not held */ } mochi.pose.peck = 0; syncCarried(); hudDirty = true; onRunEnd(done); if (done && cb) try { cb(); } catch { /* trainer hook */ } }
  const cancelRun = () => { if (run.on) endRun(false); };
  let heading = 0;
  /** drives Mochi while a run is active. returns { moving, heading } (main applies position y + heading) */
  function drive(dt, t, speed) {
    const p = posNow(); let moving = 0; const goTo = (pt, sp = speed) => { const dx = pt.x - p.x, dz = pt.z - p.z, d = Math.hypot(dx, dz); if (d < 0.18) return true; const want = Math.atan2(dx, dz); let dh = want - heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); heading += dh * Math.min(1, dt * 8);
      const st = Math.min(d, sp * dt * (Math.abs(dh) > 1.2 ? 0.3 : 1)); p.x += Math.sin(heading) * st; p.z += Math.cos(heading) * st; moving = 1; return false; };
    const face = (x, z, k = 6) => { let dh = Math.atan2(x - p.x, z - p.z) - heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); heading += dh * Math.min(1, dt * k); };
    run.t += dt; const sp = speed * 1.25;
    if (run.phase === 'out') { if (run.k < run.route.length) { if (goTo(run.route[run.k], sp)) run.k++; } else { run.phase = 'pick'; } }
    else if (run.phase === 'pick') { // choose the next tree (or the pile) while there's room in his arms
      if (S.carried.length >= carryMax()) { run.phase = 'back'; run.route = [{ x: G.land.x + dirx * 2, z: G.land.z + dirz * 2 }, ...ford.slice().reverse(), dockTip, dockLand, ...avoidFrom(dockLand, genFront)]; run.k = 0; }
      else { const T = pickTree(); if (T) { run.tree = T; run.phase = 'walkTree'; run.target = beside(T); } else { run.phase = 'walkPile'; run.target = { x: PILE.x - Math.sin(pile.rotation.y) * 1.1 + 0.3, z: PILE.z - Math.cos(pile.rotation.y) * 1.1 }; } }
    }
    else if (run.phase === 'walkTree') { if (!run.tree.standing) run.phase = 'pick'; else if (goTo(run.target, sp)) { run.phase = 'chop'; run.t = 0; run.need = chopTime(run.tree) * 1.1; mochi.hold.add(mochiAxe); mochiAxe.position.set(0, 0, 0); mochiAxe.rotation.set(0.4, 0, 0.3); } }
    else if (run.phase === 'chop') { const T = run.tree; face(T.x, T.z); mochi.pose.peck = 1; const u = run.t / run.need; T.shake = Math.max(T.shake, 0.5); mochiAxe.rotation.x = 0.4 + Math.sin(run.t * 11) * 0.5;
      if (Math.random() < dt * 5) burst(T.x + (p.x - T.x) * 0.3, T.root.position.y + 0.8, T.z + (p.z - T.z) * 0.3);
      if (u >= 1) { mochi.pose.peck = 0; mochi.hold.remove(mochiAxe); if (T.standing) { fellTree(T, p.x, p.z); const r = yieldFor(T, run.who); say(`+${r.got} ${T.def.name} log${r.got > 1 ? 's' : ''} 🪵 (${S.carried.length}/${carryMax()} carried)`, 2); mochi.hop(0.35); } run.phase = 'pick'; } }
    else if (run.phase === 'walkPile') { if (goTo(run.target, sp)) { run.phase = 'pileTake'; run.t = 0; } }
    else if (run.phase === 'pileTake') { face(PILE.x, PILE.z); mochi.pose.peck = 0.6; if (run.t > 0.6) { run.t = 0; if (!takeFromPile()) run.phase = 'pick'; else if (S.carried.length >= carryMax()) { mochi.pose.peck = 0; run.phase = 'pick'; } } }
    else if (run.phase === 'back') { if (run.k < run.route.length) { if (goTo(run.route[run.k], sp)) run.k++; } else { run.phase = 'feed'; run.t = 0; } }
    else if (run.phase === 'feed') { face(GEN.x, GEN.z); mochi.pose.sway = 0.4; if (run.t > 1.1) { mochi.pose.sway = 0; feed(run.who); mochi.flap(1); mochi.hop(0.6); endRun(true); } }
    return { moving, heading };
  }
  function avoidFrom(a, b) { try { return avoid(a, b).map((q) => ({ x: q.x, z: q.y ?? q.z })); } catch { return [b]; } }

  /* ═════════ player interaction (walk mode): E / tap the prompt ═════════ */
  const css = document.createElement('style'); css.textContent = `
  #genPrompt { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 21; pointer-events: auto; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; min-width: 220px; background: linear-gradient(#b9814a, #8a5a2e); color: #fff; font: 800 19px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(60,30,10,.4); cursor: pointer; overflow: hidden; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
  #genPrompt small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; white-space: nowrap; } #genPrompt .gp { position: absolute; left: 0; bottom: 0; height: 5px; background: #ffe08a; width: 0; transition: width .1s linear; } #genPrompt[hidden] { display: none !important; } #genPrompt.dim { background: linear-gradient(#7a7266, #5a544a); cursor: default; }
  #genHud { position: fixed; left: 50%; top: calc(10px + env(safe-area-inset-top)); transform: translateX(-50%); z-index: 15; pointer-events: none; display: flex; gap: 8px; font: 800 13px var(--font, system-ui), system-ui, sans-serif; } #genHud span { background: rgba(40,28,18,.72); color: #fff3d4; padding: 5px 11px; border-radius: 99px; border: 1px solid rgba(255,240,200,.35); backdrop-filter: blur(4px); white-space: nowrap; } #genHud[hidden] { display: none; }
  #genBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; } @media (max-width: 640px) { #genBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 244px); padding: 10px 14px; font-size: 15px; } #genHud { top: calc(54px + env(safe-area-inset-top)); } }
  body.cooking #genPrompt, body.cooking #genHud { display: none !important; }`; document.head.appendChild(css);
  const prompt = document.createElement('button'); prompt.id = 'genPrompt'; prompt.type = 'button'; prompt.hidden = true; prompt.innerHTML = '<span class="wt"></span><small></small><i class="gp"></i>'; (document.getElementById('app') || document.body).appendChild(prompt);
  const hud = document.createElement('div'); hud.id = 'genHud'; hud.hidden = true; (document.getElementById('app') || document.body).appendChild(hud);
  let btn = null; { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'genBtn'; btn.title = 'send Mochi on a wood run to the generator'; btn.innerHTML = '🪵<span class="fl"> wood run</span>'; btn.setAttribute('aria-label', 'send Mochi across the river for wood');
    btn.addEventListener('click', (e) => { e.currentTarget.blur(); if (run.on) { cancelRun(); say('ok, wood run cancelled', 2); } else if (!startRun({ user: true })) say(miniOn() ? 'finish what you are playing first' : 'busy right now', 2); }); const cb = document.getElementById('cookBtn') || document.getElementById('fishBtn'); tools.insertBefore(btn, cb ? cb.nextSibling : tools.firstChild); } }
  const P = { chop: null, t: 0, need: 1, action: null, key: '' };
  const hooks = { land: null, chop: null }; // chopgame.js plugs in here: hooks.chop(tree) starts the chop mini-game instead of the hold-to-chop bar; hooks.land(tree) fires when a felled tree hits the ground
  let hudDirty = true, hudKey = '';
  const near = (x, z, r) => { const c = walk.pos || camera.position; return Math.hypot(c.x - x, c.z - z) < r; };
  function target() { // what could the player do right here?
    if (!walk?.on || run.on) return null; const c = walk.pos || camera.position;
    if (near(GEN.x, GEN.z, 3.6)) return S.carried.length ? { kind: 'feed', text: `🔥 feed the generator`, sub: `E · ${S.carried.length} log${S.carried.length > 1 ? 's' : ''} → +${mmss(S.carried.reduce((a, l) => a + l.fuel, 0) * (1 + Math.min(1, perk('burn'))))} power` } : { kind: 'hint', text: '⚙ wood generator', sub: S.fuel > 0 ? `running · ${mmss(S.fuel)} left · bring wood from across the river` : 'out of wood · fetch logs from the wood yard across the ford' };
    let best = null, bd = 3.6; for (const T of trees) { if (!T.standing || T.grow != null) continue; const d = Math.hypot(c.x - T.x, c.z - T.z); if (d < bd) { bd = d; best = T; } } /* a sapling still growing back is not choppable (the chop game used to be blocked by it) */
    if (best) { const ok = lv() >= best.def.lvl; return ok ? { kind: 'chop', tree: best, text: `🪓 chop ${best.def.name}`, sub: `E · ${best.def.xp} xp · ${(chopTime(best)).toFixed(1)}s · burns ${mmss(best.def.fuel)}` } : { kind: 'locked', text: `🔒 ${best.def.name} tree`, sub: `needs Woodcutting level ${best.def.lvl} (you are ${lv()})` }; }
    if (near(PILE.x, PILE.z, 2.6)) return { kind: 'pile', text: '🪵 take a log', sub: `E · carrying ${S.carried.length}/${carryMax()} · no xp, always stocked` };
    return null;
  }
  function act(tg) {
    if (!tg || tg.kind === 'hint' || tg.kind === 'locked') return;
    if (tg.kind === 'feed') { feed('player'); return; }
    if (tg.kind === 'pile') { if (takeFromPile()) say(`${S.carried.length}/${carryMax()} logs`, 1.2); return; }
    if (tg.kind === 'chop' && hooks.chop) { hooks.chop(tg.tree); return; }
    if (tg.kind === 'chop') { if (S.carried.length >= carryMax()) { say(`arms full (${carryMax()} logs). feed the generator first`, 2.4); return; } if (P.chop === tg.tree) { P.chop = null; return; } P.chop = tg.tree; P.t = 0; P.need = chopTime(tg.tree); }
  }
  addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; if (/input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable) return; if ((e.key === 'e' || e.key === 'E') && !prompt.hidden) act(P.action); });
  prompt.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); prompt.blur(); act(P.action); });

  /* ═════════ per-frame ═════════ */
  const _p = new V3(); let autoT = 12, hudT = 0;
  function update(dt, t, night, getFocus) {
    // fuel burns while the page is open (more efficient fuel = slower burn)
    const wasOn = S.fuel > 0; if (S.fuel > 0) S.fuel = Math.max(0, S.fuel - dt * burnRate()); if (wasOn && S.fuel <= 0) { say('the generator ran out of wood. lights going dark 🪵', 3); save(); } saveT -= dt; if (saveT < 0) { saveT = 5; save(); }
    const on = S.fuel > 0; const lampTarget = on ? (S.fuel < 40 ? 0.4 + 0.6 * (S.fuel / 40) * (0.82 + 0.18 * Math.sin(t * 17) * Math.sin(t * 5.3)) : 1) : 0; S.lampLevel += (lampTarget - S.lampLevel) * Math.min(1, dt * (on ? 1.2 : 3));
    const nightK = THREE.MathUtils.smoothstep(night ?? 0, 0.04, 0.55); const L = S.lampLevel * nightK; const dusk = S.lampLevel * THREE.MathUtils.smoothstep(night ?? 0, 0.0, 0.2);
    // bulb colour stays under the night bloom threshold (~1.0) so a close view is amber, not white
    if (L < 0.02) { headM.color.setHex(0x2a1c12); shadeM.emissiveIntensity = 0; }
    else { headM.color.setRGB(0.22 + 0.58 * L, 0.12 + 0.32 * L, 0.04 + 0.08 * L); shadeM.emissiveIntensity = 0.18 * L; }
    poolM.opacity = 0.68 * L; poolM.visible = L > 0.01;
    // fill: a gentle cool moonlight lift at night (astronomy 'night eye' perk makes it a bit brighter), more once the lamps are on
    moonFill.intensity = (night ?? 0) * (0.10 + 0.28 * S.lampLevel) * (1 + Math.min(0.5, perk('nightEye')) * 1.2);
    // nearest lamps get real lights
    if (getFocus) getFocus(focus); for (let i = 0; i < NL; i++) _d[i] = Math.hypot(LAMPS[i].x - focus.x, LAMPS[i].z - focus.z);
    const idx = _d.map((d, i) => i).sort((a, b) => _d[a] - _d[b]);
    for (let i = 0; i < lights.length; i++) { const l = lights[i], k = idx[i]; if (k == null || L < 0.01) { l.intensity = 0; continue; } const lp = LAMPS[k];
      // sit the light on the post, under the bulb, so the globe itself isn't overexposed; ease off if the camera is almost inside it
      l.position.set(lp.x + 0.1, lp.y + 1.65, lp.z);
      const cd = camera.position.distanceTo(l.position); const close = cd < 2.8 ? Math.max(0.3, (cd - 0.5) / 2.3) : 1;
      l.intensity = 5.5 * L * (0.95 + 0.05 * Math.sin(t * 9 + k)) * close; }
    // generator look: firebox glow, flywheel, fuel bulbs, rack, smoke
    const glow = on ? 1.4 + 0.5 * Math.sin(t * 13) * Math.sin(t * 7.1) : 0.04; fireMat.emissiveIntensity += (glow - fireMat.emissiveIntensity) * Math.min(1, dt * 6); fireLight.intensity = on ? (2.2 + 0.6 * Math.sin(t * 11)) * (0.5 + 0.5 * (night ?? 0) + 0.4) : 0;
    wheel.rotation.x += dt * (on ? 5 : 0); const fl = S.fuel / FUEL_MAX; fuelBulbs.forEach((b, i) => { const lit = fl > i / 5 + 0.02; b.material.emissiveIntensity += ((lit ? 1.3 : 0) - b.material.emissiveIntensity) * Math.min(1, dt * 6); });
    const shown = Math.min(8, Math.ceil(S.fuel / 240)); rackLogs.forEach((l, i) => { l.visible = i < shown; });
    statMesh.material.emissiveIntensity = 0.15 + 0.5 * (night ?? 0); drawStatus(false);
    for (const sp of smoke) { const u = (sp.userData.t += dt * 0.28) % 1; sp.position.set(chimneyTop.x + Math.sin(u * 5 + t) * 0.15 + u * 0.8, chimneyTop.y + u * 2.4, chimneyTop.z + u * 0.4); sp.scale.setScalar(0.35 + u * 1.4); sp.material.opacity = on ? Math.sin(u * Math.PI) * 0.35 : 0; }
    // trees: shake, fall, regrow
    for (const T of trees) {
      if (T.shake > 0) { T.shake = Math.max(0, T.shake - dt * 2); T.top.rotation.z = Math.sin(t * 38) * 0.02 * T.shake; }
      if (!T.standing) { if (T.fell > 0 && T.fell < 1) { T.fell = Math.min(1, T.fell + dt * 1.15); const e = T.fell * T.fell; T.top.rotation.set(0, 0, 0); T.top.rotation.order = 'YXZ'; T.top.rotation.y = T.lean; T.top.rotation.x = e * 1.5; if (T.fell >= 1) { T.lie = 0.9; try { hooks.land?.(T); } catch { /* optional */ } } }
        if (T.lie > 0) { T.lie -= dt; T.top.rotation.x = 1.5 - 0.06 * Math.sin((0.9 - T.lie) * 15) * Math.max(0, T.lie / 0.9); if (T.lie <= 0) { T.top.visible = false; T.stump.visible = true; } } // the felled tree lies there for a moment (thud + bounce) before it is cleared
        T.regrow -= dt; if (T.regrow <= 0 && T.fell >= 1 && !(T.lie > 0)) { T.standing = true; T.fell = 0; T.top.visible = true; T.stump.visible = false; T.top.rotation.set(0, 0, 0); T.grow = 0.05; T.top.scale.setScalar(0.05); } }
      else if (T.grow != null && T.grow < 1) { T.grow = Math.min(1, T.grow + dt * 0.35); T.top.scale.setScalar(T.grow); if (T.grow >= 1) T.grow = null; } }
    for (const c of chips) if (c.m.visible) { c.t -= dt; c.v.y -= 7 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 8; if (c.t <= 0) c.m.visible = false; }
    // player: prompt + chopping progress
    const tg = target(); P.action = tg;
    if (walk?.on && (tg?.kind === 'chop' || tg?.kind === 'locked')) {
      const T = tg.tree, c = walk.pos, dx = c.x - T.x, dz = c.z - T.z, d = Math.hypot(dx, dz) || 1;
      if (!P.framed) { walk.pitch = 0.1; /* frame the whole tree: trunk at the bottom, crown at the top, not a wall of bark */
        if (d < 3.1) P.push = { x: T.x + (dx / d) * 3.35, z: T.z + (dz / d) * 3.35 }; P.framed = true; } /* step back to ~3.3 m (still inside the 3.6 m chop range) */
    } else if (tg?.kind !== 'chop' && tg?.kind !== 'locked') P.framed = false;
    if (P.chop) { const keep = walk?.on && tg?.kind === 'chop' && tg.tree === P.chop && P.chop.standing; if (!keep) { P.chop = null; } else { P.t += dt; const u = P.t / P.need; const T = P.chop; T.shake = Math.max(T.shake, 0.6); axeCam.visible = true; axeCam.rotation.set(0, 0, 0.5 - Math.abs(Math.sin(P.t * 6)) * 1.1);
        if (Math.random() < dt * 5) burst(T.x + (camera.position.x - T.x) * 0.25, T.root.position.y + 1.0, T.z + (camera.position.z - T.z) * 0.25);
        if (u >= 1) { const r = yieldFor(T, 'player'); fellTree(T, camera.position.x, camera.position.z); P.chop = null; say(r.got ? `+${r.got} ${T.def.name} log${r.got > 1 ? 's' : ''} 🪵 (${S.carried.length}/${carryMax()})` : 'arms full', 2); } } }
    if (!P.chop) axeCam.visible = false;
    handCam.visible = !!walk?.on; logsCam.visible = S.carried.length > 0;
    { const key = tg ? tg.kind + (P.chop ? '1' : '0') + tg.text + tg.sub : ''; prompt.hidden = !tg || miniOn() || (!!hooks.chop && tg.kind === 'chop'); if (tg) { prompt.classList.toggle('dim', tg.kind === 'hint' || tg.kind === 'locked'); const w = prompt.querySelector('.wt'), s = prompt.querySelector('small'); if (P.chop) { w.textContent = `🪓 chopping ${P.chop.def.name}…`; s.textContent = 'E to stop'; } else if (key !== P.key) { w.textContent = tg.text; s.textContent = tg.sub; } P.key = key; prompt.querySelector('.gp').style.width = P.chop ? `${Math.min(100, P.t / P.need * 100)}%` : '0'; } }
    // Mochi's wood run state + autonomy
    if (run.cd > 0) run.cd -= dt;
    if (run.on && miniOn()) cancelRun();
    autoT -= dt; if (autoT <= 0) { autoT = 5; if (!run.on && run.cd <= 0 && params.get('genauto') !== '0' && params.get('stay') !== '1' && (night ?? 0) > 0.4 && S.fuel < 45 && !miniOn() && !isBusy()) startRun({}); }
    hudT -= dt; if (hudT < 0 || hudDirty) { hudT = 0.4; hudDirty = false; const show = (night ?? 0) > 0.25 || S.carried.length > 0 || run.on || walk?.on; const txt = `${S.carried.length ? `🪵 ${S.carried.length}/${carryMax()} carried` : ''}|${S.fuel > 0 ? `⚙ ${mmss(S.fuel)}` : '⚙ out of wood'}|${run.on ? '🐦 wood run' : ''}|${lv()}`; if (txt + show !== hudKey) { hudKey = txt + show; hud.hidden = !show; hud.innerHTML = txt.split('|').filter((x, i) => x && i < 3).map((x) => `<span>${x}</span>`).join('') + `<span>🪓 ${lv()}</span>`; } }
    if (btn) btn.classList.toggle('on', run.on);
  }
  /* called from main.js after walk.update so a step into a trunk is pushed back the same frame */
  function afterWalk() {
    if (!walk?.on) return;
    const c = walk.pos; let moved = false;
    for (const T of trees) {
      if (!T.standing) continue; const dx = c.x - T.x, dz = c.z - T.z, d = Math.hypot(dx, dz), min = 0.75;
      if (d < min) { const k = min / Math.max(d, 1e-4); c.x = T.x + dx * k; c.z = T.z + dz * k; moved = true; }
    }
    if (P.push) { c.x += (P.push.x - c.x) * 0.4; c.z += (P.push.z - c.z) * 0.4; moved = true; if (Math.hypot(c.x - P.push.x, c.z - P.push.z) < 0.08) P.push = null; }
    if (moved) { const g = walkH(c.x, c.z); if (g != null) c.y = g; camera.position.set(c.x, c.y + 1.75, c.z); }
    /* chop walk-up: the walk cam is first-person, so even at 3.3 m the trunk fills a phone screen. Pull the camera back behind the player (player stays in chop range). */
    if (P.framed && (P.action?.kind === 'chop' || P.action?.kind === 'locked')) { const back = innerHeight > innerWidth ? 3.6 : 2.2; camera.position.x += Math.sin(walk.yaw) * back; camera.position.z += Math.cos(walk.yaw) * back; camera.position.y += back * 0.18; }
  }
  drawStatus(true); syncCarried();
  return {
    update, afterWalk, drive, startRun, hooks, canChop, stand, fy, beside, burst, syncCarried, save, fellTree,
    /* chop game: add n logs of this tree's wood to what is carried (up to cap) */ addLogs: (T, n, cap = 12) => { let got = 0; for (let i = 0; i < n && S.carried.length < cap; i++) { S.carried.push({ fuel: T.def.fuel, id: T.def.id }); got++; } S.chopped++; syncCarried(); save(); return got; }, cancelRun, takeFromPile, feed, chopTree: (i, who = 'player') => { const T = trees[i]; if (!T || !T.standing) return null; fellTree(T, T.x + 1, T.z + 1); return yieldFor(T, who); },
    get runOn() { return run.on; }, get runPhase() { return run.phase; }, get heading() { return heading; }, set heading(v) { heading = v; }, get speedMul() { return 1; },
    state: S, TREES, trees, lamps: LAMPS, GEN, PILE, ford, dockTip, G, FUEL_MAX, setFuel: (s) => { S.fuel = Math.max(0, Math.min(FUEL_MAX, s)); drawStatus(true); }, carryMax, burnRate,
    group, lights, moonFill, headM, poolM, run, P,
  };
}

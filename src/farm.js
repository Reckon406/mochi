// 🌾 Mochi's Farm: the island grows a new meadow on its east side (a peninsula into the river, joined to the island's east shore), with tilled plots,
// a stone well, a scarecrow, a Flathead-style cherry tree and a little glass greenhouse that works in winter. Crops grow in real time (hours), only in their
// seasons outdoors (the greenhouse grows year-round, a bit slower). Harvests go in the cooking pantry. Uses the Farming skill. State: meta.farm (browser save).
import * as THREE from 'three';
import { OBSTACLES, WATER_Y, islandSurfH } from './layout.js';
import { noise, fbm, smoothstep, clamp, rng } from './noise.js';
import { makeFir } from './trees.js';
import { meta, saveMeta, act, bump, toast, makePanel, menuButton, walkupButton, esc } from './meta.js';
import { loadPantry, savePantry } from './forage.js';

export const FARM = { cx: 50.5, cz: 5, rx: 12.5, rz: 15.5, y: 0.08 };
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* irregular shoreline: the outline radius wobbles with angle + a fine ripple */
export function farmRho(x, z) { const dx = (x - FARM.cx) / FARM.rx, dz = (z - FARM.cz) / FARM.rz; const rho = Math.sqrt(dx * dx + dz * dz); if (rho > 1.6) return rho;
  const th = Math.atan2(dz, dx); const cx = Math.cos(th), sz = Math.sin(th);
  const k = 1 + 0.11 * noise(cx * 1.6 + 5, sz * 1.6 - 3) + 0.055 * noise(cx * 3.7 - 2, sz * 3.7 + 8) + 0.025 * noise(x * 0.9, z * 0.9);
  return rho / k; }
/* tilled field + greenhouse footprint: keep them level-ish so plots sit flat */
function farmFlat(x, z) { const inField = x > 44.9 && x < 58.0 && z > -4.4 && z < 2.6; const inGh = Math.abs(x - 52.6) < 3.6 && Math.abs(z - 11.6) < 2.9; return inField || inGh; }
function farmSurf0(x, z) { const rho = farmRho(x, z); if (rho > 1.3) return -Infinity;
  const isl = islandSurfH(x, z);
  const bumps = 0.11 * fbm(x * 0.11 + 3, z * 0.11 - 1, 3) + 0.035 * noise(x * 0.55, z * 0.55);
  let top = 0.07 + bumps * (farmFlat(x, z) ? 0.25 : 1);
  if (isFinite(isl) && x < 44.0) { const w = sm(40.0, 44.0, x); top = isl + 0.012 + (top - isl) * w; }
  const t = sm(0.8, 1.22, rho); const rim = top;
  let y = rim + (-2.8 - rim) * Math.pow(t, 1.35);
  if (isFinite(isl) && isl > y) y = isl - 0.05; /* tuck under the island where it is higher */
  return y; }
export const CROPS = {
  potato:     { name: 'potatoes', icon: '🥔', hours: 1, seasons: ['spring', 'summer'], n: [4, 6], xp: 26, pantry: 'farmpotato' },
  carrot:     { name: 'carrots', icon: '🥕', hours: 0.75, seasons: ['spring', 'summer', 'fall'], n: [4, 6], xp: 22, pantry: 'farmcarrot' },
  peas:       { name: 'snap peas', icon: '🫛', hours: 0.5, seasons: ['spring', 'fall'], n: [5, 7], xp: 16, pantry: 'farmpeas' },
  corn:       { name: 'sweet corn', icon: '🌽', hours: 1.25, seasons: ['summer'], n: [3, 4], xp: 34, pantry: 'farmcorn' },
  pumpkin:    { name: 'pumpkins', icon: '🎃', hours: 1.5, seasons: ['summer', 'fall'], n: [2, 3], xp: 40, pantry: 'farmpumpkin' },
  strawberry: { name: 'strawberries', icon: '🍓', hours: 0.75, seasons: ['spring', 'summer'], n: [5, 7], xp: 24, pantry: 'farmberry' },
  garlic:     { name: 'garlic', icon: '🧄', hours: 1.25, seasons: ['spring', 'fall'], n: [3, 5], xp: 30, pantry: 'farmgarlic' },
};
const CHERRY = { name: 'Flathead cherries', icon: '🍒', hours: 2, seasons: ['summer'], n: [7, 10], xp: 46, pantry: 'farmcherry' };
export const CROP_IDS = Object.keys(CROPS);
const PLOT_SPOTS = [[46.6, -2.6], [49.8, -2.6], [53.0, -2.6], [56.2, -2.6], [46.6, 0.7], [49.8, 0.7], [53.0, 0.7], [56.2, 0.7]];
const GH = { x: 52.6, z: 11.6, w: 5.8, d: 4.2 }; const GH_SPOTS = [[-1.45, -0.85], [1.45, -0.85], [-1.45, 0.95], [1.45, 0.95]].map(([a, b]) => [GH.x + a, GH.z + b]);
const WELL = { x: 47.4, z: 5.1 }; const CHERRY_AT = [44.8, 10.4]; const SCARE = [58.2, 2.2];
/* walk-blocking circles (pushed in at import time so controls.js picks them up) */
(function addObstacles() { const add = (x, z, r) => OBSTACLES.push({ x, z, r, farm: true }); add(WELL.x, WELL.z, 0.85); add(CHERRY_AT[0], CHERRY_AT[1], 0.45); add(SCARE[0], SCARE[1], 0.35);
  for (let x = GH.x - GH.w / 2; x <= GH.x + GH.w / 2 + 0.01; x += 0.8) { add(x, GH.z - GH.d / 2, 0.4); add(x, GH.z + GH.d / 2, 0.4); } for (let z = GH.z - GH.d / 2 + 0.8; z < GH.z + GH.d / 2 - 0.7; z += 0.8) { add(GH.x + GH.w / 2, z, 0.4); if (Math.abs(z - GH.z) > 0.95) add(GH.x - GH.w / 2, z, 0.4); } })();

const PATH_SEGS = [[39.5, 5.2, 48.6, 5.2, 0.8], [48.6, 5.4, 48.6, -1.0, 0.62], [48.6, 3.1, 57.2, 3.1, 0.5], [48.6, 5.2, 49.2, 9.3, 0.55], [49.2, 9.3, 49.7, 11.6, 0.55]];
function segD(x, z, s) { const dx = s[2] - s[0], dz = s[3] - s[1]; const t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t) / s[4]; }
export function pathDist(x, z) { let d = 9; for (const s of PATH_SEGS) d = Math.min(d, segD(x, z, s)); return d; }
export function createFarm({ scene, camera, dom, walk, skills, season, tier = 2, isBusy = () => false, say = () => {}, sfx = () => {}, coarse = false, open: openFlag = false, speed = 1 }) {
  const winter = season === 'winter'; const snowy = winter; const now0 = () => Date.now();
  const F = meta.farm && meta.farm.plots ? meta.farm : (meta.farm = { v: 1, sel: 'potato', plots: [], cherry: { prog: 0, last: now0() } });
  if (F.plots.length !== PLOT_SPOTS.length + GH_SPOTS.length) { const old = F.plots; F.plots = [...PLOT_SPOTS.map(([x, z], i) => ({ i, loc: 'field', x, z, crop: null, prog: 0, last: now0(), wet: 0 })), ...GH_SPOTS.map(([x, z], i) => ({ i: PLOT_SPOTS.length + i, loc: 'gh', x, z, crop: null, prog: 0, last: now0(), wet: 0 }))]; for (const p of old) if (F.plots[p.i]) Object.assign(F.plots[p.i], p); }
  const lv = () => skills?.level?.('farming') ?? 1; const crop = (p) => CROPS[p.crop];
  const rate = (p, t) => { const c = crop(p); if (!c) return 0; const wet = t < p.wet ? 1.3 : 1; if (p.loc === 'gh') return 0.7 * wet; return c.seasons.includes(season) ? wet : 0; };
  const need = (p) => crop(p).hours * 3600e3;
  function tick(t = now0()) { for (const p of F.plots) { if (!p.crop) { p.last = t; continue; } const dt = Math.max(0, Math.min(t - p.last, 4 * 864e5)); p.last = t; p.prog = Math.min(need(p), p.prog + dt * rate(p, t) * speed); }
    const c = F.cherry; const dt = Math.max(0, Math.min(t - c.last, 4 * 864e5)); c.last = t; if (CHERRY.seasons.includes(season)) c.prog = Math.min(CHERRY.hours * 3600e3, c.prog + dt * speed); }
  tick();
  const stageOf = (p) => { if (!p.crop) return 0; const f = p.prog / need(p); return f >= 1 ? 4 : f >= 0.6 ? 3 : f >= 0.25 ? 2 : 1; };
  const cherryReady = () => F.cherry.prog >= CHERRY.hours * 3600e3 && CHERRY.seasons.includes(season);
  const dormant = (p) => p.loc === 'field' && winter;

  /* ── land: a meadow peninsula east of the island, blended into its east shore ── */
  const root = new THREE.Group(); root.name = 'farm'; scene.add(root);
  const flat = (c, r = 0.92, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true, ...o });
  { const x0 = FARM.cx - FARM.rx * 1.45, x1 = FARM.cx + FARM.rx * 1.45, z0 = FARM.cz - FARM.rz * 1.45, z1 = FARM.cz + FARM.rz * 1.45; const NX = 104, NZ = 128; const pos = [], col = [], idx = [];
    /* same palette as the island ground (island.js buildIsland) */
    const grassA = new THREE.Color(0x5d8a38), grassB = new THREE.Color(0x7ea048), grassC = new THREE.Color(0x4a7330), rockC = new THREE.Color(0x9a8774);
    const grassDry = new THREE.Color(0xb7a45a), grassSage = new THREE.Color(0x7a9460), snowC = new THREE.Color(0xf3f6ff);
    const gravelC = new THREE.Color(0x968c7c), cobbleC = new THREE.Color(0x857e72), wetC = new THREE.Color(0x4a4334), bedC = new THREE.Color(0x3c3c2c), dryCob = new THREE.Color(0x9a9282);
    const dirtC = new THREE.Color(0x8a6a44), dirtDark = new THREE.Color(0x6b4e30), soilC = new THREE.Color(0x5a3f28), c = new THREE.Color(), sc = new THREE.Color();
    const shoreColor = (x, y, z, cc) => { const n = noise(x * 0.9, z * 0.9), n2 = noise(x * 3.1 + 4, z * 3.1);
      if (y > WATER_Y + 0.35) cc.copy(dryCob).lerp(gravelC, clamp(0.5 + n, 0, 1) * 0.45).lerp(cobbleC, smoothstep(0.35, 0.7, n2) * 0.6);
      else if (y > WATER_Y - 0.2) cc.copy(cobbleC).lerp(wetC, smoothstep(WATER_Y + 0.35, WATER_Y - 0.05, y) * 0.85).lerp(cobbleC.clone().multiplyScalar(0.7), smoothstep(0.2, 0.6, n2) * 0.4);
      else cc.copy(wetC).lerp(bedC, smoothstep(WATER_Y - 0.2, WATER_Y - 1.0, y));
      if (snowy && y > WATER_Y + 0.05) cc.lerp(snowC, 0.7); };
    const Hh = (x, z) => { const y = farmSurf(x, z); return isFinite(y) ? y : -3; };
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = x0 + (x1 - x0) * i / NX, z = z0 + (z1 - z0) * j / NZ; const y = Hh(x, z); pos.push(x, y, z);
      const n = fbm(x * 0.15, z * 0.15, 3), n2 = noise(x * 0.22 + 3, z * 0.22), n3 = noise(x * 0.08 - 2, z * 0.08);
      c.copy(grassA).lerp(grassB, clamp(0.5 + n, 0, 1)).lerp(grassC, clamp(n2 * 0.55, 0, 1));
      c.lerp(grassSage, clamp(0.25 + n3 * 0.5, 0, 0.45));
      c.lerp(grassDry, clamp(smoothstep(0.35, 0.85, n3) * 0.35, 0, 0.4));
      const sl = Math.hypot(Hh(x + 0.2, z) - Hh(x - 0.2, z), Hh(x, z + 0.2) - Hh(x, z - 0.2)) / 0.4;
      { const rk = rockC.clone().lerp(new THREE.Color(0xc2ae94), 0.5 + 0.5 * Math.sin(y * 7 + noise(x, z) * 2)); c.lerp(rk, smoothstep(1.25, 2.0, sl)); }
      /* worn dirt path (painted into the ground, wobbly edges) */
      const pd = pathDist(x, z) + 0.22 * noise(x * 0.8 + 1, z * 0.8) + 0.1 * noise(x * 2.3, z * 2.3);
      const path = smoothstep(0.95, 0.4, pd) * (0.55 + 0.3 * (0.5 + 0.5 * noise(x * 1.6, z * 1.6))); c.lerp(dirtC.clone().lerp(dirtDark, 0.5 + 0.5 * noise(x * 1.1, z * 1.1)), path * (winter ? 0.35 : 1));
      /* tilled field: soft-edged patch of turned soil around the field plots, with uneven furrows */
      { const fx = (x - 51.4) / 7.2, fz = (z + 0.95) / 3.5; const fr = Math.hypot(fx, fz) + 0.07 * noise(x * 0.7, z * 0.7) + 0.04 * noise(x * 2.1 + 3, z * 2.1);
        const fld = smoothstep(1.04, 0.8, fr); if (fld > 0) { const row = 0.5 + 0.5 * Math.sin(z * 5.2 + 0.7 * noise(x * 0.8, z * 0.8)); const so = dirtC.clone().lerp(soilC, 0.35 + 0.3 * row).lerp(grassDry, 0.18 + 0.2 * (0.5 + 0.5 * noise(x * 1.3 + 2, z * 1.3))); c.lerp(so, fld * (winter ? 0.25 : 0.42)); } }
      if (snowy) c.lerp(snowC, 0.85 * (1 - smoothstep(0.9, 1.6, sl) * 0.5));
      if (y < -0.25) { shoreColor(x, y, z, sc); c.lerp(sc, smoothstep(-0.25, -0.5, y)); }
      col.push(c.r, c.g, c.b); }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }); mat.userData.pbrGround = true;
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'farmLand'; root.add(m); }
  const yAt = (x, z) => Math.max(0.0, farmSurf(x, z)) + 0.0; const putY = (o, x, z, dy = 0) => { o.position.set(x, farmSurf(x, z) + dy, z); return o; };
  /* dirt path from the island to the field + greenhouse door */
  /* dirt path is painted into the ground colours (see land mesh) */
  /* fence + sign + scarecrow + well */
  { const wood = flat(0x8a5a36, 0.95); const FR = rng(55); const weath = [flat(0x7d7568, 0.98), flat(0x8a7f6e, 0.98), flat(0x6f665a, 0.98), flat(0x948774, 0.98), flat(0x7a6a55, 0.98)];
    const post = (x, z) => { const h = 0.78 + FR() * 0.22; const q = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, h, 6), weath[(FR() * weath.length) | 0]); putY(q, x + (FR() - 0.5) * 0.06, z + (FR() - 0.5) * 0.06, h / 2 - 0.05); q.rotation.set((FR() - 0.5) * 0.12, FR() * 3, (FR() - 0.5) * 0.12); q.castShadow = true; root.add(q); return q; };
    const rail = (a, b) => { for (const h of [0.32, 0.62]) { if (FR() < 0.08) continue; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.04; const q = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, L, 5), weath[(FR() * weath.length) | 0]); const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; q.position.set(mx, farmSurf(mx, mz) + h + (FR() - 0.5) * 0.05, mz); q.rotation.order = 'YXZ'; q.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); q.rotation.x = Math.PI / 2; q.rotation.z = (FR() - 0.5) * 0.08; root.add(q); } };
    let prev = null; for (let a = -1.9; a <= 0.55; a += 0.17) { const x = FARM.cx + Math.cos(a) * FARM.rx * 0.74, z = FARM.cz + Math.sin(a) * FARM.rz * 0.74; if (x < 45 || Math.hypot(x - SCARE[0], z - SCARE[1]) < 0.7) { prev = null; continue; } post(x, z); if (prev) rail(prev, [x, z]); prev = [x, z]; }
    const sg = new THREE.Group(); putY(sg, 44.6, 7.6); sg.rotation.y = -0.5; root.add(sg); const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.08), wood); pole.position.y = 0.6; sg.add(pole);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const x = cv.getContext('2d'); x.fillStyle = '#5a3a20'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#f3e7cc'; x.fillRect(5, 5, 246, 86); x.fillStyle = '#2f5a2a'; x.font = '800 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText("🌾 Mochi's Farm", 128, 50);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.38), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide })); pl.position.y = 1.12; sg.add(pl);
    const sc = new THREE.Group(); putY(sc, SCARE[0], SCARE[1]); sc.rotation.y = 2.2; root.add(sc); const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.7, 6), wood); sp.position.y = 0.85; sc.add(sp); const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 6), wood); arm.rotation.z = Math.PI / 2; arm.position.y = 1.3; sc.add(arm);
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.28), flat(0xb8442e)); shirt.position.y = 1.15; sc.add(shirt); const hd = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), flat(0xe8d49a)); hd.position.y = 1.62; sc.add(hd); const hat = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.3, 10), flat(0xc9a14a)); hat.position.y = 1.86; sc.add(hat); const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 12), flat(0xc9a14a)); brim.position.y = 1.72; sc.add(brim);
    for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.01, 0.3, 4), flat(0xe0c060)); st.position.set(0.62 * sx, 1.18, 0); st.rotation.z = sx * 0.2; sc.add(st); }
    const w = new THREE.Group(); putY(w, WELL.x, WELL.z); root.add(w); const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.62, 12, 1, true), flat(0x8a857e)); ring.position.y = 0.31; ring.castShadow = true; w.add(ring); const ringTop = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.07, 6, 16).rotateX(Math.PI / 2), flat(0x77726b)); ringTop.position.y = 0.62; w.add(ringTop);
    const wat = new THREE.Mesh(new THREE.CircleGeometry(0.58, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: winter ? 0xcfe7f2 : 0x3f86c0, roughness: 0.1 })); wat.position.y = 0.4; w.add(wat);
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.08), wood); p.position.set(0.62 * sx, 0.95, 0); w.add(p); } const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.5, 4), flat(0x7a3a2a)); roof.position.y = 1.78; roof.rotation.y = Math.PI / 4; w.add(roof); const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.22, 8), flat(0x6a6a72)); bucket.position.set(0.3, 0.74, 0.2); w.add(bucket); }

  /* ── plots ── */
  const soilDry = new THREE.Color(0x6a4a2e), soilWet = new THREE.Color(0x3f2a1a);
  const frameM = flat(0x8a5a36, 0.95); const ray = new THREE.Raycaster(), nd = new THREE.Vector2(); const pickables = [];
  const leafOf = { winter: 0x5f7f58, spring: 0x6fb84a, summer: 0x4f9a3a, fall: 0x7a9a3a };
  function plantMesh(p) { const c = p.crop, s = stageOf(p); const g = new THREE.Group(); if (!c || s === 0) return g; const k = [0.28, 0.6, 0.85, 1][s - 1]; const L = flat(0x4f9a3a), Lf = flat(0x5faa44);
    const cone = (r, h, x, z, m, tilt = 0) => { const q = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), m); q.position.set(x, h / 2, z); q.rotation.set(tilt * z, 0, -tilt * x); q.castShadow = true; g.add(q); return q; };
    const ball = (r, x, y, z, m, sy = 1) => { const q = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); q.position.set(x, y, z); q.scale.y = sy; q.castShadow = true; g.add(q); return q; };
    if (c === 'potato') { for (let i = 0; i < 6; i++) { const a = i * 1.05; ball(0.17 * k + 0.04, Math.cos(a) * 0.26 * k, 0.12 + 0.1 * k, Math.sin(a) * 0.26 * k, L, 0.65); } if (s === 4) { for (let i = 0; i < 5; i++) ball(0.035, Math.cos(i * 1.3) * 0.2, 0.42, Math.sin(i * 1.3) * 0.2, flat(0xffffff, 0.5)); for (let i = 0; i < 3; i++) ball(0.07, Math.cos(i * 2.1) * 0.34, 0.03, Math.sin(i * 2.1) * 0.34, flat(0xc9a46a), 0.8); } }
    else if (c === 'carrot') { for (let i = 0; i < 9; i++) { const a = i * 0.7; cone(0.035, 0.45 * k + 0.05, Math.cos(a) * 0.22 * (i % 3 + 1) * 0.5, Math.sin(a) * 0.22 * (i % 3 + 1) * 0.5, Lf, 0.35); } if (s === 4) for (let i = 0; i < 5; i++) { const q = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 6), flat(0xf08a24)); q.position.set(Math.cos(i * 1.6) * 0.24, 0.03, Math.sin(i * 1.6) * 0.24); q.rotation.x = Math.PI; g.add(q); } }
    else if (c === 'peas') { for (const sx of [-0.55, 0.55]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 5), frameM); q.position.set(sx, 0.55, 0); g.add(q); } const h = 0.15 + 0.85 * k; const net = new THREE.Mesh(new THREE.PlaneGeometry(1.1, h), new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.9, transparent: true, opacity: 0.85, side: THREE.DoubleSide })); net.position.set(0, h / 2 + 0.05, 0); g.add(net); for (let i = 0; i < 7; i++) ball(0.07 * k + 0.02, -0.45 + i * 0.15, 0.1 + (i % 3) * 0.28 * k, (i % 2 ? 0.04 : -0.04), L, 0.8); if (s === 4) for (let i = 0; i < 8; i++) { const q = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.1, 3, 6), flat(0x7cc050)); q.position.set(-0.45 + i * 0.13, 0.25 + (i % 3) * 0.25, 0.06); q.rotation.z = Math.PI / 2; g.add(q); } }
    else if (c === 'corn') { for (let i = 0; i < 5; i++) { const a = i * 1.3, h = (0.5 + 0.9 * k) * (0.9 + (i % 2) * 0.15); const q = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, h, 5), L); q.position.set(Math.cos(a) * 0.22, h / 2, Math.sin(a) * 0.22); q.castShadow = true; g.add(q); for (let j = 0; j < 3; j++) { const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.5 * k + 0.1), new THREE.MeshStandardMaterial({ color: 0x5fae44, side: THREE.DoubleSide, flatShading: true })); lf.position.set(q.position.x, h * (0.35 + j * 0.2), q.position.z); lf.rotation.set(0.7, a + j * 2.1, 0.2); g.add(lf); } if (s === 4) { const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.16, 3, 6), flat(0xf5d142)); cob.position.set(Math.cos(a) * 0.26, h * 0.6, Math.sin(a) * 0.26); cob.rotation.z = 0.2; g.add(cob); const tas = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 5), flat(0xc8a64a)); tas.position.set(q.position.x, h + 0.05, q.position.z); g.add(tas); } } }
    else if (c === 'pumpkin') { for (let i = 0; i < 5; i++) { const a = i * 1.5; const lf = new THREE.Mesh(new THREE.CircleGeometry(0.17 * k + 0.05, 7).rotateX(-Math.PI / 2), L); lf.position.set(Math.cos(a) * 0.35 * k, 0.1 + 0.18 * (i % 2) * k, Math.sin(a) * 0.35 * k); lf.rotation.z = 0.1; g.add(lf); const v = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4 * k + 0.05, 4), L); v.rotation.z = Math.PI / 2; v.rotation.y = a; v.position.set(Math.cos(a) * 0.2 * k, 0.05, Math.sin(a) * 0.2 * k); g.add(v); } if (s >= 3) for (let i = 0; i < (s === 4 ? 2 : 1); i++) { const q = ball(0.17 * (s === 4 ? 1 : 0.6), 0.16 - i * 0.4, 0.15, 0.12 + i * 0.3, flat(s === 4 ? 0xf07a1a : 0x8fb04a), 0.78); q.scale.x = 1; } }
    else if (c === 'strawberry') { for (let i = 0; i < 6; i++) { const a = i * 1.05; ball(0.1 * k + 0.03, Math.cos(a) * 0.24 * k, 0.07 + 0.04 * k, Math.sin(a) * 0.24 * k, L, 0.5); } if (s >= 3) for (let i = 0; i < (s === 4 ? 9 : 4); i++) { const q = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 6), flat(0xe02a3a, 0.4)); q.position.set(Math.cos(i * 2.4) * 0.28, 0.1, Math.sin(i * 2.4) * 0.28); q.rotation.x = Math.PI; g.add(q); } }
    else if (c === 'garlic') { for (let i = 0; i < 10; i++) { const a = i * 0.9, r = 0.15 + (i % 3) * 0.11; const q = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.15 + 0.55 * k, 4), flat(0x6aa84a)); q.position.set(Math.cos(a) * r, (0.15 + 0.55 * k) / 2, Math.sin(a) * r); q.rotation.z = Math.cos(a) * 0.1; g.add(q); } if (s === 4) { for (let i = 0; i < 4; i++) ball(0.06, Math.cos(i * 1.6) * 0.3, 0.03, Math.sin(i * 1.6) * 0.3, flat(0xf1e8da), 0.8); const sc = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 4, 10, 4.5), flat(0x8cc060)); sc.position.set(0.05, 0.78, 0); g.add(sc); } }
    return g; }
  const markTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 7 : 20; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.fill(); return new THREE.CanvasTexture(cv); })();
  const plots = F.plots.map((p) => { const g = new THREE.Group(); putY(g, p.x, p.z, p.loc === 'gh' ? 0.02 : 0); const ghBed = p.loc === 'gh';
    /* rustic tilled bed: a low uneven mound of turned soil with soft, irregular edges and three wobbly furrows (no wooden frame) */
    const soil = (() => { const NX = 14, NZ = 14, W = ghBed ? 1.3 : 1.55, Dp = ghBed ? 1.3 : 1.5; const pos = [], col = [], idx = []; const sd = p.i * 1.37; const cA = new THREE.Color(0x5b3f27), cB = new THREE.Color(0x7a5836), cC = new THREE.Color(0x46301d), cc = new THREE.Color();
      for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { let u = i / NX * 2 - 1, v = j / NZ * 2 - 1; const kk = 2.15 + 0.7 * (0.5 + 0.5 * noise(sd, 3.1)), edge = Math.pow(Math.pow(Math.abs(u), kk) + Math.pow(Math.abs(v), kk), 1 / kk) * (1 + 0.1 * u * Math.sin(sd * 2.3)) + 0.05 * v * Math.cos(sd * 1.7) + 0.05 * Math.sin(Math.atan2(v, u) * 3 + sd * 4); const wob = 0.1 * noise(u * 1.8 + sd, v * 1.8 - sd) + 0.045 * noise(u * 4.5 + sd, v * 4.5) + 0.02 * noise(u * 9 - sd, v * 9);
        const x = u * W, z = v * Dp; const m = smoothstep(1.0, 0.62, edge + wob * 2.2); const fur = 0.5 + 0.5 * Math.sin(z * 9.5 + 0.5 * noise(x * 1.5 + sd, z) + sd);
        const h = 0.012 + m * (0.07 + 0.035 * fur + 0.012 * noise(x * 4 + sd, z * 4)); pos.push(x, h, z);
        cc.copy(cA).lerp(cB, fur * 0.6).lerp(cC, (1 - m) * 0.55).lerp(cB, 0.3 * (0.5 + 0.5 * noise(x * 3.3, z * 3.3 + sd))); col.push(cc.r, cc.g, cc.b, 0.25 + 0.75 * m); }
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(idx); geo.computeVertexNormals();
      const mt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, depthWrite: false }); const me = new THREE.Mesh(geo, mt); me.receiveShadow = true; me.rotation.y = noise(p.x, p.z) * 0.34 + (p.i % 3 - 1) * 0.05; me.renderOrder = 1; return me; })();
    g.add(soil);
    const snow = new THREE.Mesh(new THREE.SphereGeometry(0.72, 10, 6), new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 1, transparent: true, opacity: 0.92 })); snow.scale.set(1.05, 0.13, 1.0); snow.position.y = 0.1; snow.visible = false; g.add(snow);
    const plant = new THREE.Group(); plant.position.y = 0.16; g.add(plant); const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTex, color: 0xfff0a0, transparent: true, depthWrite: false, opacity: 0.0 })); mark.scale.set(0.5, 0.5, 1); mark.position.y = 1.4; g.add(mark);
    g.userData.plot = p.i; root.add(g); pickables.push(g); return { p, g, soil, snow, plant, mark, key: '' }; });
  function refreshPlot(o) { const p = o.p; const s = stageOf(p), d = dormant(p); const key = p.crop + ':' + s + ':' + d; if (key !== o.key) { o.key = key; o.plant.clear(); if (!d) o.plant.add(plantMesh(p)); } o.snow.visible = d; o.soil.material.color.setScalar(now0() < p.wet ? 0.62 : 1.0); o.mark.material.opacity = s === 4 && !d ? 0.9 : 0; }

  /* cherry tree */
  const cherry = new THREE.Group(); putY(cherry, CHERRY_AT[0], CHERRY_AT[1]); root.add(cherry); let cherryKey = '';
  function buildCherry() { cherry.clear(); const bark = flat(0x5a3a26); const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 1.5, 7), bark); tr.position.y = 0.75; tr.castShadow = true; cherry.add(tr); for (const [a, h] of [[0.6, 1.3], [2.5, 1.4], [4.4, 1.25]]) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.8, 5), bark); br.position.set(Math.cos(a) * 0.25, h, Math.sin(a) * 0.25); br.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); cherry.add(br); }
    const lc = { spring: 0xf4c0d4, summer: 0x4f9a3a, fall: 0xd88a2a }[season]; if (lc) { for (let i = 0; i < 7; i++) { const a = i * 0.9, r = i === 6 ? 0 : 0.55; const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + (i % 3) * 0.07, 1), flat(lc, 0.9)); b.position.set(Math.cos(a) * r, 1.85 + (i % 3) * 0.15, Math.sin(a) * r); b.scale.y = 0.85; b.castShadow = true; cherry.add(b); } }
    if (cherryReady()) for (let i = 0; i < 14; i++) { const a = i * 2.3, r = 0.5 + (i % 3) * 0.12; for (const o of [0, 0.09]) { const q = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), flat(0xb3122e, 0.3)); q.position.set(Math.cos(a) * r + o, 1.55 + (i % 4) * 0.12, Math.sin(a) * r); cherry.add(q); } }
    if (winter) for (let i = 0; i < 4; i++) { const sn = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 5), flat(0xffffff, 1)); sn.scale.y = 0.4; sn.position.set(Math.cos(i * 1.6) * 0.45, 1.45 + (i % 2) * 0.25, Math.sin(i * 1.6) * 0.45); cherry.add(sn); } }
  const cmark = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xfff0a0, transparent: true, depthWrite: false, opacity: 0 })); cmark.scale.set(0.5, 0.5, 1); cmark.position.y = 3.0; cherry.add(cmark);
  const cherryPick = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 6), new THREE.MeshBasicMaterial({ visible: false })); cherryPick.position.y = 1.5; cherry.add(cherryPick); cherry.userData.cherry = true; pickables.push(cherry);

  /* greenhouse: glass walls + gable roof, warm glow, works all winter */
  const gh = new THREE.Group(); putY(gh, GH.x, GH.z); root.add(gh); let ghLight = null;
  { const frame = flat(0xeaeef0, 0.5), glassM = new THREE.MeshStandardMaterial({ color: 0xbfe8f5, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }); const W = GH.w, D = GH.d, WH = 1.55, RH = 2.55;
    const fl = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, D), flat(0x6e5236, 1)); fl.position.y = 0.03; fl.receiveShadow = true; gh.add(fl);
    /* fieldstone foundation + a gravel skirt so it sits into the ground */
    { const RS = rng(77); const fm = [flat(0x8a857c, 0.95), flat(0x7b766e, 0.95), flat(0x968d80, 0.95)];
      const stoneAt = (x, z, ry) => { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17 + RS() * 0.07, 0), fm[(RS() * 3) | 0]); st.scale.set(1.25, 0.75, 0.9); st.position.set(x, 0.06, z); st.rotation.set(RS(), ry + RS() * 0.4, RS() * 0.3); st.castShadow = true; gh.add(st); };
      for (let x = -W / 2; x <= W / 2 + 0.01; x += 0.3) { stoneAt(x, -D / 2, 0); stoneAt(x, D / 2, 0); }
      for (let z = -D / 2 + 0.3; z < D / 2 - 0.2; z += 0.3) { stoneAt(W / 2, z, Math.PI / 2); if (Math.abs(z) > 0.7) stoneAt(-W / 2, z, Math.PI / 2); }
      const gpos = [], gcol = [], gidx = [], NS = 40; const gc = new THREE.Color();
      for (let k = 0; k <= NS; k++) { const t = k / NS * Math.PI * 2; for (const rr of [0, 1]) { const ex = Math.cos(t), ez = Math.sin(t); const ax = (W / 2 + 0.12) , az = (D / 2 + 0.12); const pad = rr ? 0.55 + 0.25 * RS() : 0; const x = Math.sign(ex) * Math.pow(Math.abs(ex), 0.5) * (ax + pad), z = Math.sign(ez) * Math.pow(Math.abs(ez), 0.5) * (az + pad);
          const wx = GH.x + x, wz = GH.z + z; const gy = rr ? farmSurf(wx, wz) - gh.position.y + 0.005 : 0.02; gpos.push(x, gy, z); gc.set(winter && rr ? 0xdfe6ee : [0x968c7c, 0x857e72, 0x8f8474][(RS() * 3) | 0]); gcol.push(gc.r, gc.g, gc.b); } }
      for (let k = 0; k < NS; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; gidx.push(a, b, c, b, d, c); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(gcol, 3)); gg.setIndex(gidx); gg.computeVertexNormals();
      const gmsh = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })); gmsh.receiveShadow = true; gh.add(gmsh); }
    const bar = (w, h, d, x, y, z, rz = 0, rx = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frame); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); q.castShadow = true; gh.add(q); return q; };
    for (const x of [-W / 2, -W / 4, 0, W / 4, W / 2]) for (const z of [-D / 2, D / 2]) bar(0.07, WH, 0.07, x, WH / 2, z);
    for (const z of [-D / 2, D / 2]) { bar(W, 0.07, 0.07, 0, WH, z); bar(W, 0.07, 0.07, 0, 0.05, z); } for (const x of [-W / 2, W / 2]) { bar(0.07, 0.07, D, x, WH, 0); }
    const slope = Math.atan2(RH - WH, D / 2); const sl = Math.hypot(RH - WH, D / 2); for (const s of [-1, 1]) { const pane = new THREE.Mesh(new THREE.PlaneGeometry(W, sl), glassM); pane.position.set(0, (WH + RH) / 2, s * D / 4); pane.rotation.x = -s * slope; pane.rotation.order = 'XYZ'; gh.add(pane); const rb = bar(W, 0.07, 0.07, 0, RH, 0); void rb; }
    for (const x of [-W / 2, 0, W / 2]) for (const s of [-1, 1]) bar(0.05, sl, 0.05, x, (WH + RH) / 2, s * D / 4, 0, -s * slope);
    for (const z of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(W, WH), glassM); w.position.set(0, WH / 2, z * D / 2); gh.add(w); }
    const tri = new THREE.Shape(); tri.moveTo(-D / 2, WH); tri.lineTo(D / 2, WH); tri.lineTo(0, RH); tri.closePath(); for (const x of [-1, 1]) { const w = new THREE.Mesh(new THREE.ShapeGeometry(tri), glassM); w.rotation.y = Math.PI / 2; w.position.set(x * W / 2, 0, 0); gh.add(w); const w2 = new THREE.Mesh(new THREE.PlaneGeometry(D, WH), glassM); w2.rotation.y = Math.PI / 2; w2.position.set(x * W / 2, WH / 2, 0); if (x > 0) gh.add(w2); else { const a = new THREE.Mesh(new THREE.PlaneGeometry(D / 2 - 0.9, WH), glassM); a.rotation.y = Math.PI / 2; a.position.set(-W / 2, WH / 2, -(D / 4 + 0.45)); gh.add(a); const b = a.clone(); b.position.z = D / 4 + 0.45; gh.add(b); } }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffb860, emissiveIntensity: 1.6 })); lamp.position.set(0, 2.1, 0); gh.add(lamp);
    ghLight = new THREE.PointLight(0xffb870, 1.1, 9, 1.6); ghLight.position.set(0, 1.9, 0); gh.add(ghLight);
    const glowM = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.95, D * 0.95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc47a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })); glowM.position.y = 0.09; gh.add(glowM);
    for (const sx of [-1, 1]) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.16, 8), flat(0xb8542e)); pot.position.set(sx * 0.9, 0.2, -D / 2 + 0.3); gh.add(pot); const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), flat(0x4f9a3a)); lf.position.set(sx * 0.9, 0.38, -D / 2 + 0.3); gh.add(lf); } }
  const ghSnow = new THREE.Group(); gh.add(ghSnow); if (winter) { for (let i = 0; i < 6; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(GH.w / 6.4, 0.05, 1.6), flat(0xffffff, 1)); q.position.set(-GH.w / 2 + GH.w / 12 + i * GH.w / 6, 2.18, 0); q.visible = false; ghSnow.add(q); } for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(GH.w + 0.1, 0.06, 0.12), flat(0xffffff, 1)); q.position.set(0, 2.58, s * 0.0); } for (const s of [-1, 1]) { const rf = new THREE.Mesh(new THREE.BoxGeometry(GH.w, 0.05, Math.hypot(1.0, GH.d / 2) * 0.55), flat(0xffffff, 1)); rf.position.set(0, 2.1, s * GH.d * 0.26); rf.rotation.x = s * Math.atan2(1.0, GH.d / 2); ghSnow.add(rf); } ghSnow.children.slice(0, 6).forEach((c) => c.parent.remove(c)); }
  /* ── island-style scatter: swaying grass tufts, wildflowers, shrubs, shore rocks/gravel/reeds, a couple of firs at the edge ── */
  { const R = rng(913); const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), vv = new THREE.Vector3(), ss = new THREE.Vector3(), cc = new THREE.Color();
    const inst = (geo, mat, N, place, shadow = false) => { const im = new THREE.InstancedMesh(geo, mat, N); let n = 0; for (let t = 0; t < N * 12 && n < N; t++) { const r = place(); if (!r) continue; const [pp, rot, sc, col] = r; ee.set(...rot); qq.setFromEuler(ee); m4.compose(vv.set(...pp), qq, typeof sc === 'number' ? ss.setScalar(sc) : ss.set(...sc)); im.setMatrixAt(n, m4); if (col !== undefined) im.setColorAt(n, cc.set(col)); n++; }
      im.count = n; im.castShadow = shadow; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; root.add(im); return im; };
    const fy = (x, z) => { const y = farmSurf(x, z); const isl = islandSurfH(x, z); return isFinite(isl) ? Math.max(y, isl) : y; };
    const inField = (x, z, pad = 0) => x > 44.6 - pad && x < 58.3 + pad && z > -4.6 - pad && z < 2.9 + pad;
    const busy = (x, z, pad = 0.3) => { if (inField(x, z, pad)) return true; if (Math.abs(x - GH.x) < GH.w / 2 + 0.6 + pad && Math.abs(z - GH.z) < GH.d / 2 + 0.6 + pad) return true;
      if (Math.hypot(x - WELL.x, z - WELL.z) < 1.1 + pad || Math.hypot(x - CHERRY_AT[0], z - CHERRY_AT[1]) < 0.9 + pad || Math.hypot(x - SCARE[0], z - SCARE[1]) < 0.6 + pad) return true;
      if (pathDist(x, z) < 1.25 + pad * 0.5) return true; if (x < 42.5 && islandSurfH(x, z) > farmSurf(x, z) - 0.1) return true; return false; };
    const spot = (rMax, rMin = 0) => { const x = FARM.cx + (R() * 2 - 1) * FARM.rx * 1.3, z = FARM.cz + (R() * 2 - 1) * FARM.rz * 1.3; const rho = farmRho(x, z); if (rho > rMax || rho < rMin) return null; return [x, z, rho]; };
    /* grass blades: two crossed tapered strips, like the island meadow grass */
    const blade = (() => { const pos = [], uv = []; for (const yaw of [0, Math.PI / 2]) { const cs = Math.cos(yaw), sn = Math.sin(yaw); const P = []; for (let row = 0; row <= 3; row++) { const yy = row / 3, tp = 1 - yy * 0.9; P.push([-0.037 * tp * cs, yy * 0.42, -0.037 * tp * sn, 0, yy], [0.037 * tp * cs, yy * 0.42, 0.037 * tp * sn, 1, yy]); }
        for (let row = 0; row < 3; row++) { const i = row * 2; for (const k of [i, i + 1, i + 3, i, i + 3, i + 2]) { pos.push(P[k][0], P[k][1], P[k][2]); uv.push(P[k][3], P[k][4]); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; })();
    const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide });
    const gcols = season === 'summer' ? [0x447f2a, 0x6fa83c, 0x356a22, 0x5f9a38] : season === 'spring' ? [0x4f7f30, 0x8cc052, 0x78a854] : season === 'winter' ? [0x8a9468, 0xb8ae80, 0x9a9468] : [0x4f7f30, 0x8a9a3c, 0xd2b24a, 0x6b8f4a];
    inst(blade, gm, winter ? 500 : 2200, () => { const q = spot(0.8); if (!q || busy(q[0], q[1], 0)) return null; const [x, z] = q; if (R() > 0.55 + noise(x * 0.32, z * 0.32) * 0.55) return null; const sc = (0.32 + R() * 0.4) * (winter ? 0.55 : 1); return [[x + (R() - 0.5) * 0.25, fy(x, z) - 0.02, z + (R() - 0.5) * 0.25], [(R() - 0.5) * 0.2, R() * 6.28, (R() - 0.5) * 0.2], [sc * 1.3, sc * (0.6 + R() * 0.5), sc * 1.3], gcols[(R() * gcols.length) | 0]]; });
    /* wildflowers */
    if (!winter) { const stem = new THREE.CylinderGeometry(0.006, 0.008, 0.26, 3).translate(0, 0.13, 0); const head = new THREE.IcosahedronGeometry(0.035, 0).translate(0, 0.27, 0);
      const fl = [stem, head]; void fl; const fg = head; const fcols = season === 'fall' ? [0xd8b04a, 0xc77fb0, 0xe8dcc0, 0xb07ad0] : [0xf2e26a, 0xe48ac0, 0xf4f0e6, 0x9a7ad8, 0xf08a4a, 0x7a9ae8];
      inst(fg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), season === 'fall' ? 60 : 150, () => { const q = spot(0.78); if (!q || busy(q[0], q[1], 0.1)) return null; const [x, z] = q; if (noise(x * 0.25 + 7, z * 0.25) < 0.05 && R() < 0.6) return null; return [[x, fy(x, z), z], [0, R() * 6.28, 0], 0.8 + R() * 0.6, fcols[(R() * fcols.length) | 0]]; }); }
    /* shrubs */
    { const bg = new THREE.IcosahedronGeometry(0.4, 1); { const pp = bg.attributes.position; for (let k = 0; k < pp.count; k++) { vv.fromBufferAttribute(pp, k); vv.multiplyScalar(1 + Math.sin(vv.x * 9 + vv.z * 7) * 0.08); if (vv.y < -0.15) vv.y = -0.15; pp.setXYZ(k, vv.x, vv.y, vv.z); } bg.translate(0, 0.15, 0); bg.computeVertexNormals(); }
      const bcols = winter ? [0xdfe6ee, 0xd4dde8, 0xbfae88] : season === 'fall' ? [0x7f7a34, 0x86733a, 0x6f8a3a] : [0x4a7f34, 0x5a8f3c, 0x3f7030];
      inst(bg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }), 16, () => { const q = spot(0.86, 0.5); if (!q || busy(q[0], q[1], 0.5)) return null; const sc = 0.55 + R() * 0.7; return [[q[0], fy(q[0], q[1]) - 0.03, q[1]], [0, R() * 6.28, 0], [sc, sc * (0.7 + R() * 0.3), sc], bcols[(R() * bcols.length) | 0]]; }, true); }
    /* shore: mossy rocks + gravel/cobbles along the waterline */
    { const rg = new THREE.DodecahedronGeometry(0.35, 0); rg.scale(1, 0.65, 0.9);
      inst(rg, new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.95, flatShading: true }), 26, () => { const q = spot(1.02, 0.8); if (!q) return null; const [x, z] = q; if (x < 42) return null; const sc = 0.5 + R() * 1.1; return [[x, fy(x, z) - 0.04 * sc, z], [0, R() * 6.28, (R() - 0.5) * 0.3], sc]; }, true);
      inst(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), 150, () => { const q = spot(1.08, 0.78); if (!q) return null; const [x, z] = q; if (x < 42) return null; const sc = 0.5 + R() * 1.5; return [[x, fy(x, z) + 0.01, z], [R() * 3, R() * 3, R() * 3], [sc, sc * 0.6, sc * (0.8 + R() * 0.4)], [0x9a9282, 0x857e72, 0x7d766a, 0xa89c88][(R() * 4) | 0]]; }); }
    /* reeds + cattails at the waterline (not winter) */
    if (!winter) { const reed = new THREE.ConeGeometry(0.02, 1, 3); reed.translate(0, 0.5, 0); const rcols = season === 'fall' ? [0xb9a05a, 0xa08848, 0x8a8a40] : [0x6f9a3e, 0x5a8a36, 0x88aa4a];
      inst(reed, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), 170, () => { const q = spot(1.0, 0.86); if (!q) return null; const [x, z] = q; if (x < 42.5) return null; const y = fy(x, z); if (y < WATER_Y - 0.15 || y > WATER_Y + 0.45) return null; return [[x, y - 0.05, z], [(R() - 0.5) * 0.25, R() * 6.28, (R() - 0.5) * 0.25], [1, 0.6 + R() * 0.9, 1], rcols[(R() * 3) | 0]]; }); }
    /* a couple of firs at the edge */
    for (const [x, z, sc, sd] of [[58.9, -5.4, 0.55, 31], [45.6, 16.6, 0.48, 47], [60.4, 9.2, 0.4, 12]]) { try { const f = makeFir({ scale: sc, seed: sd, snowy: winter, lite: tier < 2 }); f.position.set(x, fy(x, z) - 0.02, z); root.add(f); OBSTACLES.push({ x, z, r: 0.4, farm: true }); } catch (e) { console.warn('[farm] fir failed', e.message); } }
  }

  /* ── actions ── */
  const pantryAdd = (id, n) => { const pan = loadPantry(); pan[id] = (pan[id] || 0) + n; savePantry(pan); };
  const rnd = (a) => a[0] + Math.floor(Math.random() * (a[1] - a[0] + 1));
  const msLeft = (p) => Math.max(0, need(p) - p.prog) / Math.max(0.001, rate(p, now0()) * speed || 0.0001);
  const fmtT = (ms) => { const m = Math.ceil(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + ' min'; };
  function canPlant(p, id) { const c = CROPS[id]; if (!c) return 'pick a seed first'; if (p.crop) return 'already planted'; if (p.loc === 'field' && !c.seasons.includes(season)) return winter ? 'the ground is frozen: use the greenhouse' : c.name + ' do not grow in ' + season; return ''; }
  function plant(p, id = F.sel, quiet = false) { const why = canPlant(p, id); if (why) { if (!quiet) say(why, 2.4); return false; } p.crop = id; p.prog = 0; p.last = now0(); p.wet = 0; skills?.grant?.('farming', 6, { src: 'plant', roll: false }); act('plant', { crop: id, n: 1 }); sfx('pluck'); refreshAll(); save(); return true; }
  function water(p) { if (!p.crop) return false; p.wet = now0() + 3 * 3600e3; sfx('spray'); refreshAll(); save(); return true; }
  function harvest(p) { if (!p.crop || stageOf(p) < 4) return false; const c = crop(p); const n = rnd(c.n) + (lv() >= 20 ? 1 : 0); pantryAdd(c.pantry, n); const r = skills?.grant?.('farming', c.xp * n * 0.5 + c.xp, { src: 'harvest' }); const gh = p.loc === 'gh', id = p.crop; p.crop = null; p.prog = 0; p.wet = 0; if (gh && winter) bump('gh.winter', 1); act('harvest', { crop: id, n, gh }); toast(c.icon + ' harvested ' + n + ' ' + esc(c.name) + '<small>into the cooking pantry · +' + (r?.gain ?? c.xp) + ' Farming XP' + (gh && winter ? ' · greenhouse!' : '') + '</small>', { cls: 'gold' }); sfx('ping'); refreshAll(); save(); return true; }
  function harvestCherry() { if (!cherryReady()) { say(winter ? 'the cherry tree is asleep for winter' : F.cherry.prog > 0 ? 'cherries are still ripening' : 'cherries ripen in summer', 2.6); return false; } const n = rnd(CHERRY.n); pantryAdd(CHERRY.pantry, n); const r = skills?.grant?.('farming', CHERRY.xp * 2, { src: 'harvest' }); F.cherry.prog = 0; act('harvest', { crop: 'cherry', n }); toast('🍒 picked ' + n + ' Flathead cherries<small>into the cooking pantry · +' + (r?.gain ?? CHERRY.xp) + ' Farming XP</small>', { cls: 'gold' }); sfx('ping'); refreshAll(); save(); return true; }
  const save = () => saveMeta();
  function refreshAll() { for (const o of plots) refreshPlot(o); const k = season + cherryReady(); if (k !== cherryKey) { cherryKey = k; buildCherry(); cherry.add(cmark); cherry.add(cherryPick); } cmark.material.opacity = cherryReady() ? 0.9 : 0; if (P.isOpen) render(); }
  function act1(p) { if (!p.crop) return plant(p); if (stageOf(p) >= 4) return harvest(p); if (now0() < p.wet) { say('already watered 💧', 1.8); return false; } return water(p); }

  /* ── panel ── */
  const P = makePanel('farmPanel', "🌾 Mochi's Farm");
  const seasonOk = (id) => CROPS[id].seasons.includes(season);
  function render() { tick(); const lvl = skills?.progress?.('farming'); const sel = F.sel;
    let h = '<div style="opacity:.8;margin:-2px 0 6px">' + (lvl ? 'Farming Lv ' + lvl.L : '') + ' · it is <b>' + season + '</b>' + (winter ? ' — the field is asleep; the 🏡 greenhouse still grows (a bit slower)' : '') + '</div>';
    h += '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(78px,1fr));margin-bottom:8px">' + CROP_IDS.map((id) => { const c = CROPS[id]; return '<button data-sel="' + id + '" class="tile" style="cursor:pointer;' + (sel === id ? 'border-color:#2a1a10;background:#fff3d6' : '') + '"><div class="ic">' + c.icon + '</div><b>' + c.name + '</b><small>' + c.hours + 'h · ' + (seasonOk(id) ? 'in season' : 'greenhouse only') + '</small></button>'; }).join('') + '</div>';
    h += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="go" data-all="plant">🌱 plant ' + CROPS[sel].icon + '</button><button class="go" data-all="water" style="background:linear-gradient(#58a8e0,#2f78b8)">💧 water all</button><button class="go" data-all="harvest" style="background:linear-gradient(#6cbf5a,#3f8f3a)">🧺 harvest ready</button></div>';
    h += F.plots.map((p) => { const s = stageOf(p), c = crop(p); const st = !p.crop ? (dormant(p) ? '❄️ snowed in' : 'empty') : s === 4 ? '✨ ready to harvest' : dormant(p) ? '❄️ dormant until ' + c.seasons[0] : fmtT(msLeft(p)) + ' left' + (now0() < p.wet ? ' · watered 💧' : ''); return '<div class="row ' + (s === 4 ? 'done' : '') + '"><div class="ic">' + (c ? c.icon : '🟫') + '</div><div class="tx"><b>' + (p.loc === 'gh' ? '🏡 greenhouse bed ' + (p.i - PLOT_SPOTS.length + 1) : 'field plot ' + (p.i + 1)) + (c ? ' · ' + esc(c.name) : '') + '</b><small>' + st + '</small>' + (c && s < 4 ? '<div class="bar"><i style="width:' + Math.round(100 * p.prog / need(p)) + '%"></i></div>' : '') + '</div></div>'; }).join('');
    h += '<div class="row ' + (cherryReady() ? 'done' : '') + '"><div class="ic">🍒</div><div class="tx"><b>Flathead cherry tree</b><small>' + (winter ? '❄️ asleep for winter' : season === 'spring' ? '🌸 in blossom — fruit comes in summer' : cherryReady() ? '✨ ready to pick' : season === 'summer' ? 'ripening: ' + fmtT(Math.max(0, CHERRY.hours * 3600e3 - F.cherry.prog) / speed) + ' left' : 'resting until summer') + '</small></div><button class="go" data-cherry="1" ' + (cherryReady() ? '' : 'disabled') + '>pick</button></div>';
    P.body.innerHTML = h; }
  P.body.addEventListener('click', (e) => { const s = e.target.closest('[data-sel]'); if (s) { F.sel = s.dataset.sel; save(); render(); return; } if (e.target.closest('[data-cherry]')) { harvestCherry(); return; }
    const a = e.target.closest('[data-all]'); if (!a) return; tick(); let n = 0; for (const p of F.plots) { if (a.dataset.all === 'plant' && !p.crop && plant(p, F.sel, true)) n++; else if (a.dataset.all === 'water' && p.crop && stageOf(p) < 4 && now0() >= p.wet && water(p)) n++; else if (a.dataset.all === 'harvest' && p.crop && stageOf(p) >= 4 && harvest(p)) n++; }
    if (!n) say(a.dataset.all === 'plant' ? (winter ? 'only the greenhouse beds can be planted in winter' : 'nothing to plant here right now') : a.dataset.all === 'water' ? 'nothing needs water' : 'nothing is ready yet', 2.4); render(); });
  const open = () => { render(); P.open(); }; menuButton('farmBtn', '🌾 farm', "Mochi's farm: plant, water, harvest", open);

  /* ── walk-up + tap on a plot ── */
  const btn = walkupButton('farmWalkup', '#79b84a,#437a2a'); let target = null;
  function hint(p) { if (p === 'cherry') return cherryReady() ? ['🍒 pick cherries?', coarse ? 'tap' : 'click or press E'] : ['🍒 cherry tree', winter ? 'asleep for winter' : 'ripe in summer']; const s = stageOf(p), c = crop(p);
    if (!p.crop) { const why = canPlant(p, F.sel); return why ? ['🟫 empty bed', why] : ['🌱 plant ' + CROPS[F.sel].name + '?', coarse ? 'tap · ' + CROPS[F.sel].hours + 'h' : 'click or press E · ' + CROPS[F.sel].hours + 'h']; }
    if (s === 4) return ['🧺 harvest ' + c.name + '?', coarse ? 'tap' : 'click or press E']; if (dormant(p)) return ['❄️ ' + c.name, 'dormant for winter']; return now0() < p.wet ? [c.icon + ' ' + c.name, fmtT(msLeft(p)) + ' left'] : ['💧 water ' + c.name + '?', fmtT(msLeft(p)) + ' left']; }
  const doTarget = () => { if (!target) return; if (target === 'cherry') harvestCherry(); else act1(target); };
  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); btn.blur(); doTarget(); });
  addEventListener('keydown', (e) => { if (target && !P.isOpen && (e.key === 'e' || e.key === 'E') && walk?.on && !isBusy() && !/INPUT|TEXTAREA/.test(e.target.tagName)) doTarget(); });
  dom.addEventListener('click', (e) => { if (isBusy() || P.isOpen) return; const r = dom.getBoundingClientRect(); nd.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(nd, camera); const h = ray.intersectObjects(pickables, true)[0]; if (!h) return; let o = h.object; while (o && o.userData.plot == null && !o.userData.cherry) o = o.parent; if (!o) return;
    const p = walk?.on ? walk.pos : null; const at = o.userData.cherry ? { x: CHERRY_AT[0], z: CHERRY_AT[1] } : F.plots[o.userData.plot]; if (p && Math.hypot(p.x - at.x, p.z - at.z) > 4) { say('walk closer to the farm', 2); return; } if (o.userData.cherry) harvestCherry(); else act1(F.plots[o.userData.plot]); });

  let acc = 0, bob = 0;
  function update(dt, t, night = 0) {
    acc -= dt; if (acc < 0) { acc = 1; tick(); for (const o of plots) refreshPlot(o); if (cherryKey !== season + cherryReady()) refreshAll(); if (P.isOpen) render(); }
    bob += dt; for (const o of plots) if (o.mark.material.opacity > 0) o.mark.position.y = 1.35 + Math.sin(bob * 3 + o.p.i) * 0.08; if (cmark.material.opacity > 0) cmark.position.y = 3.0 + Math.sin(bob * 3) * 0.1;
    if (ghLight) ghLight.intensity = 0.8 + night * 1.2 + (winter ? 0.3 : 0);
    const pw = walk?.on ? walk.pos : null; target = null; if (pw && !isBusy() && !P.isOpen) { let bd = 2.3; for (const o of plots) { const d = Math.hypot(pw.x - o.p.x, pw.z - o.p.z); if (d < bd) { bd = d; target = o.p; } } if (Math.hypot(pw.x - CHERRY_AT[0], pw.z - CHERRY_AT[1]) < Math.min(bd, 2.6)) target = 'cherry'; }
    if (target) { const [a, b] = hint(target); btn.innerHTML = '<span class="wt">' + a + '</span><small>' + b + '</small>'; btn.hidden = false; } else btn.hidden = true;
  }
  refreshAll(); if (openFlag) setTimeout(open, 800);
  return { update, open, close: P.close, group: root, plots: F.plots, plant, water, harvest, harvestCherry, tick, get isOpen() { return P.isOpen; }, get walkupOn() { return !btn.hidden; }, state: F, GH, WELL, CHERRY_AT,
    debug: { grow(ms) { for (const p of F.plots) if (p.crop) p.prog = Math.min(need(p), p.prog + ms); F.cherry.prog = Math.min(CHERRY.hours * 3600e3, F.cherry.prog + ms); refreshAll(); }, ready() { for (const p of F.plots) if (p.crop) p.prog = need(p); F.cherry.prog = CHERRY.hours * 3600e3; refreshAll(); } } };
}

/* Dec 2026: merge the farm into the main island. Two meadow lobes fill the water notches between the island's east shore and the
   farm's north and south flanks, so the farm reads as one broad peninsula joined to the island instead of a near-detached islet. */
const LOBES = [
  { cx: 42.6, cz: 17.6, rx: 7.8, rz: 6.4 },   // north notch
  { cx: 43.6, cz: -8.4, rx: 8.4, rz: 6.6 },   // south notch
];
function lobeSurf(x, z) {
  let best = Infinity;
  for (const L of LOBES) { const dx = (x - L.cx) / L.rx, dz = (z - L.cz) / L.rz; const d = Math.sqrt(dx * dx + dz * dz) * (1 + 0.07 * noise(x * 0.35 + 3, z * 0.35 - 1)); if (d < best) best = d; }
  if (best > 1.3) return -Infinity;
  const isl = islandSurfH(x, z);
  const bumps = 0.09 * fbm(x * 0.11 + 5, z * 0.11 - 2, 3);
  let top = 0.07 + bumps;
  if (isFinite(isl) && isl > -0.35) top = isl + (top - isl) * sm(33.0, 38.0, x) + 0.012; // meet the island's dry ground on the west side (ignore its underwater skirt)
  const rim = top;
  let y = rim + (-2.8 - rim) * Math.pow(sm(0.8, 1.24, best), 1.35);
  if (isFinite(isl) && isl > y) y = isl - 0.05; // tuck under the island where the island is higher
  return y;
}
export function farmSurf(x, z) { return Math.max(farmSurf0(x, z), lobeSurf(x, z)); }

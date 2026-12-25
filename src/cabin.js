// 🔨 Construction: a buildable 3D cabin on the east meadow plot (layout.js CABIN) + 6 add-ons + Mochi & Juniper moving in.
// Everything here is THIS visitor's own save, stored in localStorage 'mochi.cabin' (Save Sync picks up every mochi.* key automatically):
//   { v: 1, stage: 0..3, addons: { porch, fireplace, tackleBench, smokehouse, workshop, lanterns }, movedIn: false, tinkers: 0, lumber: n }
// lumber = 🪵 building supplies, earned by the repeatable "tinker & improve" action (local, never touches Mochi's shared brain bag).
// XP goes to the Construction skill (skills.js). Cross-skill synergies (next step) can read getCabinState() / CABIN_ADDONS[id].synergy.
import * as THREE from 'three';
import { CABIN, groundY } from './layout.js';
import { makePanel, esc } from './meta.js';
import { fmtXp, MAX_LEVEL } from './skills.js';
import { bindSynergyCabin, getLumberDiscount, discountedLumber, addonBonusText } from './synergies.js'; // 🔗 cross-skill synergies

export const CABIN_KEY = 'mochi.cabin';
export const ADDON_IDS = ['porch', 'fireplace', 'tackleBench', 'smokehouse', 'workshop', 'lanterns'];
export const START_LUMBER = 16;
export const STAGE_NAMES = ['staked building plot', 'stone foundation + timber floor', 'log walls + doorway + windows', 'finished cabin'];
export const CABIN_STAGES = [
  null,
  { n: 1, name: 'Stone Foundation', icon: '🪨', lvl: 2, lumber: 4, xp: 90, desc: 'river stones around the edge + a timber floor deck' },
  { n: 2, name: 'Log Walls', icon: '🪵', lvl: 3, lumber: 6, xp: 140, desc: 'warm log walls, a framed doorway + side windows' },
  { n: 3, name: 'Roof & Door', icon: '🏠', lvl: 4, lumber: 8, xp: 220, desc: 'pitched timber roof, wooden door, glowing windows + welcome mat' },
];
export const CABIN_ADDONS = {
  porch:       { name: 'Cozy Front Porch & Chairs', icon: '🪑', lvl: 4, lumber: 4, xp: 120, desc: 'extended deck + two tiny chairs out front', synergy: '+hangout bonus', hooks: [] },
  fireplace:   { name: 'Stone Chimney & Hearth',    icon: '🔥', lvl: 5, lumber: 5, xp: 150, desc: 'stone chimney with smoke curling out of it', synergy: '+Cooking bonus', hooks: ['cooking'] },
  tackleBench: { name: 'Tackle Bench',              icon: '🎣', lvl: 5, lumber: 4, xp: 140, desc: 'fishing rod rack & tackle table beside the cabin', synergy: '+Fishing bonus', hooks: ['fishing'] },
  smokehouse:  { name: 'Smokehouse',                icon: '🍖', lvl: 6, lumber: 5, xp: 160, desc: 'tiny timber smoker beside the cabin', synergy: '+Cooking bonus', hooks: ['cooking'] },
  workshop:    { name: 'Workshop & Tool Rack',      icon: '🪚', lvl: 6, lumber: 6, xp: 180, desc: 'workbench, vise & tool rack beside the cabin', synergy: '+Mining/Smithing bonus', hooks: ['mining', 'smithing'] },
  lanterns:    { name: 'Flower Boxes & Porch Lanterns', icon: '🏮', lvl: 4, lumber: 3, xp: 110, desc: 'window boxes + warm glowing lanterns', synergy: '+Foraging bonus', hooks: ['foraging'] },
};
export const TINKER_XP = 22, TINKER_LUMBER = 2, TINKER_CD = 20;

const fresh = () => ({ v: 1, stage: 0, addons: Object.fromEntries(ADDON_IDS.map((k) => [k, false])), movedIn: false, tinkers: 0, lumber: START_LUMBER, lastTinker: 0 });
export function normalizeCabin(j) {
  const S = fresh(); if (!j || typeof j !== 'object') return S;
  S.stage = Math.max(0, Math.min(3, Math.floor(+j.stage || 0)));
  for (const k of ADDON_IDS) S.addons[k] = !!j.addons?.[k];
  S.movedIn = !!j.movedIn; S.tinkers = Math.max(0, j.tinkers | 0);
  S.lumber = Number.isFinite(+j.lumber) ? Math.max(0, Math.floor(+j.lumber)) : START_LUMBER;
  S.lastTinker = Math.max(0, +j.lastTinker || 0);
  return S;
}
export function getCabinState(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  let j = null; try { j = JSON.parse(storage?.getItem(CABIN_KEY) || 'null'); } catch { /* fresh */ }
  return normalizeCabin(j);
}

function textPlane(lines, { w = 256, h = 128, bg = '#f3e3bf', fg = '#4a2f1a', border = '#8a5a32', font = 30, pw = 1, ph = 0.5 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold ' + font + 'px system-ui, sans-serif';
  lines.forEach((t, i) => g.fillText(t, w / 2, h * (i + 1) / (lines.length + 1)));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
}
function blueprintPlane() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 192; const g = c.getContext('2d');
  g.fillStyle = '#2d5fa8'; g.fillRect(0, 0, 256, 192); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3;
  g.strokeRect(40, 70, 176, 80); g.beginPath(); g.moveTo(30, 72); g.lineTo(128, 22); g.lineTo(226, 72); g.stroke(); g.strokeRect(112, 104, 32, 46);
  g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1; for (let x = 0; x < 256; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 192); g.stroke(); } for (let y = 0; y < 192; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.fillStyle = '#fff'; g.font = 'bold 22px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('CABIN PLAN', 128, 180);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.7), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
}
function bubbleSprite(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.font = 'bold 40px system-ui, sans-serif'; const tw = Math.min(480, g.measureText(text).width + 48);
  g.fillStyle = 'rgba(255, 250, 240, 0.95)'; g.strokeStyle = '#e7a7b8'; g.lineWidth = 6;
  const x0 = (512 - tw) / 2; g.beginPath(); g.roundRect(x0, 12, tw, 92, 40); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(246, 102); g.lineTo(266, 102); g.lineTo(256, 122); g.closePath(); g.fill();
  g.fillStyle = '#4a2233'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 58);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.scale.set(2.3, 0.575, 1); s.visible = false; return s;
}
function heartTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#ff5d8a'; g.beginPath(); g.moveTo(32, 56); g.bezierCurveTo(4, 36, 8, 10, 32, 24); g.bezierCurveTo(56, 10, 60, 36, 32, 56); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createCabin({ scene, camera, dom, skills, features, mochi, say = () => {}, sfx = () => {}, isBusy = () => false, params = new URLSearchParams(location.search) }) {
  const storage = (() => { try { return localStorage; } catch { return null; } })();
  const S = getCabinState(storage);
  // preview-only overrides (?cabin=3&cabinaddons=all&cabinlumber=40): not saved unless the visitor builds something
  let preview = false;
  if (params.get('cabin') != null) { S.stage = Math.max(0, Math.min(3, +params.get('cabin') | 0)); preview = true; }
  if (params.get('cabinaddons')) { const a = params.get('cabinaddons'); for (const k of ADDON_IDS) S.addons[k] = a === 'all' || a.split(',').includes(k); preview = true; }
  if (params.get('cabinlumber') != null) { S.lumber = Math.max(0, +params.get('cabinlumber') | 0); preview = true; }
  const save = () => { preview = false; try { storage?.setItem(CABIN_KEY, JSON.stringify(S)); } catch { /* private mode */ } };
  const listeners = [];
  const snapshot = () => JSON.parse(JSON.stringify({ stage: S.stage, addons: S.addons, movedIn: S.movedIn, tinkers: S.tinkers, lumber: S.lumber }));
  const emit = (ev) => { for (const f of listeners) { try { f(ev, snapshot()); } catch (e) { console.warn('cabin listener', e); } } };
  const play = (k) => { try { sfx(k); } catch { /* audio optional */ } };
  const lv = () => skills?.level?.('construction') ?? 1;

  /* Juniper relationship: 'dating' is the top stage in crush.js (affection >= 85) = all loved up */
  const crushStage = () => features?.crush?.stage || (features?.crush ? 'stranger' : null);
  const lovedUp = () => crushStage() === 'dating';
  const herName = () => { const n = features?.crush?.name; return n && n !== '???' ? n : 'juniper'; };
  function refreshMoveIn() {
    if (S.stage >= 3 && lovedUp() && !S.movedIn) {
      S.movedIn = true; if (!preview) save();
      say(`${herName()} moved into the cabin with me!! 💕🏡`, 5); play('levelup'); emit('movein');
    }
    syncVisuals();
  }

  /* ═════════ 3D ═════════ */
  const G = new THREE.Group(); G.name = 'cabin'; scene.add(G);
  const gy = groundY(CABIN.x, CABIN.z); G.position.set(CABIN.x, gy, CABIN.z); G.rotation.y = CABIN.yaw;
  const flat = (col, r = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: r, flatShading: true, ...extra });
  const M = {
    log: flat(0x9a6438), logD: flat(0x744626), logEnd: flat(0xd9b27c), plank: flat(0xc4935a), plankD: flat(0xa6764a),
    stone: flat(0x8b8680, 1), stoneD: flat(0x67625d, 1), roof: flat(0x5e6b52), roofD: flat(0x47523e), trim: flat(0xf2e6cc),
    door: flat(0x6b3f22), dirt: new THREE.MeshStandardMaterial({ color: 0x9c7a52, roughness: 1 }), stake: flat(0xd8b27a),
    dark: flat(0x241a14), iron: flat(0x3a3f46, 0.5, { metalness: 0.5 }), red: flat(0xb8402f), teal: flat(0x3f7f8c),
    glass: new THREE.MeshStandardMaterial({ color: 0x3a2a1a, emissive: 0xffb454, emissiveIntensity: 0.25, roughness: 0.4 }),
    rope: flat(0xd8c69a), leaf: flat(0x4f8a3a), pink: flat(0xf08ab0), yellow: flat(0xf2c94c), white: flat(0xf6f1e6),
    green: flat(0x3b6f4a), greenD: flat(0x2b5438), steel: flat(0xb8bcc2, 0.4, { metalness: 0.6 }),
  };
  const glowMats = [];
  const box = (w, h, d, x, y, z, m, parent) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = true; q.receiveShadow = true; parent.add(q); return q; };
  const cyl = (rt, rb, h, x, y, z, m, parent, seg = 8) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); q.position.set(x, y, z); q.castShadow = true; q.receiveShadow = true; parent.add(q); return q; };
  const grp = (name) => { const g = new THREE.Group(); g.name = name; G.add(g); return g; };
  const W = 3.6, D = 3.0, FY = 0.42;
  const stageG = [grp('cabin-plot'), grp('cabin-foundation'), grp('cabin-walls'), grp('cabin-roof')];

  // stage 0: staked plot with corner posts, string line, blueprint sign, lumber pile
  { const g = stageG[0];
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.2, D + 1.4), M.dirt); dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.03; dirt.receiveShadow = true; g.add(dirt);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [sx * (W / 2 + 0.3), sz * (D / 2 + 0.3)]);
    for (const [x, z] of corners) { cyl(0.05, 0.07, 0.8, x, 0.4, z, M.stake, g, 6); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), M.red); tip.position.set(x, 0.84, z); g.add(tip); }
    for (let i = 0; i < 4; i++) { const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4]; const len = Math.hypot(bx - ax, bz - az);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 4), M.rope); s.position.set((ax + bx) / 2, 0.66, (az + bz) / 2); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - ax, 0, bz - az).normalize()); g.add(s); }
    for (const sx of [-1, 1]) cyl(0.035, 0.035, 1.3, sx * 0.55 + 2.9, 0.65, 1.6, M.stake, g, 6);
    const bp = blueprintPlane(); bp.position.set(2.9, 1.15, 1.66); g.add(bp);
    for (let i = 0; i < 3; i++) { const y = 0.13 + (i === 2 ? 0.22 : 0), z = 1.2 + (i === 2 ? 0.13 : i * 0.26);
      const l = cyl(0.11, 0.12, 1.3, -2.7, y, z, M.log, g, 7); l.rotation.z = Math.PI / 2; const e = cyl(0.1, 0.1, 0.02, -2.04, y, z, M.logEnd, g, 7); e.rotation.z = Math.PI / 2; }
  }
  // stage 1: stone foundation + timber deck
  { const g = stageG[1];
    box(W + 0.3, 0.3, D + 0.3, 0, 0.15, 0, M.stoneD, g);
    for (let x = -W / 2; x <= W / 2 + 0.01; x += 0.45) for (const sz of [-1, 1]) { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), (Math.round(x * 10) % 2) ? M.stone : M.stoneD); st.position.set(x, 0.2, sz * (D / 2 + 0.12)); st.rotation.set(x, x * 2, 0.3); st.scale.set(1.2, 0.8, 0.8); st.castShadow = true; g.add(st); }
    for (let z = -D / 2; z <= D / 2 + 0.01; z += 0.45) for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), M.stone); st.position.set(sx * (W / 2 + 0.12), 0.2, z); st.rotation.set(z, 0.4, z); st.scale.set(0.8, 0.8, 1.2); st.castShadow = true; g.add(st); }
    const n = 12; for (let i = 0; i < n; i++) box(W / n - 0.02, 0.12, D, -W / 2 + (i + 0.5) * W / n, FY - 0.06, 0, i % 2 ? M.plank : M.plankD, g);
  }
  // stage 2: log walls, framed doorway, side windows
  const WH = 1.9;
  const winPanes = [];
  function splitSegs(lo, hi, cuts) { let x = lo; const segs = []; for (const [a, b] of cuts) { if (a > x) segs.push([x, a]); x = Math.max(x, b); } if (x < hi) segs.push([x, hi]); return segs; }
  function logWallX(g, z, holes = []) {
    const rows = 7, rh = (WH - FY) / rows;
    for (let r = 0; r < rows; r++) { const y = FY + rh * (r + 0.5);
      const cuts = holes.filter((h) => y > h.y0 && y < h.y1).map((h) => [h.x0, h.x1]).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of splitSegs(-W / 2, W / 2, cuts)) { if (b - a < 0.05) continue; const l = cyl(rh * 0.56, rh * 0.56, b - a, (a + b) / 2, y, z, r % 2 ? M.log : M.logD, g, 7); l.rotation.z = Math.PI / 2; } }
  }
  function logWallZ(g, x, holes = []) {
    const rows = 7, rh = (WH - FY) / rows;
    for (let r = 0; r < rows; r++) { const y = FY + rh * (r + 0.5);
      const cuts = holes.filter((h) => y > h.y0 && y < h.y1).map((h) => [h.x0, h.x1]).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of splitSegs(-D / 2, D / 2, cuts)) { if (b - a < 0.05) continue; const l = cyl(rh * 0.56, rh * 0.56, b - a, x, y, (a + b) / 2, r % 2 ? M.logD : M.log, g, 7); l.rotation.x = Math.PI / 2; } }
  }
  const doorHole = { x0: -0.42, x1: 0.42, y0: FY - 0.1, y1: FY + 1.25 };
  const frontWin = [-1.2, 1.2].map((x) => ({ x0: x - 0.34, x1: x + 0.34, y0: FY + 0.55, y1: FY + 1.2 }));
  const sideWin = [{ x0: -0.36, x1: 0.36, y0: FY + 0.55, y1: FY + 1.2 }];
  { const g = stageG[2];
    logWallX(g, D / 2, [doorHole, ...frontWin]); logWallX(g, -D / 2, sideWin);
    logWallZ(g, -W / 2, sideWin); logWallZ(g, W / 2, sideWin);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let r = 0; r < 7; r++) { const y = FY + (WH - FY) / 7 * (r + 0.5);
      const e1 = cyl(0.125, 0.125, 0.12, sx * (W / 2 + 0.1), y, sz * D / 2, M.logEnd, g, 7); e1.rotation.z = Math.PI / 2;
      const e2 = cyl(0.125, 0.125, 0.12, sx * W / 2, y, sz * (D / 2 + 0.1), M.logEnd, g, 7); e2.rotation.x = Math.PI / 2; }
    for (const sx of [-1, 1]) box(0.12, 1.3, 0.2, sx * 0.47, FY + 0.65, D / 2 + 0.02, M.trim, g);
    box(1.1, 0.14, 0.22, 0, FY + 1.33, D / 2 + 0.02, M.trim, g);
    box(0.8, 1.25, 0.04, 0, FY + 0.62, D / 2 - 0.08, M.dark, g);
    const frame = (x, y, z, ry) => { const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f);
      box(0.8, 0.08, 0.1, 0, 0.36, 0, M.trim, f); box(0.8, 0.08, 0.1, 0, -0.36, 0, M.trim, f); box(0.08, 0.8, 0.1, 0.36, 0, 0, M.trim, f); box(0.08, 0.8, 0.1, -0.36, 0, 0, M.trim, f);
      winPanes.push(box(0.68, 0.66, 0.03, 0, 0, -0.02, M.dark, f));
      box(0.04, 0.66, 0.05, 0, 0, 0.02, M.trim, f); box(0.68, 0.04, 0.05, 0, 0, 0.02, M.trim, f); };
    for (const x of [-1.2, 1.2]) frame(x, FY + 0.875, D / 2 + 0.08, 0);
    frame(-W / 2 - 0.08, FY + 0.875, 0, -Math.PI / 2); frame(W / 2 + 0.08, FY + 0.875, 0, Math.PI / 2); frame(0, FY + 0.875, -D / 2 - 0.08, Math.PI);
  }
  // stage 3: pitched roof, door, glowing windows, welcome mat, steps
  const RIDGE = WH + 1.15;
  { const g = stageG[3];
    const over = 0.45, run = W / 2 + over, rise = RIDGE - WH + 0.05, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const sx of [-1, 1]) { const slab = box(len, 0.12, D + over * 2, sx * run / 2, WH - 0.05 + rise / 2, 0, M.roof, g); slab.rotation.z = -sx * ang;
      for (let k = 1; k < 5; k++) { const t = k / 5; const b = box(0.05, 0.04, D + over * 2 + 0.02, sx * run * t, WH + 0.0 + rise * (1 - t) + 0.05, 0, M.roofD, g); b.rotation.z = -sx * ang; } }
    const ridge = cyl(0.09, 0.09, D + over * 2 + 0.05, 0, RIDGE + 0.04, 0, M.logD, g, 6); ridge.rotation.x = Math.PI / 2;
    for (const sz of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-W / 2, WH - 0.02); sh.lineTo(W / 2, WH - 0.02); sh.lineTo(0, RIDGE - 0.08); sh.closePath();
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshStandardMaterial({ color: 0xa6764a, roughness: 0.9, side: THREE.DoubleSide })); m.position.z = sz * (D / 2 + 0.01); m.castShadow = true; g.add(m);
      for (const sx of [-1, 1]) { const b = box(len * 0.98, 0.1, 0.08, sx * run / 2, WH + rise / 2 + 0.02, sz * (D / 2 + 0.05), M.trim, g); b.rotation.z = -sx * ang; } }
    const gw = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), M.glass); gw.position.set(0, WH + 0.42, D / 2 + 0.03); g.add(gw);
    const gr = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.035, 6, 14), M.trim); gr.position.copy(gw.position); gr.position.z += 0.01; g.add(gr);
    glowMats.push({ m: M.glass, day: 0.25, night: 2.4 });
    box(0.8, 1.24, 0.08, 0, FY + 0.62, D / 2 + 0.04, M.door, g);
    for (const x of [-0.2, 0.2]) box(0.03, 1.1, 0.02, x, FY + 0.62, D / 2 + 0.09, M.logD, g);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe0b64a, metalness: 0.7, roughness: 0.3 })); knob.position.set(0.28, FY + 0.62, D / 2 + 0.1); g.add(knob);
    const dw = new THREE.Mesh(new THREE.CircleGeometry(0.13, 10), M.glass); dw.position.set(0, FY + 0.95, D / 2 + 0.09); g.add(dw);
    box(1.1, 0.2, 0.45, 0, 0.2, D / 2 + 0.45, M.stone, g); box(1.2, 0.12, 0.4, 0, 0.06, D / 2 + 0.85, M.stoneD, g);
    const mat = textPlane(['welcome'], { w: 256, h: 128, bg: '#8c6a45', fg: '#f6e7c8', border: '#6b4e30', font: 44, pw: 0.8, ph: 0.42 }); mat.rotation.x = -Math.PI / 2; mat.position.set(0, FY + 0.012, D / 2 - 0.3); g.add(mat);
  }

  /* ── add-ons ── */
  const addG = {}; for (const k of ADDON_IDS) addG[k] = grp('cabin-' + k);
  const chair = (g, x, z, ry, col) => { const c = new THREE.Group(); c.position.set(x, FY, z); c.rotation.y = ry; g.add(c);
    box(0.42, 0.05, 0.4, 0, 0.24, 0, M.plank, c); box(0.42, 0.42, 0.05, 0, 0.46, -0.18, col, c);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.05, 0.24, 0.05, sx * 0.17, 0.12, sz * 0.16, col, c);
    for (const sx of [-1, 1]) box(0.04, 0.05, 0.36, sx * 0.2, 0.4, -0.02, col, c); return c; };
  const PZ = D / 2;
  { const g = addG.porch;
    const pd = 1.5, pw = W + 0.4;
    for (let i = 0; i < 7; i++) box(pw, 0.1, pd / 7 - 0.02, 0, FY - 0.05, PZ + 0.1 + (i + 0.5) * pd / 7, i % 2 ? M.plank : M.plankD, g);
    for (const sx of [-1, 1]) box(0.16, FY - 0.1, 0.16, sx * (pw / 2 - 0.15), (FY - 0.1) / 2, PZ + pd - 0.05, M.stoneD, g);
    box(1.1, 0.16, 0.4, 0, 0.08, PZ + pd + 0.3, M.stone, g);
    for (const sx of [-1, 1]) { cyl(0.07, 0.08, 1.75, sx * (pw / 2 - 0.12), FY + 0.87, PZ + pd - 0.1, M.logD, g, 7);
      box(0.06, 0.06, pd - 0.2, sx * (pw / 2 - 0.12), FY + 0.55, PZ + pd / 2, M.plankD, g);
      for (let k = 0; k < 3; k++) box(0.04, 0.5, 0.04, sx * (pw / 2 - 0.12), FY + 0.28, PZ + 0.35 + k * 0.45, M.plankD, g); }
    const pr = box(pw + 0.3, 0.08, pd + 0.5, 0, FY + 1.85, PZ + pd / 2 + 0.05, M.roof, g); pr.rotation.x = 0.18;
    chair(g, -1.15, PZ + 0.75, 0.25, M.red); chair(g, 1.15, PZ + 0.75, -0.25, M.teal);
    cyl(0.2, 0.17, 0.3, 0, FY + 0.15, PZ + 0.8, M.log, g, 8);
    cyl(0.05, 0.045, 0.08, 0.05, FY + 0.34, PZ + 0.8, M.white, g, 8);
  }
  const puff = (arr, n, size, col, top, sx, sz) => { const m = new THREE.MeshStandardMaterial({ color: col, roughness: 1, transparent: true, opacity: 0.7, flatShading: true });
    for (let i = 0; i < n; i++) { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), m.clone()); p.userData.t = i / n; arr.push({ p, top, sx, sz }); } };
  const smoke = [], smoke2 = [];
  { const g = addG.fireplace; const sx = 1.15, sz = -0.35; const top = RIDGE + 0.55;
    box(0.55, top - 0.1, 0.55, sx, (top - 0.1) / 2, sz, M.stone, g);
    for (let y = 0.4; y < top - 0.2; y += 0.32) box(0.58, 0.03, 0.58, sx, y, sz, M.stoneD, g);
    box(0.7, 0.1, 0.7, sx, top - 0.05, sz, M.stoneD, g);
    box(0.34, 0.12, 0.34, sx, top + 0.05, sz, M.dark, g);
    for (let i = 0; i < 3; i++) { const l = cyl(0.08, 0.08, 0.7, W / 2 + 0.45, 0.09 + (i === 2 ? 0.15 : 0), -0.9 + (i === 2 ? 0.13 : i * 0.18), M.log, g, 6); l.rotation.x = Math.PI / 2; }
    puff(smoke, 6, 0.16, 0xe8e4de, top + 0.1, sx, sz); for (const s of smoke) addG.fireplace.add(s.p);
  }
  { const g = addG.tackleBench; const x = -W / 2 - 1.05;
    box(1.3, 0.08, 0.6, x, 0.72, 0.2, M.plank, g); for (const dx of [-0.55, 0.55]) for (const dz of [-0.22, 0.22]) box(0.07, 0.72, 0.07, x + dx, 0.36, 0.2 + dz, M.logD, g);
    box(0.36, 0.22, 0.26, x - 0.35, 0.87, 0.2, M.green, g); box(0.37, 0.04, 0.27, x - 0.35, 0.99, 0.2, M.greenD, g);
    cyl(0.09, 0.07, 0.12, x + 0.25, 0.82, 0.25, M.red, g, 8);
    for (const dz of [-0.7, 0.7]) cyl(0.04, 0.05, 1.3, x - 0.1, 0.65, dz, M.stake, g, 6);
    const bar = cyl(0.03, 0.03, 1.5, x - 0.1, 1.22, 0, M.stake, g, 6); bar.rotation.x = Math.PI / 2;
    [0x3aa8d8, 0xd8503a, 0xe0c040].forEach((col, i) => { const rod = cyl(0.012, 0.022, 1.9, x - 0.02, 0.92, -0.45 + i * 0.45, flat(col), g, 5); rod.rotation.x = 0.12 * (i - 1); rod.rotation.z = -0.12;
      const reel = cyl(0.05, 0.05, 0.04, x + 0.08, 0.42, -0.45 + i * 0.45, M.iron, g, 8); reel.rotation.z = Math.PI / 2; });
  }
  { const g = addG.smokehouse; const x = W / 2 + 1.15, z = -1.25;
    box(1.1, 0.12, 1.0, x, 0.06, z, M.stoneD, g);
    for (let r = 0; r < 5; r++) { const y = 0.12 + 0.2 * (r + 0.5); for (const s of [-1, 1]) { const a = cyl(0.1, 0.1, 1.1, x, y, z + s * 0.45, r % 2 ? M.log : M.logD, g, 6); a.rotation.z = Math.PI / 2; const b = cyl(0.1, 0.1, 1.0, x + s * 0.5, y, z, r % 2 ? M.logD : M.log, g, 6); b.rotation.x = Math.PI / 2; } }
    box(0.34, 0.62, 0.04, x, 0.43, z + 0.48, M.door, g);
    for (const s of [-1, 1]) { const rf = box(0.85, 0.07, 1.2, x + s * 0.33, 1.32, z, M.roofD, g); rf.rotation.z = -s * 0.62; }
    cyl(0.07, 0.08, 0.4, x, 1.62, z - 0.2, M.iron, g, 6);
    puff(smoke2, 4, 0.11, 0xd8d0c4, 1.85, x, z - 0.2); for (const s of smoke2) g.add(s.p);
  }
  { const g = addG.workshop; const x = W / 2 + 1.2, z = 1.0;
    box(1.5, 0.08, 0.65, x, 0.78, z, M.plank, g); for (const dx of [-0.65, 0.65]) for (const dz of [-0.25, 0.25]) box(0.08, 0.78, 0.08, x + dx, 0.39, z + dz, M.logD, g);
    box(1.4, 0.05, 0.55, x, 0.35, z, M.plankD, g);
    box(0.2, 0.16, 0.14, x + 0.55, 0.9, z + 0.2, M.iron, g);
    const hh = cyl(0.018, 0.02, 0.36, x - 0.3, 0.86, z, M.stake, g, 6); hh.rotation.z = Math.PI / 2; box(0.08, 0.07, 0.16, x - 0.12, 0.87, z, M.iron, g);
    const saw = box(0.5, 0.1, 0.015, x - 0.05, 0.83, z - 0.18, M.steel, g); saw.rotation.y = 0.2;
    box(1.5, 0.8, 0.05, x, 1.45, z - 0.42, M.plankD, g); for (const dx of [-0.7, 0.7]) box(0.07, 1.85, 0.07, x + dx, 0.92, z - 0.42, M.logD, g);
    box(0.06, 0.4, 0.03, x - 0.45, 1.45, z - 0.38, M.iron, g); box(0.2, 0.1, 0.04, x - 0.45, 1.66, z - 0.38, M.iron, g);
    box(0.05, 0.45, 0.03, x - 0.1, 1.42, z - 0.38, M.stake, g);
    const sq = box(0.3, 0.3, 0.02, x + 0.3, 1.45, z - 0.38, M.yellow, g); sq.rotation.z = Math.PI / 4;
    box(0.36, 0.08, 0.03, x + 0.5, 1.3, z - 0.38, M.steel, g);
  }
  const lanternGlow = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46b, emissiveIntensity: 0.6, roughness: 0.5 });
  glowMats.push({ m: lanternGlow, day: 0.5, night: 3.0 });
  { const g = addG.lanterns;
    const flowerBox = (x, y, z, ry) => { const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f); box(0.86, 0.18, 0.22, 0, 0, 0.1, M.logD, f);
      [M.pink, M.yellow, M.white, M.pink, M.yellow].forEach((m, i) => { const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), m); fl.position.set(-0.32 + i * 0.16, 0.15, 0.1); f.add(fl); const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), M.leaf); lf.position.set(-0.24 + i * 0.16, 0.1, 0.12); f.add(lf); }); };
    flowerBox(-1.2, FY + 0.42, PZ + 0.1, 0); flowerBox(1.2, FY + 0.42, PZ + 0.1, 0);
    flowerBox(-W / 2 - 0.1, FY + 0.42, 0, -Math.PI / 2); flowerBox(W / 2 + 0.1, FY + 0.42, 0, Math.PI / 2);
    const lantern = (x, y, z) => { const l = new THREE.Group(); l.position.set(x, y, z); g.add(l); box(0.14, 0.2, 0.14, 0, 0, 0, lanternGlow, l); box(0.18, 0.03, 0.18, 0, 0.11, 0, M.iron, l); box(0.18, 0.03, 0.18, 0, -0.11, 0, M.iron, l); cyl(0.012, 0.012, 0.18, 0, 0.2, 0, M.iron, l, 4); };
    for (const sx of [-1, 1]) lantern(sx * 0.62, FY + 1.55, PZ + 0.2);
    for (const sx of [-1, 1]) { cyl(0.04, 0.05, 1.2, sx * 1.55, 0.6, PZ + 2.25, M.logD, g, 6); lantern(sx * 1.55, 1.28, PZ + 2.25); }
    for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), lanternGlow); b.position.set(-1.5 + i * 0.5, WH - 0.08 - Math.sin(i / 6 * Math.PI) * 0.12, PZ + 0.42); g.add(b); }
  }
  // move-in decor: heart wreath over the door + warm double glow + floating hearts + speech bubbles
  const loveG = grp('cabin-love');
  { const g = loveG; const wreath = new THREE.Group(); wreath.position.set(0, FY + 1.6, PZ + 0.12); loveG.userData.wreath = wreath; g.add(wreath);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), i % 3 ? M.leaf : M.pink); l.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0); wreath.add(l); }
    const hs = new THREE.Shape(); hs.moveTo(0, -0.1); hs.bezierCurveTo(-0.16, 0.02, -0.1, 0.14, 0, 0.06); hs.bezierCurveTo(0.1, 0.14, 0.16, 0.02, 0, -0.1);
    const heart = new THREE.Mesh(new THREE.ShapeGeometry(hs), new THREE.MeshStandardMaterial({ color: 0xff5d8a, emissive: 0xff3d78, emissiveIntensity: 0.5, side: THREE.DoubleSide })); heart.position.z = 0.06; wreath.add(heart);
    glowMats.push({ m: heart.material, day: 0.4, night: 1.6 });
  }
  const loveLight = new THREE.PointLight(0xffb070, 0, 7, 1.6); loveLight.position.set(0, FY + 1.2, PZ + 1.0); loveG.add(loveLight);
  const winLight = new THREE.PointLight(0xffb454, 0, 6, 1.6); winLight.position.set(0, FY + 1.0, PZ + 0.8); G.add(winLight);
  const heartTex = heartTexture(); const hearts = [];
  for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, opacity: 0, depthWrite: false })); s.scale.set(0.28, 0.28, 1); s.userData.t = i * 0.9; loveG.add(s); hearts.push(s); }
  const bubbles = [bubbleSprite('our cabin!! 💕'), bubbleSprite('home sweet home, mochi'), bubbleSprite('i love living here with you'), bubbleSprite('porch snacks later? 🍪')];
  for (const b of bubbles) loveG.add(b);

  let shownKey = '';
  function syncVisuals() {
    const key = JSON.stringify([S.stage, S.addons, S.movedIn]); if (key === shownKey) return; shownKey = key;
    stageG[0].visible = S.stage === 0;
    stageG[1].visible = S.stage >= 1;
    stageG[2].visible = S.stage >= 2;
    stageG[3].visible = S.stage >= 3;
    for (const pane of winPanes) pane.material = S.stage >= 3 ? M.glass : M.dark;
    for (const k of ADDON_IDS) addG[k].visible = S.stage >= 3 && !!S.addons[k];
    loveG.visible = S.stage >= 3 && !!S.movedIn;
    loveG.userData.wreath?.position.set(0, S.addons.porch ? FY + 1.5 : FY + 1.6, S.addons.porch ? PZ + 1.52 : PZ + 0.12);
  }

  /* Juniper hangs out on the porch once moved in (after crush.update has placed her for the frame) */
  const localToWorld = (lx, lz) => { const c = Math.cos(CABIN.yaw), s = Math.sin(CABIN.yaw); return [CABIN.x + lx * c + lz * s, CABIN.z - lx * s + lz * c]; };
  const porchLocal = () => (S.addons.porch ? [0.55, PZ + 0.85] : [0.7, PZ + 1.05]);
  let herPlaced = false, bubbleT = 5, bubbleI = 0, bubbleShow = 0;
  function placeJuniper(dt) {
    const crush = features?.crush; const her = crush?.her;
    if (!her) return;
    if (!(S.movedIn && S.stage >= 3)) { if (herPlaced) { herPlaced = false; crush.replace?.(); } return; }
    const [lx, lz] = porchLocal(); const [wx, wz] = localToWorld(lx, lz);
    her.position.set(wx, groundY(wx, wz) + FY, wz);
    const mp = mochi?.root?.position; if (mp && Math.hypot(mp.x - wx, mp.z - wz) < 8) her.rotation.y = Math.atan2(mp.x - wx, mp.z - wz); else her.rotation.y = CABIN.yaw;
    herPlaced = true;
    bubbleT -= dt;
    if (bubbleT <= 0) { bubbleT = 10 + Math.random() * 6; bubbleShow = 4.5; for (const q of bubbles) q.visible = false; bubbles[bubbleI++ % bubbles.length].visible = true; }
    if (bubbleShow > 0) { bubbleShow -= dt; if (bubbleShow <= 0) for (const q of bubbles) q.visible = false; }
    for (const b of bubbles) if (b.visible) { b.position.set(lx, (S.addons.porch ? FY + 2.75 : FY + 1.9) + Math.sin(performance.now() / 600) * 0.04, lz + 0.1); b.material.opacity = Math.min(1, bubbleShow / 0.5); }
  }

  let moveInT = 0.5, cdT = 0;
  function update(t, dt, night = 0) {
    moveInT -= dt; if (moveInT <= 0) { moveInT = 2; refreshMoveIn(); }
    for (const gm of glowMats) { gm.m.emissiveIntensity = gm.day + (gm.night - gm.day) * night; gm.m.userData.lamp = true; }
    winLight.intensity = S.stage >= 3 ? night * 2.2 : 0;
    loveLight.intensity = loveG.visible ? 0.6 + night * 2.6 : 0;
    const anim = (arr, drift) => { for (const s of arr) { s.p.userData.t = (s.p.userData.t + dt * 0.22) % 1; const u = s.p.userData.t; s.p.position.set(s.sx + Math.sin(u * 5 + s.sx) * 0.12 + u * drift, s.top + u * 1.6, s.sz + u * 0.25); s.p.scale.setScalar(0.6 + u * 1.3); s.p.material.opacity = 0.7 * (1 - u) * Math.min(1, u * 6); } };
    if (addG.fireplace.visible) anim(smoke, 0.35);
    if (addG.smokehouse.visible) anim(smoke2, 0.2);
    if (loveG.visible) for (const [i, h] of hearts.entries()) { const u = ((h.userData.t += dt * 0.35) % 3) / 3; h.position.set(Math.sin(t * 0.8 + i) * 0.9 + (i % 2 ? 0.6 : -0.6), FY + 1.4 + u * 2.2, PZ + 0.6 + Math.cos(t * 0.6 + i) * 0.4); h.material.opacity = Math.sin(u * Math.PI) * 0.9; }
    placeJuniper(dt);
    cdT -= dt; if (cdT <= 0) { cdT = 0.5; syncWalkup(); if (P.isOpen && tickRender()) render(); }
  }

  /* ═════════ actions ═════════ */
  const tinkerLeft = () => Math.max(0, Math.ceil((S.lastTinker + TINKER_CD * 1000 - Date.now()) / 1000));
  const bonusWood = () => (lv() >= 30 ? 1 : 0);
  /* 🔗 forged brackets (Smithing or Mining Lv 10+): stages & add-ons cost 1 🪵 less (min 1) */
  const cost = (base) => { try { return discountedLumber(base); } catch { return base; } };
  const costTxt = (base) => { const c = cost(base); return c < base ? '<s style="opacity:.6">' + base + '</s> ' + c + ' 🪵 <span style="opacity:.75">🔩</span>' : base + ' 🪵'; };
  function addLumber(n) { n = Math.floor(+n || 0); if (!n) return S.lumber; S.lumber = Math.max(0, S.lumber + n); if (!preview) save(); emit('lumber'); if (P.isOpen) render(); return S.lumber; }
  function checkStage(n) {
    if (n > 3) return { ok: false, why: 'the cabin is already finished' };
    if (n !== S.stage + 1) return { ok: false, why: n <= S.stage ? 'already built' : 'build the earlier stage first' };
    const st = CABIN_STAGES[n];
    if (lv() < st.lvl) return { ok: false, why: `needs Construction Lv ${st.lvl}`, st };
    const need = cost(st.lumber);
    if (S.lumber < need) return { ok: false, why: `needs ${need} 🪵 building supplies (you have ${S.lumber})`, st, need };
    return { ok: true, st, need };
  }
  function checkAddon(id) {
    const a = CABIN_ADDONS[id]; if (!a) return { ok: false, why: 'unknown add-on' };
    if (S.addons[id]) return { ok: false, why: 'already built', a };
    if (S.stage < 3) return { ok: false, why: 'finish the cabin first', a };
    if (lv() < a.lvl) return { ok: false, why: `needs Construction Lv ${a.lvl}`, a };
    const need = cost(a.lumber);
    if (S.lumber < need) return { ok: false, why: `needs ${need} 🪵 (you have ${S.lumber})`, a, need };
    return { ok: true, a, need };
  }
  function buildStage() {
    const n = S.stage + 1; const c = checkStage(n); if (!c.ok) { say(c.why, 2.5); return c; }
    S.lumber -= c.need ?? cost(c.st.lumber); S.stage = n; save();
    const r = skills?.grant?.('construction', c.st.xp, { src: 'cabin_stage' });
    play('build'); say(n < 3 ? `${c.st.name.toLowerCase()} built! +${r?.gain ?? c.st.xp} construction xp 🔨` : 'the cabin is finished!! 🏡🔨', 3.5);
    syncVisuals(); refreshMoveIn(); emit('stage'); if (P.isOpen) render();
    return { ok: true, stage: n, xp: r };
  }
  function buildAddon(id) {
    const c = checkAddon(id); if (!c.ok) { say(c.why, 2.5); return c; }
    S.lumber -= c.need ?? cost(c.a.lumber); S.addons[id] = true; save();
    const master = lv() >= 60 ? 1.1 : 1;
    const r = skills?.grant?.('construction', c.a.xp * master, { src: 'cabin_addon' });
    play('build'); say(`${c.a.name.toLowerCase()} built! +${r?.gain ?? c.a.xp} construction xp 🔨`, 3.5);
    syncVisuals(); emit('addon'); if (P.isOpen) render();
    return { ok: true, id, xp: r };
  }
  function tinker() {
    const left = tinkerLeft(); if (left > 0) { say(`still tidying up from the last tinker (${left}s)`, 2); return { ok: false, why: 'cooldown', left }; }
    S.lastTinker = Date.now(); S.tinkers++; const wood = TINKER_LUMBER + bonusWood(); S.lumber += wood; save();
    const where = S.stage >= 3 ? 'cabin' : 'treehouse';
    const r = skills?.grant?.('construction', TINKER_XP, { src: 'cabin_tinker' });
    play('build'); say(`tinkered on the ${where}: +${r?.gain ?? TINKER_XP} construction xp, +${wood} 🪵`, 3);
    emit('tinker'); if (P.isOpen) render();
    return { ok: true, xp: r, lumber: S.lumber };
  }

  /* ═════════ UI ═════════ */
  const css = document.createElement('style'); css.textContent = `
  #buildPanel .cb-top { display: flex; gap: 10px; align-items: center; background: #fff; border: 2px solid #f0e2c6; border-radius: 14px; padding: 8px 10px; margin: 4px 0 6px; }
  #buildPanel .cb-top .ic { font-size: 30px; }
  #buildPanel .cb-top .tx { flex: 1; min-width: 0; }
  #buildPanel .cb-top small { display: block; font-weight: 700; opacity: .75; font-size: 12px; }
  #buildPanel .cb-bar { height: 9px; border-radius: 5px; background: #eadfc8; overflow: hidden; margin-top: 5px; }
  #buildPanel .cb-bar i { display: block; height: 100%; background: linear-gradient(90deg, #e0a050, #c87f3a); }
  #buildPanel .cb-sup { display: flex; gap: 6px; flex-wrap: wrap; margin: 4px 0 6px; }
  #buildPanel .cb-sup span { background: #fff3df; border: 2px solid #f0e2c6; border-radius: 99px; padding: 3px 10px; font-size: 12.5px; }
  #buildPanel h3 { margin: 9px 0 3px; font-size: 15px; font-weight: 900; }
  #buildPanel .cb-steps { display: flex; gap: 4px; margin: 4px 0 6px; }
  #buildPanel .cb-steps span { flex: 1; text-align: center; font-size: 11px; padding: 5px 2px; border-radius: 9px; background: #f4ead7; border: 2px solid #ead9b8; line-height: 1.15; }
  #buildPanel .cb-steps span.done { background: #e3f4d8; border-color: #7ac36a; }
  #buildPanel .cb-steps span.next { background: #ffe7c2; border-color: #e0a050; }
  #buildPanel .cb-love { border-radius: 14px; padding: 8px 11px; margin: 6px 0; font-size: 13px; border: 2px solid #f0c6d4; background: #fff0f5; color: #6a2740; }
  #buildPanel .cb-love.moved { background: #ffe3ee; border-color: #f08ab0; }
  #buildPanel .row .syn { display: inline-block; margin-top: 3px; font-size: 11px; font-weight: 800; padding: 1px 7px; border-radius: 99px; background: #e6f1fb; color: #1f4f7a; }
  #buildPanel .row button.go { min-width: 74px; }
  #buildPanel .row { margin: 4px 0; padding: 6px 9px; }
  #buildPanel .cb-note { font-size: 12px; font-weight: 700; opacity: .75; margin: 2px 0 4px; }
  #buildPanel button.cb-tinker { width: 100%; margin-top: 2px; border: 0; border-radius: 12px; padding: 9px 13px; font-weight: 900; font-size: 14px; line-height: 1.25; font-family: inherit; color: #fff; background: linear-gradient(#e28a3a, #c8601e); cursor: pointer; }
  #buildPanel button.cb-tinker:disabled { background: #c9c0b0; cursor: default; }
  html[data-theme="dark"] #buildPanel .cb-top { background: var(--dm-raised); border-color: #45403a; }
  html[data-theme="dark"] #buildPanel .cb-bar { background: #45403a; }
  html[data-theme="dark"] #buildPanel .cb-sup span { background: #332e27; border-color: #45403a; }
  html[data-theme="dark"] #buildPanel .cb-steps span { background: #332e27; border-color: #45403a; }
  html[data-theme="dark"] #buildPanel .cb-steps span.done { background: #2b3a26; border-color: #6aa85a; }
  html[data-theme="dark"] #buildPanel .cb-steps span.next { background: #4a3820; border-color: #c89050; }
  html[data-theme="dark"] #buildPanel .cb-love { background: #3a2730; border-color: #6e4454; color: #ffd3e1; }
  html[data-theme="dark"] #buildPanel .cb-love.moved { background: #4a2a3a; border-color: #c06a8c; }
  html[data-theme="dark"] #buildPanel .row .syn { background: #24364a; color: #b9d8f5; }
  html[data-theme="dark"] #buildPanel button.cb-tinker:disabled { background: #4a453e; }
  #buildPanel .cb-active { color: #2f8a3a; }
  #buildPanel .row .syn.on { background: #e3f4df; color: #2a6a30; }
  #buildPanel .cb-disc { background: #e8eef8 !important; border-color: #b9c8e2 !important; }
  html[data-theme="dark"] #buildPanel .cb-active { color: #8fd48a; }
  html[data-theme="dark"] #buildPanel .row .syn.on { background: #243a26; color: #a6e0a0; }
  html[data-theme="dark"] #buildPanel .cb-disc { background: #24303f !important; border-color: #3d5270 !important; }
  `; document.head.appendChild(css);
  const P = makePanel('buildPanel', '🔨 Construction');
  let lastTick = '';
  const tickRender = () => { const k = `${tinkerLeft()}`; if (k === lastTick) return false; lastTick = k; return true; };
  function moveInBadge() {
    const nm = esc(herName());
    if (S.movedIn && S.stage >= 3) return `<div class="cb-love moved">💕 <b>moved in together!</b> mochi + ${nm} live in the cabin now. she's hanging out on the ${S.addons.porch ? 'porch' : 'front step'}.</div>`;
    if (S.stage >= 3) return `<div class="cb-love">🏡 <b>cabin built!</b> get ${nm} all loved up so she'll move in with mochi 💕 <small style="display:block;opacity:.8">relationship right now: ${esc(crushStage() || 'unknown')} (needs dating)</small></div>`;
    return `<div class="cb-love">🔒 move-in locked: finish the cabin (stage 3/3) and get ${nm} all loved up 💕</div>`;
  }
  function render() {
    const p = skills?.progress?.('construction') || { L: 1, x: 0, frac: 0, toNext: 0 };
    const left = tinkerLeft(); const thStage = features?.treehouse?.stage ?? 0;
    let h = `<div class="cb-top"><div class="ic">🔨</div><div class="tx"><b>Construction Lv ${p.L}</b><small>${fmtXp(p.x)} xp${p.L < MAX_LEVEL ? ` · ${fmtXp(p.toNext)} to Lv ${p.L + 1}` : ' · max level!'}</small><div class="cb-bar"><i style="width:${Math.round(p.frac * 100)}%"></i></div></div></div>`;
    h += `<div class="cb-sup"><span>🪵 building supplies: <b>${S.lumber}</b></span>${getLumberDiscount() ? '<span class="cb-disc">🔩 forged brackets: −1 🪵 on builds</span>' : ''}<span>🌳 treehouse: ${thStage >= 6 ? 'complete' : `stage ${thStage}/6`}</span><span>🔧 tinkers: ${S.tinkers}</span></div>`;
    h += `<button class="cb-tinker" data-cb="tinker" ${left > 0 ? 'disabled' : ''}>🔨 ${S.stage >= 3 ? 'tinker & improve' : 'treehouse / tinker'} · +${TINKER_XP} xp · <span style="white-space:nowrap">+${TINKER_LUMBER + bonusWood()} 🪵</span>${left > 0 ? ` (${left}s)` : ''}</button>`;
    h += `<h3>🏡 Cabin <small style="font-weight:700;opacity:.7">stage ${S.stage}/3 · ${esc(STAGE_NAMES[S.stage])}</small></h3>`;
    h += `<div class="cb-steps">${[1, 2, 3].map((n) => `<span class="${S.stage >= n ? 'done' : S.stage + 1 === n ? 'next' : ''}">${S.stage >= n ? '✅' : CABIN_STAGES[n].icon} ${esc(CABIN_STAGES[n].name)}</span>`).join('')}</div>`;
    if (S.stage < 3) { const n = S.stage + 1, st = CABIN_STAGES[n], c = checkStage(n);
      h += `<div class="row"><div class="ic">${st.icon}</div><div class="tx"><b>Stage ${n}: ${esc(st.name)}</b><small>${esc(st.desc)}</small><small>needs Construction Lv ${st.lvl} ${lv() < st.lvl ? '❌' : '✅'}</small><small>needs <span style="white-space:nowrap">${costTxt(st.lumber)}</span> building supplies ${S.lumber < cost(st.lumber) ? '❌' : '✅'} · +${st.xp} xp</small></div><button class="go" data-cb="stage" ${c.ok ? '' : 'disabled'}>build</button></div>`;
      if (!c.ok) h += `<div class="cb-note">${esc(c.why)}${S.lumber < st.lumber ? ' · tinker above to gather more 🪵' : ''}</div>`;
    } else h += `<div class="row done"><div class="ic">🏡</div><div class="tx"><b>cabin complete!</b><small>pitched roof, wooden door, glowing windows + welcome mat</small></div></div>`;
    h += moveInBadge();
    h += `<h3>🧩 Add-Ons <small style="font-weight:700;opacity:.7">${ADDON_IDS.filter((k) => S.addons[k]).length}/6 built</small></h3>`;
    if (S.stage < 3) h += `<div class="cb-note">finish the cabin to start adding on</div>`;
    for (const id of ADDON_IDS) { const a = CABIN_ADDONS[id], c = checkAddon(id), done = !!S.addons[id];
      h += `<div class="row ${done ? 'done' : c.ok ? '' : 'lock'}"><div class="ic">${a.icon}</div><div class="tx"><b>${esc(a.name)}</b><small>${esc(a.desc)}</small><small>${done ? (id === 'porch' && !(S.movedIn && S.stage >= 3) ? 'built ✅ · move in together to switch it on 💕' : '<b class="cb-active">✓ Active</b>') : `needs Lv ${a.lvl} ${lv() < a.lvl ? '❌' : '✅'} · <span style="white-space:nowrap">${costTxt(a.lumber)}</span> · +${a.xp} xp`}</small><span class="syn ${done ? 'on' : ''}">${esc(addonBonusText(id) || a.synergy)}</span></div>${done ? '' : `<button class="go" data-cb="addon" data-id="${id}" ${c.ok ? '' : 'disabled'}>build</button>`}</div>`;
    }
    P.body.innerHTML = h;
  }
  P.body.addEventListener('click', (e) => { const b = e.target.closest('[data-cb]'); if (!b || b.disabled) return; const a = b.dataset.cb;
    if (a === 'tinker') tinker(); else if (a === 'stage') buildStage(); else if (a === 'addon') buildAddon(b.dataset.id); });
  const open = () => { render(); P.open(); };
  const close = () => P.close();

  let btn = null;
  { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'buildBtn'; btn.type = 'button'; btn.title = 'construction: build the cabin + add-ons'; btn.textContent = '🔨 build';
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); btn.blur(); open(); }); (document.getElementById('skillDockPop') || tools).appendChild(btn); } }

  const ray = new THREE.Raycaster(), nd = new THREE.Vector2(); let down = null;
  const isShown = (o) => { let p = o; while (p) { if (!p.visible) return false; p = p.parent; } return true; };
  dom?.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  dom?.addEventListener('pointerup', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8 || isBusy() || P.isOpen) return; const r = dom.getBoundingClientRect();
    nd.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(nd, camera); if (ray.intersectObject(G, true).some((h) => isShown(h.object))) open(); });

  const walkBtn = document.createElement('button'); walkBtn.id = 'cabinWalkBtn'; walkBtn.type = 'button'; walkBtn.hidden = true; walkBtn.innerHTML = '🔨 build<small>cabin + add-ons</small>';
  { const s = document.createElement('style'); s.textContent = '#cabinWalkBtn{position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:20;border:3px solid #fff8ec;border-radius:22px;padding:10px 26px 9px;min-height:56px;background:linear-gradient(#d8954a,#a5642a);color:#fff;font:900 20px var(--font,system-ui),system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(40,20,5,.35)}#cabinWalkBtn small{display:block;margin-top:3px;font-size:12px;font-weight:700;opacity:.94}#cabinWalkBtn[hidden]{display:none!important}@media (max-width:640px){#cabinWalkBtn{bottom:calc(118px + env(safe-area-inset-bottom))}}body.mpanelOpen #cabinWalkBtn{display:none!important}'; document.head.appendChild(s); }
  (document.getElementById('app') || document.body).appendChild(walkBtn);
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(); });
  let walk = null;
  function syncWalkup() { const w = walk?.(); const p = w?.on ? w.pos : null; walkBtn.hidden = !(p && Math.hypot(p.x - CABIN.x, p.z - CABIN.z) < 6.5) || P.isOpen; }
  skills?.on?.('change', () => { if (P.isOpen) render(); });

  syncVisuals();
  const api = {
    get state() { return snapshot(); }, getState: snapshot, addLumber, save, buildStage, buildAddon, tinker, checkStage, checkAddon, open, close, update, refreshMoveIn,
    group: G, button: btn, panel: P, setWalk: (fn) => { walk = fn; },
    get stage() { return S.stage; }, get movedIn() { return S.movedIn; }, get lumber() { return S.lumber; }, lovedUp, crushStage,
    hasAddon: (id) => !!S.addons[id], addons: () => ({ ...S.addons }),
    on: (f) => { listeners.push(f); return () => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); }; },
    debug: { set(patch = {}) { if (patch.stage != null) S.stage = Math.max(0, Math.min(3, patch.stage | 0)); if (patch.lumber != null) S.lumber = Math.max(0, patch.lumber | 0); if (patch.addons) for (const k of ADDON_IDS) if (k in patch.addons) S.addons[k] = !!patch.addons[k]; if (patch.movedIn != null) S.movedIn = !!patch.movedIn; if (patch.resetTinker) S.lastTinker = 0; save(); shownKey = ''; syncVisuals(); refreshMoveIn(); if (P.isOpen) render(); return snapshot(); } },
  };
  refreshMoveIn();
  bindSynergyCabin(api);
  return api;
}

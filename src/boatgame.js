// 🚣 River run mini-game (cute + PG). Mochi takes the rowboat down the Bitterroot below the island: the current carries
// him downstream, you steer left/right around rocks and floating logs. A few bonks are fine; run out of hearts and the run ends.
// Sailing XP goes through the shared RuneScape-style skills system (skills.grant). Sailing perks (skills.js): steer / hull / calm.
// Nothing touches the inventory or the brain. The boat is the same rowboat as the one tied at Mochi's dock (features.crush.boat).
import * as THREE from 'three';
import { act } from './meta.js';
import { WATER_Y, riverX } from './layout.js';

/* ── course: downstream (north, -z) from just below the island, following the river's centreline ── */
export const COURSE = { Z0: -62, L: 120, W: 4.6 }; /* start z, length (m), lane half-width (m) */
export const TUNE = { cur: 3.3, curEnd: 3.9, steerV: 3.3, resp: 5.5, bumpV: 0.9, inv: 1.6, eddy: 0.55, hearts: 3 };
export const XP_BASE = 60; /* same as the 'paddle' activity in skills.js ACTIVITY_XP */
/* ── difficulty tiers: clear one (reach the 🏁) to unlock the next. Harder rivers = faster current, tighter gaps, more two-obstacle rows,
   logs that drift farther, whirlpools (they tug the boat sideways, no damage) and bigger XP. Hearts stay the same on every tier (3 + Sailing perks). ── */
export const TIERS = [
  { id: 'creek',    name: 'Gentle Creek',       icon: '🌿', L: 110, cur: 2.7, curEnd: 3.1, gap: 3.9, gap0: 4.2, rowS: 9.4, pair: 0.3,  log: 0.4,  drift: 0.6, eddy: 0.4,  whirl: 0, xp: 1.0, look: 'calm',  blurb: 'slow and friendly. a warm-up paddle.' },
  { id: 'riffles',  name: 'Bitterroot Riffles', icon: '🎣', L: 120, cur: 3.3, curEnd: 3.9, gap: 3.1, gap0: 3.6, rowS: 9.0, pair: 0.55, log: 0.45, drift: 1.0, eddy: 0.55, whirl: 0, xp: 1.4, look: 'river', blurb: 'the classic run. quicker water, more rocks.' },
  { id: 'white',    name: 'Whitewater',         icon: '🌊', L: 130, cur: 4.0, curEnd: 4.6, gap: 2.9, gap0: 3.3, rowS: 8.2, pair: 0.68, log: 0.45, drift: 1.4, eddy: 0.7,  whirl: 2, xp: 2.0, look: 'white', blurb: 'foamy, fast, and a couple of whirlpools.' },
  { id: 'canyon',   name: 'Canyon Rapids',      icon: '🏞️', L: 140, cur: 4.6, curEnd: 5.3, gap: 2.75, gap0: 3.1, rowS: 7.6, pair: 0.78, log: 0.4,  drift: 1.7, eddy: 0.85, whirl: 4, xp: 2.7, look: 'canyon', blurb: 'rock walls, tight lines, big boulders.' },
  { id: 'runoff',   name: 'Spring Runoff',      icon: '🌧️', L: 150, cur: 5.1, curEnd: 6.0, gap: 2.65, gap0: 3.0, rowS: 7.2, pair: 0.85, log: 0.6,  drift: 2.2, eddy: 1.0,  whirl: 5, xp: 3.5, look: 'runoff', blurb: 'snowmelt flood: muddy, wild, logs everywhere.' },
];
export const tierOf = (k) => TIERS.find((t) => t.id === k) || TIERS[+k - 1] || null;
const TKEY = 'mochi.boatrun.tiers';
export function loadTiers(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  let j = null; try { j = JSON.parse(storage?.getItem(TKEY) || 'null'); } catch { /* fresh */ }
  const out = { unlocked: Math.max(1, Math.min(TIERS.length, (j?.unlocked | 0) || 1)), cleared: { ...(j?.cleared || {}) }, best: { ...(j?.best || {}) }, last: j?.last && tierOf(j.last) ? j.last : null };
  /* old players: anyone who already finished the original river run (it is the Riffles tier now) keeps it unlocked */
  if (out.unlocked < 2) { try { if ((+storage?.getItem('mochi.boatrun.best') || 0) >= 200) out.unlocked = 2; } catch { /* ignore */ } }
  return out;
}
export function saveTiers(T, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) { try { storage?.setItem(TKEY, JSON.stringify(T)); } catch { /* private mode */ } }
const riverXd = (z) => 30 / 240 * Math.cos(z / 240) + 12 / 83 * Math.cos(z / 83);

/* pure helpers (also used by the test harness) */
export function xpForRun({ frac = 0, dodges = 0, finished = false, bumps = 0, mult = 1 } = {}) { /* 60 x a run factor: ~1.3x for a clean finish, 0.35x floor, 3x cap; x the tier's multiplier */
  const f = Math.min(3, Math.max(0.35, 0.3 + 0.5 * frac + 0.03 * dodges + (finished ? 0.35 : 0) + (finished && !bumps ? 0.25 : 0)));
  return Math.max(1, Math.round(XP_BASE * f * mult));
}
export function scoreOf({ dist = 0, dodges = 0, shaves = 0, finished = false, bumps = 0 } = {}) {
  return Math.floor(dist) * 2 + dodges * 20 + shaves * 15 + (finished ? 200 : 0) + (finished && !bumps ? 150 : 0);
}
/* obstacle layout: rows every ~7-9 m, each row always leaves a wide gap (>= 3 m) for the boat */
export function makeCourse(seed = Math.random() * 1e9, tier = TIERS[1]) {
  let a = seed >>> 0 || 1; const R = () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  const { W } = COURSE; const L = tier.L; const obs = []; let s = 14, row = 0, lastGap = 0;
  while (s < L - 8) {
    const gapW = row < 3 ? tier.gap0 : tier.gap; let g = -W + gapW / 2 + 0.3 + R() * (2 * W - gapW - 0.6); if (Math.abs(g - lastGap) > 3.6) g = lastGap + Math.sign(g - lastGap) * 3.6; /* never ask for a huge swerve */
    lastGap = g; const lo = g - gapW / 2, hi = g + gapW / 2;
    const sides = []; if (lo > -W + 0.6) sides.push(-1); if (hi < W - 0.6) sides.push(1);
    const n = row < 2 ? 1 : Math.min(sides.length, R() < tier.pair ? 2 : 1);
    for (let k = 0; k < n; k++) {
      const side = sides.length === 2 ? (n === 2 ? sides[k] : sides[Math.floor(R() * 2)]) : sides[0]; if (side == null) continue;
      const room = side < 0 ? lo - (-W - 0.4) : (W + 0.4) - hi; /* space between the gap and the lane edge on that side */
      const ds = (R() - 0.5) * 1.6;
      if (R() < tier.log && room > 2.0) { /* floating log, mostly across the current, sticking in from the bank side */
        const len = Math.min(room + 0.2, 2.2 + R() * 1.1); const edge = side < 0 ? lo : hi; const lat = edge + side * (len / 2 + 0.15);
        obs.push({ kind: 'log', s: s + ds, lat, len, ang: (R() - 0.5) * 0.7 * Math.min(1.6, tier.drift), drift: 0.12 + R() * 0.2, amp: 0.3 * tier.drift * (side < 0 ? 1 : 1), ph: R() * 6.28 });
      } else { /* a rock (sometimes two small ones) */
        const r = (0.55 + R() * 0.35) * (tier.look === 'canyon' ? 1.12 : 1); const edge = side < 0 ? lo : hi; const lat = edge + side * (r + 0.1 + R() * Math.max(0, room - 2 * r - 0.3));
        obs.push({ kind: 'rock', s: s + ds, lat, r });
        if (room > 2.6 && R() < 0.35) { const r2 = 0.4 + R() * 0.2; obs.push({ kind: 'rock', s: s + ds + 1.2 + R(), lat: lat + side * (r + r2 + 0.2), r: r2 }); }
      }
    }
    row++; s += Math.max(tier.rowS - 2.4, tier.rowS - row * 0.18) + R() * 1.5;
  }
  /* whirlpools: in the open water between rows (never on top of a rock), they tug the boat toward their middle */
  for (let i = 0; i < (tier.whirl || 0); i++) { const ws = 24 + (i + 0.5) * (L - 36) / tier.whirl + (R() - 0.5) * 6; let lat = (R() - 0.5) * 2 * (W - 1.2);
    for (let k = 0; k < 8 && obs.some((o) => Math.abs(o.s - ws) < 2.4 && Math.abs((o.kind === 'rock' ? o.lat : o.lat) - lat) < 2.2); k++) lat = (R() - 0.5) * 2 * (W - 1.2);
    obs.push({ kind: 'whirl', s: ws, lat, r: 1.5 + R() * 0.5, pull: 1.2 + tier.drift * 0.5, ph: R() * 6.28 }); }
  return obs;
}
/* distance from point (ps, pl) to a log segment (course coords) */
export function segDist(ps, pl, o) { const hs = Math.sin(o.ang) * o.len / 2, hl = Math.cos(o.ang) * o.len / 2; const ax = o.s - hs, ay = o.lat - hl, bx = o.s + hs, by = o.lat + hl;
  const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((ps - ax) * dx + (pl - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(ps - (ax + dx * t), pl - (ay + dy * t)); }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick1 = (a) => a[Math.floor(Math.random() * a.length)];
function softTex(inner, outer) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function whirlTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64);
  const g = x.createRadialGradient(0, 0, 4, 0, 0, 62); g.addColorStop(0, 'rgba(20,50,70,0.55)'); g.addColorStop(0.6, 'rgba(60,110,140,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 62, 0, 7); x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineCap = 'round'; for (let arm = 0; arm < 4; arm++) { x.lineWidth = 4; x.beginPath(); for (let i = 0; i <= 40; i++) { const u = i / 40; const r = 6 + u * 54; const a = arm * Math.PI / 2 + u * 4.2; const px = Math.cos(a) * r, py = Math.sin(a) * r; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.globalAlpha = 0.8; x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function bannerTex(text, bg) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#fff' : '#1d2a3a'; x.fillRect(i * 32, j * 16, 32, 16); x.fillRect(i * 32, 96 + j * 16, 32, 16); }
  x.fillStyle = '#fff'; x.font = '900 58px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 66); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createBoatGame({ scene, camera, controls, dom, mochi, life, features, music, walk = null, skills = null, say: _say = () => {}, onEnter = () => {}, onExit = () => {}, coarse = false }) {
  const C = () => features?.crush || null;
  const say = () => {}; /* speech bubbles are hidden during the run (they'd cover the HUD); the callouts do the talking */
  const sfx = (k) => { try { music?.sfx?.(k); } catch { /* audio is optional */ } };
  const perk = (k) => skills?.perk?.(k) || 0;
  const mods = () => ({ steer: 1 + Math.min(0.5, perk('steer')), hull: Math.min(3, Math.floor(perk('hull'))), calm: Math.min(0.6, perk('calm')) });
  const G = { on: false, phase: 'off', t: 0, rt: 0, s: 0, lat: 0, v: 0, latV: 0, steer: 0, bumps: 0, maxB: TUNE.hearts, inv: 0, wob: 0, dodges: 0, shaves: 0, obs: [], finished: false, endT: -1, result: null, call: null, frozen: false, face: null, keys: { l: false, r: false }, btn: { l: false, r: false }, drag: null, eddyPh: [0, 0], edgeT: 0 };
  const { W, Z0 } = COURSE; const TP = loadTiers(); let TIER = tierOf(TP.last) && TIERS.indexOf(tierOf(TP.last)) < TP.unlocked ? tierOf(TP.last) : TIERS[TP.unlocked - 1]; let L = TIER.L; let builtFor = null;
  const tierIdx = () => TIERS.indexOf(TIER);
  function setTier(t) { const T = typeof t === 'object' ? t : tierOf(t); if (!T || TIERS.indexOf(T) >= TP.unlocked) return false; TIER = T; L = T.L; TP.last = T.id; saveTiers(TP); return true; }

  /* ── course <-> world ── */
  const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3();
  function frameAt(s) { const z = Z0 - s; const d = -riverXd(z); const n = Math.hypot(d, 1); _f.set(d / n, 0, -1 / n); _r.set(-_f.z, 0, _f.x); return { cx: riverX(z), z, yaw: Math.atan2(_f.x, _f.z) }; }
  function at(s, lat, out = _w) { const F = frameAt(s); return out.set(F.cx + _r.x * lat, WATER_Y, F.z + _r.z * lat); }

  /* ── 3D: course group (built on first start) ── */
  const course = new THREE.Group(); course.name = 'boatrun'; course.visible = false; scene.add(course);
  const MAT = {
    rock: new THREE.MeshStandardMaterial({ color: 0x7f8a94, roughness: 0.92, flatShading: true }), rock2: new THREE.MeshStandardMaterial({ color: 0x68737e, roughness: 0.95, flatShading: true }),
    moss: new THREE.MeshStandardMaterial({ color: 0x6f9a4a, roughness: 1, flatShading: true }),
    bark: new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.95 }), wood: new THREE.MeshStandardMaterial({ color: 0xd9b27a, roughness: 0.9 }),
    foam: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    buoyA: new THREE.MeshStandardMaterial({ color: 0xff7a3a, roughness: 0.5 }), buoyB: new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.5 }),
    pole: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.6 }),
  };
  const GEO = { rock: new THREE.DodecahedronGeometry(1, 0), ring: new THREE.RingGeometry(1.0, 1.45, 28).rotateX(-Math.PI / 2), log: new THREE.CylinderGeometry(0.2, 0.23, 1, 10, 1).rotateZ(Math.PI / 2), cap: new THREE.CircleGeometry(0.19, 12), buoy: new THREE.SphereGeometry(0.2, 12, 8), knot: new THREE.CylinderGeometry(0.05, 0.07, 0.22, 6) };
  const obsGroup = new THREE.Group(); course.add(obsGroup); const fixed = new THREE.Group(); course.add(fixed);
  let finBan = null; /* the FINISH banner on the arch: hidden once the boat is through so the level-up toast never sits on top of it */
  function buildFixed() {
    while (fixed.children.length) fixed.remove(fixed.children[0]); builtFor = TIER.id;
    /* lane buoys every 8 m on both sides (orange/white), the start line and the finish arch */
    for (let s = 0; s <= L; s += 8) for (const side of [-1, 1]) { const b = new THREE.Mesh(GEO.buoy, (s / 8) % 2 ? MAT.buoyB : MAT.buoyA); at(s, side * (W + 0.7), b.position); b.position.y = WATER_Y + 0.06; b.userData.bob = s * 0.37 + side; fixed.add(b); }
    tierDecor();
    const gate = (s, text, bg) => { const g = new THREE.Group(); const F = frameAt(s); at(s, 0, g.position); g.rotation.y = F.yaw + Math.PI; fixed.add(g);
      for (const side of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8), MAT.pole); p.position.set(side * (W + 0.9), 1.5, 0); g.add(p);
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), MAT.buoyA); fl.position.set(side * (W + 0.9), 0.05, 0); fl.scale.y = 0.6; g.add(fl); }
      if (text) { const ban = new THREE.Mesh(new THREE.PlaneGeometry(2 * W + 1.8, 0.9), new THREE.MeshBasicMaterial({ map: bannerTex(text, bg), side: THREE.DoubleSide, toneMapped: false })); ban.position.set(0, 2.7, 0); g.add(ban); finBan = ban; }
      else for (const side of [-1, 1]) { const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.42), new THREE.MeshStandardMaterial({ color: bg, side: THREE.DoubleSide })); fl.position.set(side * (W + 0.9) - side * 0.36, 2.75, 0); g.add(fl); } /* start: two little pennants, no banner over the boat */
      return g; };
    gate(0, '', 0x2a78c8); gate(L, 'FINISH', '#3fbf62');
  }
  /* per-tier scenery: foam streaks on whitewater, rock walls in the canyon, muddy foam + drifting twigs on the spring runoff, reeds on the creek */
  function tierDecor() {
    const look = TIER.look; let a = 1234567 + TIERS.indexOf(TIER) * 977; const R = () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
    if (look === 'white' || look === 'canyon' || look === 'runoff') {
      const fm = new THREE.MeshBasicMaterial({ map: TEX.splash, color: look === 'runoff' ? 0xd8c8a8 : 0xffffff, transparent: true, opacity: look === 'white' ? 0.5 : 0.38, depthWrite: false });
      const n = look === 'white' ? 70 : 45; for (let i = 0; i < n; i++) { const s = 6 + R() * (L - 6), lat = (R() - 0.5) * 2 * (W + 0.4); const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fm); m.rotation.x = -Math.PI / 2; m.rotation.z = R() * 6; at(s, lat, m.position); m.position.y = WATER_Y + 0.015; m.scale.set(0.6 + R() * 1.4, 1.6 + R() * 2.8, 1); m.renderOrder = 1; m.userData.foam = R() * 6; fixed.add(m); }
    }
    if (look === 'canyon') { /* stacked boulder walls just outside the buoys on both banks */
      const mats = [new THREE.MeshStandardMaterial({ color: 0x9a8a78, roughness: 0.95, flatShading: true }), new THREE.MeshStandardMaterial({ color: 0x7d7064, roughness: 0.95, flatShading: true })]; for (let s = -6; s <= L + 10; s += 2.6) for (const side of [-1, 1]) { const h = 2.2 + R() * 3.4; const m = new THREE.Mesh(GEO.rock, mats[(R() * 2) | 0]); at(s, side * (W + 2.2 + R() * 0.8), m.position); m.position.y = WATER_Y + h * 0.35; m.scale.set(1.3 + R() * 0.7, h, 1.5 + R() * 0.8); m.rotation.set(R() * 0.4, R() * 6, R() * 0.4); m.castShadow = true; fixed.add(m); if (R() < 0.3) { const ms = new THREE.Mesh(GEO.rock, MAT.moss); ms.position.copy(m.position); ms.position.y += h * 0.62; ms.scale.set(0.9, 0.25, 0.9); fixed.add(ms); } }
    }
    if (look === 'runoff') { /* little twigs bobbing everywhere (scenery only, no damage) */
      for (let i = 0; i < 40; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.5 + R() * 0.5, 5), MAT.bark); t.rotation.set(Math.PI / 2, 0, R() * 6); at(6 + R() * (L - 6), (R() - 0.5) * 2 * (W + 0.3), t.position); t.position.y = WATER_Y + 0.03; t.userData.bob = R() * 6; t.userData.twig = 1; fixed.add(t); }
    }
    if (look === 'calm') { /* cattail reeds along the banks */
      const st = new THREE.MeshStandardMaterial({ color: 0x6f8f3e, roughness: 1 }), hd = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 1 });
      for (let s = 2; s <= L; s += 3.4) for (const side of [-1, 1]) { if (R() < 0.35) continue; const g = new THREE.Group(); at(s + R() * 2, side * (W + 1.4 + R() * 0.8), g.position); g.position.y = WATER_Y; for (let k = 0; k < 4; k++) { const h = 0.9 + R() * 0.6; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, h, 4), st); c.position.set((R() - 0.5) * 0.4, h / 2, (R() - 0.5) * 0.4); c.rotation.z = (R() - 0.5) * 0.2; g.add(c); if (R() < 0.6) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 6), hd); q.position.set(c.position.x, h - 0.08, c.position.z); g.add(q); } } fixed.add(g); }
    }
  }
  function buildObstacles() {
    while (obsGroup.children.length) obsGroup.remove(obsGroup.children[0]);
    for (const o of G.obs) {
      const g = new THREE.Group(); o.g = g; obsGroup.add(g);
      if (o.kind === 'whirl') {
        const m = new THREE.Mesh(new THREE.CircleGeometry(o.r, 40), new THREE.MeshBasicMaterial({ map: TEX.whirl, transparent: true, opacity: 0.75, depthWrite: false, color: TIER.look === 'runoff' ? 0xe8dcc0 : 0xffffff })); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.renderOrder = 2; g.add(m); o.disc = m;
      } else if (o.kind === 'rock') {
        const m = new THREE.Mesh(GEO.rock, Math.random() < 0.5 ? MAT.rock : MAT.rock2); m.scale.set(o.r, o.r * 0.75, o.r * 0.95); m.rotation.set(Math.random(), Math.random() * 6, Math.random()); m.position.y = 0.05; m.castShadow = true; g.add(m);
        const k = new THREE.Mesh(GEO.rock, MAT.rock2); k.scale.setScalar(o.r * 0.45); k.position.set(o.r * 0.7, -0.05, o.r * 0.3); k.rotation.set(1, 2, 3); g.add(k);
        const moss = new THREE.Mesh(GEO.rock, MAT.moss); moss.scale.set(o.r * 0.55, o.r * 0.18, o.r * 0.5); moss.position.y = o.r * 0.62; g.add(moss);
        const ring = new THREE.Mesh(GEO.ring, MAT.foam.clone()); ring.scale.setScalar(o.r); ring.position.y = 0.02; ring.renderOrder = 2; g.add(ring); o.ring = ring;
      } else {
        const lg = new THREE.Group(); g.add(lg); o.lg = lg;
        const m = new THREE.Mesh(GEO.log, MAT.bark); m.scale.set(o.len, 1, 1); m.castShadow = true; lg.add(m);
        for (const e of [-1, 1]) { const c = new THREE.Mesh(GEO.cap, MAT.wood); c.position.x = e * o.len / 2 + e * 0.002; c.rotation.y = e * Math.PI / 2; lg.add(c); }
        const kn = new THREE.Mesh(GEO.knot, MAT.bark); kn.position.set(o.len * 0.18, 0.2, 0); lg.add(kn);
        if (o.len > 2.6) { const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.7, 5), MAT.bark); tw.position.set(-o.len * 0.25, 0.35, 0.08); tw.rotation.z = 0.7; lg.add(tw); const lf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4), MAT.moss); lf.position.set(-o.len * 0.25 - 0.22, 0.6, 0.08); lg.add(lf); }
        const fm = MAT.foam.clone(); fm.map = TEX.splash; const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fm); ring.rotation.x = -Math.PI / 2; ring.scale.set(o.len + 0.9, 1.1, 1); ring.position.y = 0.0; ring.renderOrder = 2; lg.add(ring); o.ring = ring; /* soft foam patch around the log */
      }
      placeObs(o, 0);
    }
  }
  const obsLat = (o) => o.kind === 'log' ? o.lat + Math.sin(G.t * o.drift * 2 + o.ph) * (o.amp ?? 0.3) : o.lat;
  function placeObs(o, t) {
    const F = frameAt(o.s); at(o.s, obsLat(o), o.g.position); o.g.rotation.y = F.yaw;
    if (o.kind === 'log') { o.g.position.y = WATER_Y + 0.05 + Math.sin(t * 1.7 + o.ph) * 0.03; o.lg.rotation.set(Math.sin(t * 1.3 + o.ph) * 0.05, o.ang, 0); /* log axis lies along course 'lat' (local -x), tipped by ang */ }
    else if (o.kind === 'whirl') { o.g.position.y = WATER_Y; if (o.disc) o.disc.rotation.z = -t * 2.4 + o.ph; }
    else o.g.position.y = WATER_Y;
  }
  /* splash + sparkle sprites */
  const TEX = { splash: softTex('rgba(255,255,255,0.95)', 'rgba(220,240,255,0)'), star: softTex('rgba(255,235,150,1)', 'rgba(255,200,60,0)'), whirl: whirlTex() };
  const puffs = []; for (let i = 0; i < 36; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.splash, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; sp.renderOrder = 6; course.add(sp); puffs.push({ sp, life: 0, max: 1, v: new THREE.Vector3() }); }
  function puff(kind, p) { const q = puffs.find((x) => x.life <= 0); if (!q) return; q.sp.material.map = TEX[kind]; q.sp.material.needsUpdate = true; q.kind = kind; q.life = q.max = kind === 'star' ? 0.9 : 0.8; q.v.set((Math.random() - 0.5) * 1.6, kind === 'star' ? 0.9 + Math.random() * 0.6 : 1.4 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6); q.sp.position.copy(p); q.sp.visible = true; }
  function stepPuffs(dt) { for (const q of puffs) { if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) { q.sp.visible = false; continue; } const k = 1 - q.life / q.max; q.v.y -= (q.kind === 'star' ? 1.2 : 4.5) * dt; q.sp.position.addScaledVector(q.v, dt); q.sp.scale.setScalar((q.kind === 'star' ? 0.22 : 0.3) + k * 0.4); q.sp.material.opacity = Math.sin(Math.min(1, k * 1.3) * Math.PI) * (q.kind === 'star' ? 0.95 : 0.8); } }
  let built = false;

  /* ── DOM ── */
  const css = document.createElement('style'); css.textContent = `
  body.boating #ui > :not(#boatHud):not(#bubble) { display: none !important; }
  body.boating .tools, body.boating #fishWalkup, body.boating #cookWalkup, body.boating #skateWalkup, body.boating #boatWalkup, body.boating #eprompt, body.boating #bubbles { display: none !important; }
  body.cooking #boatWalkup, body.fishing #boatWalkup, body.skating #boatWalkup { display: none !important; }
  #boatBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  @media (max-width: 640px) { #boatBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 196px); padding: 10px 14px; font-size: 15px; } }
  #boatWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; pointer-events: auto; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#4a8ad8, #2c5fb0); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(20,40,80,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; animation: brWalkPulse 1.6s ease-in-out infinite; }
  #boatWalkup .wt, #boatWalkup small { white-space: nowrap; } #boatWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; }
  #boatWalkup:active { transform: translateX(-50%) scale(.97); } #boatWalkup[hidden] { display: none !important; }
  #boatWalkup.stack { bottom: calc(166px + env(safe-area-inset-bottom)); } /* the fishing prompt is up too (Mochi's dock): sit above it */
  @keyframes brWalkPulse { 50% { box-shadow: 0 8px 22px rgba(20,40,80,.4), 0 0 0 6px #ffffff55; } }
  @media (max-width: 640px) { #boatWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; } #boatWalkup small { font-size: 13px; } #boatWalkup.stack { bottom: calc(196px + env(safe-area-inset-bottom)); } }
  body.touchwalk #boatWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; } body.touchwalk #boatWalkup.stack { bottom: calc(304px + env(safe-area-inset-bottom)); }
  #boatHud { position: fixed; inset: 0; pointer-events: none; z-index: 30; font: 700 13px var(--font, system-ui), system-ui, sans-serif; color: #1d2a3a; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  #boatHud[hidden], #boatHud [hidden] { display: none !important; }
  #boatHud button { font: inherit; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; touch-action: none; }
  #brTop { position: absolute; left: 10px; right: 10px; top: calc(10px + env(safe-area-inset-top)); display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .brPill { background: #f4fbff; border: 2px solid #fff; border-radius: 16px; padding: 6px 12px; box-shadow: 0 4px 14px rgba(20,40,80,.25); display: flex; gap: 8px; align-items: center; }
  .brPill b { font-size: 14px; } @media (max-width: 640px) { .brT { display: none; } } .brXp { width: 64px; height: 7px; border-radius: 5px; background: #d5e3ee; overflow: hidden; } .brXp i { display: block; height: 100%; background: #4a8ad8; }
  .brStat { font-variant-numeric: tabular-nums; } #brHearts { letter-spacing: 1px; font-size: 15px; }
  #brExit { width: 40px; height: 40px; border-radius: 50%; border: 2px solid #fff; background: #f4fbff; font-size: 18px; box-shadow: 0 4px 14px rgba(20,40,80,.25); flex: none; }
  #brProg { position: absolute; left: 50%; transform: translateX(-50%); top: calc(62px + env(safe-area-inset-top)); width: min(70vw, 360px); height: 12px; border-radius: 8px; background: #f4fbffcc; border: 2px solid #fff; box-shadow: 0 3px 10px rgba(20,40,80,.25); }
  #brProg i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 6px; background: linear-gradient(90deg, #8fd0ff, #4a8ad8); }
  #brProg b { position: absolute; top: 50%; transform: translate(-50%, -55%); font-size: 18px; line-height: 1; } #brProg .fin { position: absolute; right: -6px; top: 50%; transform: translateY(-55%); font-size: 16px; }
  #brCall { position: absolute; left: 50%; top: calc(88px + env(safe-area-inset-top)); transform: translateX(-50%); text-align: center; white-space: nowrap; }
  #brCall .big { display: inline-block; padding: 6px 18px; border-radius: 18px; border: 3px solid #fff; color: #fff; font-size: 26px; font-weight: 900; letter-spacing: .5px; box-shadow: 0 8px 20px rgba(20,40,80,.35); }
  #brCall .sub { display: block; margin-top: 4px; font-size: 14px; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
  #brHint { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(104px + env(safe-area-inset-bottom)); background: #1d2a3acc; color: #f4fbff; border-radius: 14px; padding: 6px 14px; font-size: 13px; text-align: center; max-width: 92vw; }
  #brBtns { position: absolute; left: 10px; right: 10px; bottom: calc(12px + env(safe-area-inset-bottom)); display: flex; justify-content: space-between; pointer-events: none; }
  .brB { width: min(36vw, 150px); min-height: 78px; border: 3px solid #f4fbff; border-radius: 22px; font-size: 30px; font-weight: 900; color: #fff; background: linear-gradient(#4a8ad8, #2c5fb0); box-shadow: 0 8px 20px rgba(20,40,80,.35); line-height: 1; }
  .brB small { display: block; font-size: 11px; font-weight: 700; opacity: .9; margin-top: 3px; } .brB.dn { transform: scale(.95); filter: brightness(1.18); }
  #brReady, #brRes { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(14px + env(safe-area-inset-bottom)); width: min(94vw, 500px); background: #f4fbfff5; border: 3px solid #fff; border-radius: 22px; padding: 12px 14px 14px; box-shadow: 0 10px 30px rgba(20,40,80,.4); pointer-events: auto; }
  #brReady h3, #brRes h3 { margin: 0 0 4px; font-size: 19px; } .brSub { font-size: 12.5px; opacity: .75; margin-bottom: 8px; line-height: 1.35; }
  .brHow { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; font-size: 13px; margin: 6px 0 10px; align-items: center; } .brHow b { font-size: 18px; text-align: center; }
  .brPerks { font-size: 12px; color: #2c7a3f; font-weight: 800; margin: -4px 0 8px; }
  .brGo { width: 100%; min-height: 56px; border: 3px solid #f4fbff; border-radius: 20px; background: linear-gradient(#4a8ad8, #2c5fb0); color: #fff; font-size: 20px; font-weight: 800; box-shadow: 0 6px 16px rgba(20,40,80,.35); }
  .brRow { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid #d5e3ee; font-size: 14px; } .brRow .v { margin-left: auto; font-weight: 900; font-size: 15px; }
  .brXpLine { font-size: 17px; margin: 8px 0 2px; } .brXpLine b { color: #2c5fb0; }
  .brRes2 { display: flex; gap: 8px; margin-top: 10px; } .brRes2 .brGo { min-height: 52px; font-size: 17px; } .brRes2 .brGo.alt { background: linear-gradient(#7d8a99, #556271); }
  .brTiers { display: flex; gap: 6px; overflow-x: auto; margin: 4px 0 8px; padding: 2px 1px 4px; scrollbar-width: none; } .brTiers::-webkit-scrollbar { display: none; }
  .brTier { flex: none; min-width: 84px; border: 2px solid #c9dbea; border-radius: 14px; background: #fff; padding: 5px 8px 4px; font-size: 12px; font-weight: 800; color: #1d2a3a; text-align: center; line-height: 1.15; pointer-events: auto; }
  .brTier i { display: block; font-style: normal; font-size: 18px; } .brTier small { display: block; font-size: 10.5px; font-weight: 700; opacity: .75; margin-top: 1px; }
  .brTier.on { border-color: #2c5fb0; background: linear-gradient(#e6f1ff, #cfe3ff); box-shadow: 0 0 0 2px #4a8ad855; } .brTier.lock { opacity: .55; filter: grayscale(.6); } .brTier.done i::after { content: ' ✓'; font-size: 12px; color: #2c7a3f; }
  .brTierInfo { font-size: 12.5px; margin: -2px 0 8px; } .brTierInfo b { color: #2c5fb0; } .brUnlock { margin: 8px 0 0; padding: 7px 10px; border-radius: 14px; background: linear-gradient(#fff3c4, #ffe38a); font-weight: 800; font-size: 14px; text-align: center; }
  #brTierTag { font-size: 12px; font-weight: 800; color: #2c5fb0; }
  @media (max-height: 520px) and (orientation: landscape) { /* phone sideways: the cards dock on the right so the boat stays in view on the left */
    #brReady, #brRes { left: auto; right: 10px; transform: none; top: auto; bottom: calc(8px + env(safe-area-inset-bottom)); max-height: calc(100vh - 66px - env(safe-area-inset-top)); width: min(50vw, 440px); overflow-y: auto; padding: 8px 12px 10px; }
    #brReady .brSub, .brHow { display: none; } #brReady h3, #brRes h3 { font-size: 16px; } .brGo { min-height: 46px; font-size: 17px; } .brRes2 .brGo { min-height: 44px; } #brRes .brRow { padding: 3px 0; font-size: 12.5px; }
    #brProg { top: calc(52px + env(safe-area-inset-top)); width: 46vw; } #brCall { top: calc(70px + env(safe-area-inset-top)); } .brB { min-height: 64px; } #brHint { bottom: calc(86px + env(safe-area-inset-bottom)); } }
  @media (max-width: 640px) { .brHow { grid-template-columns: auto 1fr auto 1fr; font-size: 12px; gap: 3px 6px; margin: 4px 0 8px; } .brHow b { font-size: 15px; } .brHow .hide-sm { display: none; } }
  @media (max-width: 640px) { .brPill { gap: 6px; padding: 6px 10px; white-space: nowrap; } .brXp { width: 34px; } #brHearts { font-size: 13px; letter-spacing: 0; } #brProg { top: calc(64px + env(safe-area-inset-top)); width: 78vw; } #brCall { top: calc(94px + env(safe-area-inset-top)); } .brB { font-size: 36px; } #brCall .big { font-size: 22px; } #brHint { font-size: 12px; bottom: calc(102px + env(safe-area-inset-bottom)); } #brRes .brRow { padding: 4px 0; font-size: 13px; } }
  `; document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'boatHud'; hud.hidden = true; (document.getElementById('ui') || document.body).appendChild(hud);
  hud.innerHTML = `<div id="brTop"><div class="brPill">🚣 <b class="brT">river run</b> <span id="brTierTag"></span> <span id="brLv"></span><span class="brXp"><i id="brXpBar" style="width:0"></i></span></div>
    <div class="brPill"><span class="brStat" id="brHearts"></span><span class="brStat" id="brScore">⭐ 0</span></div><button id="brExit" aria-label="leave the river run" title="leave (Esc)">✕</button></div>
  <div id="brProg" hidden><i id="brProgBar" style="width:0"></i><b id="brProgBoat" style="left:0">🚣</b><span class="fin">🏁</span></div>
  <div id="brCall" hidden></div><div id="brHint" hidden></div>
  <div id="brBtns" hidden><button class="brB" id="brL" aria-label="steer left">◀<small>${coarse ? 'hold' : 'A / ←'}</small></button><button class="brB" id="brR" aria-label="steer right">▶<small>${coarse ? 'hold' : 'D / →'}</small></button></div>
  <div id="brReady" hidden></div><div id="brRes" hidden></div>`;
  const $ = (id) => hud.querySelector('#' + id);
  const el = { tierTag: $('brTierTag'), lv: $('brLv'), xp: $('brXpBar'), hearts: $('brHearts'), score: $('brScore'), prog: $('brProg'), progBar: $('brProgBar'), progBoat: $('brProgBoat'), call: $('brCall'), hint: $('brHint'), btns: $('brBtns'), bl: $('brL'), br: $('brR'), ready: $('brReady'), res: $('brRes') };
  const hint = (t) => { el.hint.hidden = !t; if (t && el.hint.textContent !== t) el.hint.textContent = t; };
  function xpBar() { if (!skills) return; const p = skills.progress('sailing'); el.lv.textContent = `Sailing Lv ${p.L}`; el.xp.style.width = Math.round(p.frac * 100) + '%'; }
  const CALLC = { good: '#3fbf62', great: '#f0a030', bad: '#d4483c', info: '#2c5fb0' };
  function call(text, kind = 'info', sub = '', dur = 1.3) { G.call = { until: G.t + dur }; el.call.innerHTML = `<span class="big" style="background:${CALLC[kind] || CALLC.info}">${esc(text)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}`; el.call.hidden = false; }
  const best = () => +TP.best[TIER.id] || 0; /* best score per tier */
  const setBest = (v) => { TP.best[TIER.id] = v; saveTiers(TP); try { localStorage.setItem('mochi.boatrun.best', String(Math.max(v, +localStorage.getItem('mochi.boatrun.best') || 0))); } catch { /* private mode */ } };
  function perkLine() { const m = mods(); const out = []; if (m.steer > 1) out.push(`🚣 steering +${Math.round((m.steer - 1) * 100)}%`); if (m.hull) out.push(`🛟 +${m.hull} heart${m.hull > 1 ? 's' : ''}`); if (m.calm) out.push(`🌊 currents ${Math.round(m.calm * 100)}% calmer`); return out.join(' · '); }
  function tierChips() { return TIERS.map((t, i) => { const lock = i >= TP.unlocked; return `<button class="brTier${t === TIER ? ' on' : ''}${lock ? ' lock' : ''}${TP.cleared[t.id] ? ' done' : ''}" data-tier="${t.id}" ${lock ? 'aria-disabled="true"' : ''} title="${esc(t.name)}"><i>${lock ? '🔒' : t.icon}</i>${esc(t.name)}<small>${lock ? `clear ${esc(TIERS[i - 1].name)}` : `×${t.xp} xp`}</small></button>`; }).join(''); }
  function renderReady() {
    const pl = perkLine(); const b = best(); const sm = innerWidth <= 640;
    el.ready.innerHTML = `<h3>${TIER.icon} ${esc(TIER.name)} · ${L} m</h3><div class="brTiers">${tierChips()}</div>
      <div class="brTierInfo">${esc(TIER.blurb)} <b>×${TIER.xp} Sailing XP</b>${TIER.whirl ? ' · 🌀 whirlpools tug you sideways' : ''}${tierIdx() + 1 < TIERS.length ? (tierIdx() + 1 < TP.unlocked ? '' : ` · reach the 🏁 to unlock ${esc(TIERS[tierIdx() + 1].name)}`) : ' · the wildest water on the Bitterroot'}</div>
      <div class="brSub">The current does the rowing: steer around rocks and floating logs and reach the 🏁 finish. ${G.maxB} bonks and the boat needs a rest.</div>
      <div class="brHow"><b>${coarse ? '👆' : '⌨️'}</b><span>${coarse ? (sm ? '◀ ▶ or drag to steer' : 'steer with the ◀ ▶ buttons, or drag left/right on the river') : 'steer with A / D or ← →'}</span>
      <b>🪨</b><span>${sm ? 'dodge rocks + logs' : 'rocks and 🪵 logs: each clean dodge scores. Squeak past close for a bonus.'}</span>
      <b class="${sm ? 'hide-sm' : ''}">❤️</b><span class="${sm ? 'hide-sm' : ''}">A bonk costs a heart and slows you down. It doesn't end the run.</span></div>`
      + `
      ${pl ? `<div class="brPerks">Sailing perks: ${esc(pl)}</div>` : `<div class="brSub" style="margin-top:-4px">Sailing levels unlock easier steering, extra hearts and calmer currents.</div>`}${b ? `<div class="brSub" style="margin-top:-4px">🏆 best ${b}</div>` : ''}
      <button class="brGo" id="brGo">🚣 Push off</button>`;
  }
  $('brExit').addEventListener('click', () => stop());
  el.ready.addEventListener('click', (e) => { const tb = e.target.closest('.brTier'); if (tb) { if (setTier(tb.dataset.tier)) { sfx('click'); toReady(); } else { sfx('thunk'); call('locked', 'info', 'clear the river before it first', 1.0); } return; } if (e.target.closest('#brGo')) pushOff(); });
  el.res.addEventListener('click', (e) => { if (e.target.closest('#brNextTier')) { if (setTier(TIERS[tierIdx() + 1])) toReady(); } else if (e.target.closest('#brAgain')) toReady(); else if (e.target.closest('#brDone')) stop(); });
  function setPhase() {
    const ride = G.phase === 'ride';
    el.ready.hidden = G.phase !== 'ready'; el.res.hidden = G.phase !== 'result'; el.btns.hidden = !ride; el.prog.hidden = G.phase !== 'ride';
    if (G.phase === 'ready') { renderReady(); hint(''); el.call.hidden = true; } else if (ride) hint(coarse ? 'hold ◀ ▶ (or drag) to steer · dodge 🪨 and 🪵' : 'A / D or ← → to steer · dodge 🪨 and 🪵'); else hint('');
    xpBar(); hudStats();
  }
  function hudStats() { const left = Math.max(0, G.maxB - G.bumps); /* always exactly maxB hearts (3 + Sailing perks); on a narrow phone 5+ hearts collapse to a number so the pill never wraps */
    const ht = G.maxB > 4 && innerWidth < 400 ? `❤️×${left}/${G.maxB}` : '❤️'.repeat(left) + '🤍'.repeat(Math.max(0, G.maxB - left)); if (el.hearts.textContent !== ht) el.hearts.textContent = ht; el.tierTag.textContent = G.on ? TIER.icon : ''; el.score.textContent = `⭐ ${liveScore()}`;
    const f = Math.min(1, G.s / L); el.progBar.style.width = (f * 100).toFixed(1) + '%'; el.progBoat.style.left = (f * 100).toFixed(1) + '%'; }
  const liveScore = () => scoreOf({ dist: Math.min(G.s, L), dodges: G.dodges, shaves: G.shaves, finished: G.finished, bumps: G.bumps });

  /* ── input ── */
  const steerIn = () => { if (G.drag) return G.drag.v; const l = G.keys.l || G.btn.l, r = G.keys.r || G.btn.r; return (r ? 1 : 0) - (l ? 1 : 0); };
  for (const [b, k] of [[el.bl, 'l'], [el.br, 'r']]) {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* old browsers */ } G.btn[k] = true; b.classList.add('dn'); });
    const up = () => { G.btn[k] = false; b.classList.remove('dn'); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  }
  /* drag on the river: horizontal drag from where the finger went down = steer amount */
  dom.addEventListener('pointerdown', (e) => { if (!G.on || G.phase !== 'ride') return; G.drag = { id: e.pointerId, x0: e.clientX, v: 0 }; });
  addEventListener('pointermove', (e) => { if (!G.drag || e.pointerId !== G.drag.id) return; G.drag.v = THREE.MathUtils.clamp((e.clientX - G.drag.x0) / 55, -1, 1); });
  const endDrag = (e) => { if (G.drag && e.pointerId === G.drag.id) G.drag = null; }; addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
  const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  const KL = { a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' };
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!G.on) { if (walkNear && !e.repeat && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); start(); } return; }
    const k = e.key.toLowerCase(); e.preventDefault();
    if (k === 'escape') { stop(); return; }
    if (KL[k]) { G.keys[KL[k]] = true; return; }
    if (e.repeat) return;
    if (G.phase === 'ready') { if (k === 'enter' || k === ' ') pushOff(); return; }
    if (G.phase === 'result') { if (k === 'enter' || k === ' ') toReady(); return; }
  });
  addEventListener('keyup', (e) => { if (!G.on) return; const k = e.key.toLowerCase(); if (KL[k]) G.keys[KL[k]] = false; });
  addEventListener('blur', () => { G.keys.l = G.keys.r = false; G.btn.l = G.btn.r = false; G.drag = null; });

  /* ── flow ── */
  function resetRun() { const m = mods(); G.maxB = TUNE.hearts + m.hull; G.s = 0; G.lat = 0; G.v = 0; G.latV = 0; G.bumps = 0; G.inv = 0; G.wob = 0; G.dodges = 0; G.shaves = 0; G.finished = false; G.endT = -1; G.result = null; G.rt = 0;
    G.eddyPh = [Math.random() * 6.28, Math.random() * 6.28]; if (builtFor !== TIER.id) buildFixed(); G.obs = makeCourse(undefined, TIER); buildObstacles(); G.whirlT = 0; G.unlockedNow = null; G.keys.l = G.keys.r = false; G.btn.l = G.btn.r = false; G.drag = null; }
  function toReady() { G.phase = 'ready'; resetRun(); G.call = null; el.call.hidden = true; setPhase(); snapCam(); requestAnimationFrame(() => { const on = el.ready.querySelector('.brTier.on'); try { on?.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch { /* old browsers */ } }); }
  function pushOff() { if (G.phase !== 'ready') return; G.phase = 'ride'; G.rt = 0; G.v = 0.8; setPhase(); sfx('click'); mochi.flap?.(0.6); call('go go go!', 'info', 'steer around the rocks', 1.2); say(pick1(['anchors aweigh', 'captain mochi!', 'wheee'])); }
  function finish(ok) {
    G.phase = 'result'; G.finished = !!ok; G.v = 0; G.latV = 0; G.drag = null;
    const frac = Math.min(1, G.s / L); const score = liveScore(); const xp = xpForRun({ frac, dodges: G.dodges, finished: G.finished, bumps: G.bumps, mult: TIER.xp });
    const ti = tierIdx(); let unlocked = null; if (G.finished) { TP.cleared[TIER.id] = (TP.cleared[TIER.id] | 0) + 1; if (ti + 1 < TIERS.length && TP.unlocked < ti + 2) { TP.unlocked = ti + 2; unlocked = TIERS[ti + 1]; } saveTiers(TP); } G.unlockedNow = unlocked;
    const nextT = ti + 1 < TIERS.length && ti + 1 < TP.unlocked ? TIERS[ti + 1] : null;
    const res = skills ? skills.grant('sailing', xp, { src: 'boatgame' }) : null; const prev = best(); const nb = score > prev; if (nb) setBest(score);
    try { act('run', { ok: !!G.finished, tier: TIER.id, n: G.finished ? 1 : 0, score, bumps: G.bumps }); } catch { /* extras are optional */ }
    G.result = { score, dist: Math.round(G.s), dodges: G.dodges, shaves: G.shaves, bumps: G.bumps, finished: G.finished, xp, gain: res?.gain ?? xp, before: res?.before ?? 1, after: res?.after ?? 1, best: nb };
    const title = G.finished ? (G.bumps === 0 ? '🌟 Flawless run!' : G.bumps === 1 ? '😎 Smooth sailing!' : '🏁 Made it to the finish!') : frac > 0.6 ? '🩹 So close!' : '🛟 Boat needs a rest';
    const lv = skills ? skills.progress('sailing') : { L: 1, toNext: 0 }; const up = res && res.after > res.before;
    el.res.innerHTML = `<h3>${title}</h3><div class="brRow">${TIER.icon} ${esc(TIER.name)}<span class="v">×${TIER.xp} xp</span></div><div class="brRow">⭐ Score<span class="v">${score}${nb ? ' · new best!' : ''}</span></div>
      <div class="brRow">📏 Distance<span class="v">${Math.round(G.s)} / ${L} m${G.finished ? ' 🏁' : ''}</span></div>
      <div class="brRow">🪨 Clean dodges<span class="v">${G.dodges}${G.shaves ? ` · ${G.shaves} close` : ''}</span></div>
      <div class="brRow">💥 Bonks<span class="v">${G.bumps} / ${G.maxB}</span></div>
      <div class="brXpLine">+<b>${G.result.gain}</b> Sailing XP${res?.lucky ? ' 🍀' : ''}</div><div class="brSub">${up ? `🎉 level up! Sailing ${res.before} → ${res.after}` : `Sailing level ${lv.L}${lv.next ? ` · ${Math.round(lv.toNext)} xp to next` : ''}`}</div>
      ${unlocked ? `<div class="brUnlock">🔓 New river unlocked: ${unlocked.icon} ${esc(unlocked.name)} (×${unlocked.xp} xp)</div>` : ''}
      <div class="brRes2">${nextT ? `<button class="brGo" id="brNextTier">${nextT.icon} Next: ${esc(nextT.name)}</button><button class="brGo alt" id="brAgain">🚣 Again</button>` : '<button class="brGo" id="brAgain">🚣 Row again</button>'}<button class="brGo alt" id="brDone">Done</button></div>`;
    call(G.finished ? 'FINISH!' : 'run over', G.finished ? 'great' : 'info', unlocked ? `🔓 ${unlocked.name} unlocked` : '', 1.6); sfx(G.finished ? 'ping' : 'tink'); mochi.hop?.(0.5);
    if (G.finished) for (let i = 0; i < 10; i++) puff('star', _bp.clone().setY(WATER_Y + 1));
    setPhase();
  }
  function bump(o) {
    if (G.endT >= 0) return;
    G.bumps++; o.hit = true; G.inv = TUNE.inv; G.v = Math.min(G.v, TUNE.bumpV); const away = Math.sign(G.lat - obsLat(o)) || (Math.random() < 0.5 ? -1 : 1); G.latV = away * 2.4; G.wob = 1;
    sfx('thunk'); sfx('spray'); mochi.flap?.(0.8); for (let i = 0; i < 8; i++) puff('splash', _bp.clone().setY(WATER_Y + 0.3));
    const left = G.maxB - G.bumps;
    if (left <= 0) { call('BONK!', 'bad', 'out of hearts', 1.2); G.endT = 0.9; }
    else call('BONK!', 'bad', `${o.kind === 'log' ? 'log' : 'rock'} · ${left} heart${left > 1 ? 's' : ''} left`, 1.1);
    say(pick1(['oof!', 'sorry rock', 'my beak!']));
  }

  /* ── per-frame sim ── */
  const _bp = new THREE.Vector3();
  function step(dt) {
    if (G.phase !== 'ride') return;
    if (G.endT >= 0) { G.endT -= dt; G.v *= 1 - Math.min(1, dt * 2); G.s += G.v * dt; if (G.endT < 0) finish(false); return; }
    G.rt += dt; const m = mods();
    const cur = (TIER.cur + (TIER.curEnd - TIER.cur) * Math.min(1, G.s / L)) * Math.min(1, 0.35 + G.rt / 1.6);
    G.v += (cur - G.v) * Math.min(1, dt * 1.1);
    const eddy = (Math.sin(G.s * 0.11 + G.eddyPh[0]) * 0.6 + Math.sin(G.s * 0.047 + G.eddyPh[1]) * 0.4) * TIER.eddy * (1 - m.calm);
    const want = steerIn() * TUNE.steerV * m.steer + eddy;
    G.latV += (want - G.latV) * Math.min(1, dt * TUNE.resp * m.steer);
    G.lat += G.latV * dt;
    if (Math.abs(G.lat) > W) { G.lat = Math.sign(G.lat) * W; G.latV = -Math.sign(G.lat) * 0.6; G.edgeT -= dt; if (G.edgeT < 0) { G.edgeT = 2.5; call('stay between the buoys', 'info', '', 0.9); } } /* soft edge, no penalty */
    G.s += G.v * dt; G.inv = Math.max(0, G.inv - dt); G.wob = Math.max(0, G.wob - dt * 1.4);
    /* collisions: two circles along the hull (bow + stern). Obstacles are solid: a hit costs a heart once, and the boat is always pushed back out to the obstacle's edge (it slides around it, never through it) */
    const psi = Math.atan2(G.latV, Math.max(0.5, G.v)) * 0.9; const cs = Math.cos(psi) * 0.7, cl = Math.sin(psi) * 0.7; const BR = 0.46;
    for (const o of G.obs) {
      if (o.kind === 'whirl') { /* tug toward the middle + a little slowdown; no damage, just makes the line harder */ if (o.passed) continue; if (G.s > o.s + o.r + 1) { o.passed = true; continue; }
        const dd = Math.hypot(G.s - o.s, G.lat - o.lat); if (dd < o.r + 0.3) { const k = 1 - dd / (o.r + 0.3); G.latV += Math.sign(o.lat - G.lat) * o.pull * k * dt * 4; G.v *= 1 - 0.25 * k * dt; G.wob = Math.max(G.wob, 0.3 * k); if (!o.felt) { o.felt = true; G.whirls = (G.whirls || 0) + 1; call('whirlpool!', 'info', 'paddle out of it', 0.9); sfx('spray'); } } continue; }
      if (o.passed || Math.abs(o.s - G.s) > 3.5) { if (!o.passed && G.s > o.s + 2.2) pass(o); continue; }
      const ol = obsLat(o); let d = Infinity, nx = 0, nl = 0;
      for (const k of [-1, 1]) { const ps = G.s + k * cs, pl = G.lat + k * cl; let cx, cy, rr;
        if (o.kind === 'rock') { cx = o.s; cy = ol; rr = o.r * 1.02; }
        else { const hs = Math.sin(o.ang) * o.len / 2, hl = Math.cos(o.ang) * o.len / 2, ax = o.s - hs, ay = ol - hl, dx = 2 * hs, dy = 2 * hl; const t = Math.max(0, Math.min(1, ((ps - ax) * dx + (pl - ay) * dy) / (dx * dx + dy * dy))); cx = ax + dx * t; cy = ay + dy * t; rr = 0.27; }
        const dist = Math.hypot(ps - cx, pl - cy); const dd = dist - rr - BR; if (dd < d) { d = dd; nx = dist > 1e-4 ? (ps - cx) / dist : -1; nl = dist > 1e-4 ? (pl - cy) / dist : 0; } }
      o.minD = Math.min(o.minD ?? Infinity, d);
      if (d < 0 && !o.hit && G.inv <= 0) bump(o);
      if (d < 0.05) { o.pin = (o.pin || 0) + dt; if (o.pin > 2 && G.endT < 0) { /* wedged against it for 2 s: a little wave lifts the boat past (so a run can never soft-lock) */ if (!o.hit && G.inv <= 0) bump(o); G.s = Math.max(G.s, o.s + (o.r || 0.6) + 1.4); G.lat = THREE.MathUtils.clamp(G.lat, -W + 0.4, W - 0.4); G.latV = 0; o.pin = 0; o.hit = true; continue; } } else if (d > 0.4) o.pin = 0;
      if (d < 0) { /* solid: shove out along the contact normal, and slide sideways so a head-on boat never sticks */
        G.s += nx * (-d + 0.02); G.lat += nl * (-d + 0.02); if (!o.slide) { o.slide = Math.sign(G.lat - ol) || 1; if (Math.abs(G.lat + o.slide * 1.6) > W) o.slide = -o.slide; } /* picked once per obstacle, never toward the bank end of a log: go for the gap */ if (G.latV * o.slide < 1.8) G.latV = o.slide * 1.8; if (nx < 0 && G.v > TUNE.bumpV) G.v = TUNE.bumpV; }
    }
    if (G.s >= L && G.endT < 0) { for (const o of G.obs) if (!o.passed) pass(o); finish(true); }
    if (G.rt > 200) finish(false); /* safety */
  }
  function pass(o) { o.passed = true; if (o.hit || o.kind === 'whirl') return; G.dodges++; if (o.minD != null && o.minD < 0.55) { G.shaves++; call('close shave!', 'great', '+35', 0.8); sfx('tink'); for (let i = 0; i < 4; i++) puff('star', _bp.clone().setY(WATER_Y + 1)); } else if (G.dodges % 5 === 0) { call(`${G.dodges} dodges!`, 'good', '', 0.8); sfx('tink'); } }

  /* ── pose: boat + Mochi (called by main.js after it positions Mochi; crush.update draws the boat from boatState) ── */
  function boatYaw() { const F = frameAt(G.s); return F.yaw - Math.atan2(G.latV, Math.max(0.6, G.v)) * 0.9 + Math.sin(G.t * 16) * 0.22 * G.wob; }
  function pose() {
    if (!G.on) return; const c = C(); at(G.s, G.lat, _bp); const yaw = boatYaw(); G.face = yaw;
    if (c) { Object.assign(c.boatState, { x: _bp.x, z: _bp.z, yaw, row: G.phase === 'ride' ? 1 : 0, roll: THREE.MathUtils.clamp(-G.latV * 0.05, -0.16, 0.16) }); }
    const r = mochi.root; r.position.set(_bp.x - Math.sin(yaw) * 0.15, WATER_Y - 0.13 + Math.sin(G.t * 1.3) * 0.025 + 0.05, _bp.z - Math.cos(yaw) * 0.15); r.rotation.y = yaw;
    if (mochi.pose) mochi.pose.sway = 0;
  }
  /* camera: behind + above, looking downstream; a tall phone sits higher and farther back so more of the river shows */
  const _cp = new THREE.Vector3(), _ct = new THREE.Vector3();
  function camGoal() {
    const tall = innerHeight > innerWidth; const F = frameAt(G.s); const f = _f.clone(), rr = _r.clone(); const camLat = G.lat * 0.55;
    const back = tall ? 7.4 : 5.6, up = tall ? 4.6 : 2.9, ahead = tall ? 7.5 : 6;
    _cp.set(F.cx, WATER_Y, F.z).addScaledVector(rr, camLat).addScaledVector(f, -back); _cp.y = WATER_Y + up;
    _ct.set(F.cx, WATER_Y, F.z).addScaledVector(rr, G.lat * 0.8).addScaledVector(f, ahead); _ct.y = WATER_Y + (tall ? 0.2 : 0.5);
    const shortLand = !tall && innerHeight < 520; /* phone sideways: the card docks on the right (CSS), so frame the boat in the left half instead */
    if (shortLand && (G.phase === 'ready' || G.phase === 'result')) {
      _cp.set(F.cx, WATER_Y, F.z).addScaledVector(rr, G.lat * 0.8 + 2.3).addScaledVector(f, -6.2); _cp.y = WATER_Y + 3.0;
      _ct.set(F.cx, WATER_Y, F.z).addScaledVector(rr, G.lat * 0.8 + 2.3).addScaledVector(f, 5); _ct.y = WATER_Y - 0.4; return; }
    if (shortLand) { _cp.y = WATER_Y + 3.4; _cp.addScaledVector(f, -0.8); _ct.y = WATER_Y + 0.1; } /* a bit higher so the boat clears the ◀ ▶ buttons */
    if (G.phase === 'ready' || G.phase === 'result') { /* the card covers the bottom: look down from higher up so the boat sits in the upper half */
      _cp.set(F.cx, WATER_Y, F.z).addScaledVector(rr, G.lat * 0.8).addScaledVector(f, tall ? -10 : -9); _cp.y = WATER_Y + (tall ? 4.2 : 3.0);
      _ct.set(F.cx, WATER_Y, F.z).addScaledVector(rr, G.lat * 0.8).addScaledVector(f, 3); _ct.y = WATER_Y - (tall ? 2.6 : 1.5); }
  }
  function snapCam() { camGoal(); camera.position.copy(_cp); controls.target.copy(_ct); camera.lookAt(_ct); }

  /* ── enter / leave ── */
  let saved = null, btn = null;
  function start(which) {
    if (G.on) return; if (which && which !== '1' && which !== true) setTier(which); if (document.body.classList.contains('fishing') || document.body.classList.contains('cooking') || document.body.classList.contains('skating') || document.body.classList.contains('chopping') || document.body.classList.contains('mining')) return;
    hideWalkup(); if (!built || builtFor !== TIER.id) { buildFixed(); built = true; }
    G.on = true; document.body.classList.add('boating'); hud.hidden = false; course.visible = true; btn?.classList.add('on');
    try { if (life?.current) life.cancel(); } catch { /* keep going */ }
    const c = C(); saved = { pos: camera.position.clone(), tgt: controls.target.clone(), en: controls.enabled, auto: controls.autoRotate, order: mochi.root.rotation.order, boat: c ? { ...c.boatState } : null };
    controls.autoRotate = false; controls.enabled = false; onEnter();
    mochi.root.rotation.set(0, mochi.root.rotation.y, 0); c?.wake?.(true);
    toReady();
  }
  function stop() {
    if (!G.on) return; G.on = false; G.phase = 'off'; G.result = null; G.drag = null; hud.hidden = true; course.visible = false; document.body.classList.remove('boating'); btn?.classList.remove('on'); for (const q of puffs) { q.life = 0; q.sp.visible = false; }
    const c = C(); if (c) { if (c.boat) c.boat.visible = true; Object.assign(c.boatState, { x: c.moor.x, z: c.moor.z, yaw: c.yawOut, row: 0, roll: 0 }); c.wake?.(false); const p = mochi.root.position; p.x = c.boardPt.x; p.z = c.boardPt.z; } /* boat back on its mooring, Mochi hops out onto the dock */
    const r = mochi.root; r.rotation.set(0, r.rotation.y, 0); r.rotation.order = saved?.order || 'XYZ';
    if (saved) { controls.enabled = saved.en; controls.autoRotate = saved.auto; camera.position.copy(saved.pos); controls.target.copy(saved.tgt); controls.update(); saved = null; }
    onExit();
  }

  /* toolbar button: after the skate button (fish, cook, skate, boat) */
  { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'boatBtn'; btn.title = 'row the river run'; btn.innerHTML = '🚣<span class="fl"> river</span>'; btn.setAttribute('aria-label', 'river boat run game'); btn.addEventListener('click', (e) => { e.currentTarget.blur(); G.on ? stop() : start(); });
    const after = document.getElementById('skateBtn') || document.getElementById('cookBtn') || document.getElementById('fishBtn'); tools.insertBefore(btn, after ? after.nextSibling : tools.firstChild); } }

  /* walk-up prompt at the rowboat on Mochi's dock (same pattern as "🛹 skate here?") */
  const walkBtn = document.createElement('button'); walkBtn.id = 'boatWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true;
  walkBtn.innerHTML = `<span class="wt">🚣 river run?</span><small>${coarse ? 'tap to row down the river' : 'click or press B to row'}</small>`; walkBtn.setAttribute('aria-label', 'start the river boat run');
  (document.getElementById('app') || document.body).appendChild(walkBtn);
  let walkNear = false, walkWas = false;
  const hideWalkup = () => { walkNear = false; walkBtn.hidden = true; };
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); if (!G.on) start(); });
  function updateWalkup() {
    const c = C(); if (!walk?.on || G.on || !c) { hideWalkup(); walkWas = false; return; }
    const p = walk.pos || camera.position; const b = c.boatState; const atMoor = Math.hypot(b.x - c.moor.x, b.z - c.moor.z) < 0.5; /* only while the boat is tied up (not mid-visit) */
    walkNear = atMoor && (Math.hypot(p.x - c.boardPt.x, p.z - c.boardPt.z) < 2.4 || Math.hypot(p.x - b.x, p.z - b.z) < 2.6); walkBtn.hidden = !walkNear;
    if (walkNear) { const fw = document.getElementById('fishWalkup'); walkBtn.classList.toggle('stack', !!fw && !fw.hidden); }
    if (walkNear && !walkWas) { /* first moment the prompt shows: turn toward the boat and tip the view so the whole boat sits mid-frame (not the inside of the hull filling the bottom) */
      const dx = b.x - p.x, dz = b.z - p.z; const want = Math.atan2(-dx, -dz); let dy = want - walk.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (Math.abs(dy) > 0.5) walk.yaw = want;
      const dist = Math.max(1.2, Math.hypot(dx, dz)); walk.pitch = THREE.MathUtils.clamp(-Math.atan2(Math.max(0.5, camera.position.y - (c.boat.position.y + 0.2)), dist) * 0.85, -0.95, -0.2); }
    walkWas = walkNear;
  }

  function update(dt, t) {
    if (!G.on) { updateWalkup(); return; }
    hideWalkup(); dt = Math.min(dt, 0.1); G.t += dt;
    if (!G.frozen) { const sub = Math.ceil(dt / 0.02); for (let i = 0; i < sub; i++) step(dt / sub); }
    if (finBan) finBan.visible = !(G.phase === 'result' && G.s > L + 1.5);
    if (G.phase === 'result' && G.finished && G.s < L + 10 && !G.frozen) G.s += dt * Math.min(2.4, 0.4 + (L + 10 - G.s) * 0.5); /* glide on through the finish so the arch ends up behind the camera */
    for (const o of G.obs) { if (Math.abs(o.s - G.s) < 60) placeObs(o, G.t); if (o.ring) o.ring.material.opacity = (o.kind === 'rock' ? 0.45 : 0.22) + Math.sin(G.t * 3 + o.s) * 0.12; }
    for (const b of fixed.children) { if (b.userData.bob != null) b.position.y = WATER_Y + (b.userData.twig ? 0.03 : 0.05) + Math.sin(G.t * 2 + b.userData.bob) * 0.04; }
    at(G.s, G.lat, _bp); if (G.phase === 'ride' && Math.random() < dt * 5) { const p = _bp.clone(); p.y = WATER_Y + 0.1; puff('splash', p); }
    camGoal(); const k = Math.min(1, dt * 4); camera.position.lerp(_cp, k); controls.target.lerp(_ct, k); camera.lookAt(controls.target);
    if (G.call && G.t > G.call.until && G.phase !== 'result') { G.call = null; el.call.hidden = true; }
    /* results: the FINISH callout sits just above the card (the level-up toast owns the top of the screen), clear of the boat */
    if (G.phase === 'result') { el.call.style.top = 'auto'; el.call.style.bottom = `calc(${(el.res.offsetHeight || 340) + 26}px + env(safe-area-inset-bottom))`; } else if (el.call.style.bottom) { el.call.style.bottom = ''; el.call.style.top = ''; }
    el.bl.classList.toggle('dn', G.btn.l || G.keys.l); el.br.classList.toggle('dn', G.btn.r || G.keys.r);
    if (G.phase === 'ride' && !el.hint.hidden && G.rt > 6) hint('');
    hudStats(); stepPuffs(dt);
  }

  return {
    get on() { return G.on; }, get phase() { return G.phase; }, get y() { return null; }, get face() { return G.face; }, get state() { return G; }, get walkupOn() { return !walkBtn.hidden; },
    start, stop, update, pose, course, setTier, get tier() { return TIER; }, get tiers() { return TP; },
    debug: {
      freeze: (v = true) => { G.frozen = v; }, push: pushOff, finish, snap: () => snapCam(), setLat: (v) => { G.lat = v; },
      advance: (sec, steer = null) => { const n = Math.round(sec / 0.02); for (let i = 0; i < n; i++) { if (steer) G.drag = { id: -1, x0: 0, v: steer(G) }; G.t += 0.02; step(0.02); } if (steer) G.drag = null; },
      /* a simple autopilot for the test harness: aim for the middle of the nearest gap */
      auto: (G2) => { const near = G2.obs.filter((o) => o.kind !== 'whirl' && !o.passed && o.s > G2.s - 0.5 && o.s < G2.s + 6); if (!near.length) return THREE.MathUtils.clamp(-G2.lat * 0.5, -1, 1); let bestL = 0, bd = -1; for (let l = -W + 0.6; l <= W - 0.6; l += 0.2) { const d = Math.min(...near.map((o) => o.kind === 'rock' ? Math.abs(l - obsLat(o)) - o.r : segDist(o.s, l, { ...o, lat: obsLat(o) }))); if (d > bd) { bd = d; bestL = l; } } return THREE.MathUtils.clamp((bestL - G2.lat) * 1.5, -1, 1); },
    },
  };
}

// 🎣 Player fishing mini-game (Dreadmoor-style, cute + PG, Bitterroot flavor).
// Cast (hold to charge, release) -> wait on the bobber -> set the hook on the dunk -> fight (pull opposite the fish,
// watch line tension, reel when it's tired) -> catch card + journal. Only runs while the player is in the mode;
// Mochi's own ambient fishing (life.js) uses its own props and is untouched.
import * as THREE from 'three';
import { DOCK, FISH2, WATER_Y, topH, onIslet, onDock, onFish2, islandRadius, islandSurfH, isletSurfH, rockH } from './layout.js';
import { terrainH } from './landscape.js';
import { FISH, SPECIES, fishMesh } from './fish.js';
import { ICE, ICE_FISH } from './winter.js';
import { act, bonus, toast } from './meta.js';

export const RARITY = { whitefish: 1, rainbow: 1, sucker: 1, brown: 2, cutthroat: 2, pikeminnow: 2, sculpin: 2, brook: 3, bull: 3 };
export const HABITATS = {
  riffle: { name: 'riffle', icon: '〰️', fish: ['whitefish', 'rainbow', 'sculpin', 'cutthroat'] },
  pool: { name: 'deep pool', icon: '🌀', fish: ['brown', 'bull', 'pikeminnow', 'whitefish'] },
  bank: { name: 'undercut bank', icon: '🌿', fish: ['cutthroat', 'brown', 'brook', 'rainbow'] },
  eddy: { name: 'slow eddy', icon: '💧', fish: ['sucker', 'pikeminnow', 'whitefish', 'sculpin'] },
  ice: { name: 'ice hole', icon: '🧊', fish: ['whitefish', 'rainbow', 'brook', 'brown'] },
};
export const BAITS = {
  worm: { name: 'worm', icon: '🪱', m: { whitefish: 1.4, brook: 2, sucker: 2.2, sculpin: 1.8, brown: 1.2, rainbow: 1, cutthroat: 0.8, pikeminnow: 1.2, bull: 0.6 } },
  fly: { name: 'dry fly', icon: '🪰', m: { cutthroat: 2.4, rainbow: 1.8, whitefish: 1.3, brook: 1.2, brown: 0.8, bull: 0.3, sucker: 0.1, pikeminnow: 0.5, sculpin: 0.1 } },
  lure: { name: 'spinner', icon: '✨', pred: true, m: { brown: 2, bull: 2.2, pikeminnow: 2, rainbow: 1.3, cutthroat: 0.9, whitefish: 0.5, brook: 0.8, sucker: 0.1, sculpin: 0.2 } },
};
BAITS.salmonfly = { name: 'salmonfly', icon: '🦗', gate: 'bait:salmonfly', m: { cutthroat: 3, rainbow: 2.2, whitefish: 1.5, brown: 1.2, brook: 1, bull: 0.3, pikeminnow: 0.4, sucker: 0.1, sculpin: 0.1 } };
BAITS.streamer = { name: 'streamer', icon: '🐠', pred: true, gate: 'bait:streamer', m: { bull: 3, brown: 2.6, pikeminnow: 2.3, rainbow: 1.1, cutthroat: 0.8, whitefish: 0.3, brook: 0.6, sucker: 0.1, sculpin: 0.1 } };
// fight feel: [stamina (s of correct pulling), agility (direction changes), run speed (m/s)]
const FIGHT = { whitefish: [2.6, 0.8, 0.6], rainbow: [4, 1.4, 1.0], brown: [5, 1.0, 0.9], cutthroat: [4, 1.2, 0.9], sucker: [3.4, 0.6, 0.5], pikeminnow: [3.6, 1.0, 0.8], sculpin: [1.4, 1.6, 0.35], brook: [3.2, 1.3, 0.8], bull: [6.5, 0.9, 1.15] };
const JKEY = 'mochi.fishjournal.v1';
const GKEY = 'mochi.fishgear.v1';
const POWER_T = 1.5; // seconds of hold for a full cast
const CAST_HOLD_MS = 140; // still-hold before a canvas press becomes a charged cast
const AIM_PX = 14;
const LINE_MUL = [1, 1.4, 1.85]; // stronger line = slower tension buildup
const REEL_MUL = [1, 1.4, 1.85]; // better reel = faster retrieve
const GEAR_COST = { line: [0, 4, 10], reel: [0, 4, 10] };
const GEAR_GATE = { line: [null, 'line2', 'line3'], reel: [null, 'reel2', 'reel3'] }; /* fishing-skill unlocks (skills.js): the shop tiers + baits open at fishing levels */
const GEAR_NAME = { line: ['mono line', 'fluoro line', 'braid line'], reel: ['basic reel', 'smooth reel', 'pro reel'] };
// lb ≈ inches³ / factor (tuned to Bitterroot trout: 16 in ~1.5–2 lb, a big bull heavier)
const WFACT = { sculpin: 4200, whitefish: 2800, rainbow: 2400, brown: 2100, cutthroat: 2500, sucker: 2000, pikeminnow: 2600, brook: 2400, bull: 1800 };
export function fishWeight(species, inches) {
  const ozTotal = Math.max(1, Math.round((Math.pow(inches, 3) / (WFACT[species] || 2400)) * 16));
  const lbs = Math.floor(ozTotal / 16), oz = ozTotal % 16;
  return { lb: ozTotal / 16, lbs, oz, text: lbs ? (oz ? `${lbs} lb ${oz} oz` : `${lbs} lb`) : `${oz} oz` };
}
// fight flavor on top of FIGHT[sta, agility, run]
const STYLE = {
  bull: { boltMul: 2.3, boltLen: 1.7, flip: 0.45, runMul: 1.4, reelResist: 0.5, heavy: true },
  brown: { boltMul: 1.15, boltLen: 0.7, flip: 2.6, runMul: 1.05, reelResist: 0.85, jumpy: true },
  pikeminnow: { boltMul: 1.9, boltLen: 2.3, flip: 0.7, runMul: 1.5, reelResist: 0.7, long: true },
  sculpin: { boltMul: 0.35, boltLen: 0.5, flip: 1, runMul: 0.65, reelResist: 1.35, easy: true },
  brook: { boltMul: 0.5, boltLen: 0.6, flip: 1.1, runMul: 0.8, reelResist: 1.2, easy: true },
};
const styleOf = (k) => STYLE[k] || { boltMul: 1, boltLen: 1, flip: 1, runMul: 1, reelResist: 1 };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stars = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
const isWater = (x, z) => Math.max(islandSurfH(x, z), isletSurfH(x, z), rockH(x, z), terrainH(x, z)) < WATER_Y - 0.12 && !onIslet(x, z) && !onDock(x, z) && !onFish2(x, z);

function loadJournal() { try { const j = JSON.parse(localStorage.getItem(JKEY) || '{}'); return j && typeof j === 'object' ? j : {}; } catch { return {}; } }

export function createFishGame({ scene, camera, controls, dom, mochi, life, features, music, say = () => {}, onEnter = () => {}, onExit = () => {}, onCatch = () => {}, coarse = false, walk = null, skills = null }) {
  const journal = loadJournal();
  const saveJournal = () => { try { localStorage.setItem(JKEY, JSON.stringify(journal)); } catch { /* private mode */ } };
  const loadGear = () => { try { const g = JSON.parse(localStorage.getItem(GKEY) || '{}'); return { line: Math.min(3, Math.max(1, g.line | 0 || 1)), reel: Math.min(3, Math.max(1, g.reel | 0 || 1)) }; } catch { return { line: 1, reel: 1 }; } };
  const gear = loadGear();
  const saveGear = () => { try { localStorage.setItem(GKEY, JSON.stringify(gear)); } catch { /* private mode */ } };
  const lineK = () => LINE_MUL[gear.line - 1] || 1;
  const reelK = () => REEL_MUL[gear.reel - 1] || 1;
  const capsN = () => life?.inv?.caps ?? 0;
  const sfx = (k) => { try { music?.sfx?.(k); } catch { /* audio is optional */ } };
  const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* no haptics */ } };

  // ── stations: dock end, south perch, rowboat anchored offshore ──
  const C = () => features.crush;
  const boatAnchor = (() => { const th = DOCK.th - 0.32, r = islandRadius(th) + 6.4; return { x: Math.cos(th) * r, z: Math.sin(th) * r, ox: Math.cos(th), oz: Math.sin(th) }; })();
  const STATIONS = {
    dock: { name: 'dock', short: 'dock', icon: '🛶', pos: () => { const cs = C(); return cs?.dockSeated?.() ? cs.mochiDateSpot.clone() : new THREE.Vector3(DOCK.x1 - DOCK.dx * 0.55, 0, DOCK.z1 - DOCK.dz * 0.55); }, out: () => [DOCK.dx, DOCK.dz] },
    perch: { name: 'south perch', short: 'perch', icon: '🪵', pos: () => new THREE.Vector3(FISH2.x1 - FISH2.dx * 0.45, 0, FISH2.z1 - FISH2.dz * 0.45), out: () => [FISH2.dx, FISH2.dz] },
    boat: { name: 'rowboat', short: 'boat', icon: '🚣', ok: () => !!C(), pos: () => { const b = C().boatState; return new THREE.Vector3(b.x - Math.sin(b.yaw) * 0.15, 0, b.z - Math.cos(b.yaw) * 0.15); }, out: () => [boatAnchor.ox, boatAnchor.oz] },
    ice: { name: 'ice hole', short: 'ice', icon: '🧊', hidden: () => !ICE.on, ok: () => ICE.on, pos: () => new THREE.Vector3(ICE.mx, 0, ICE.mz), out: () => [ICE.ox, ICE.oz] }, /* winter only: the river ice by the dock (winter.js) */
  };

  // ── fish spots: ripply habitats in the river near each station ──
  const spots = []; const kinds = ['riffle', 'pool', 'bank', 'eddy'];
  { let n = 0; for (const st of [STATIONS.dock, STATIONS.perch, { pos: () => new THREE.Vector3(boatAnchor.x, 0, boatAnchor.z), out: () => [boatAnchor.ox, boatAnchor.oz] }]) {
    const p = st.pos(), [ox, oz] = st.out();
    for (const [d, lat] of [[5.5, -2.6], [8.5, 2.4]]) {
      let x = p.x + ox * d - oz * lat, z = p.z + oz * d + ox * lat, k = 0;
      while (!isWater(x, z) && k++ < 10) { x += ox * 0.8; z += oz * 0.8; }
      if (isWater(x, z) && !spots.some((s) => Math.hypot(s.x - x, s.z - z) < 3.5)) spots.push({ x, z, r: 1.5, hab: HABITATS[kinds[n++ % 4]] });
    } } }
  if (ICE.on) spots.push({ x: ICE.hx, z: ICE.hz, r: 1.5, hab: HABITATS.ice });
  const spotGroup = new THREE.Group(); spotGroup.name = 'fish-spots'; spotGroup.visible = false; scene.add(spotGroup);
  const ringGeo = new THREE.RingGeometry(0.86, 1, 28); ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.5, depthWrite: false });
  const rings = []; for (const s of spots) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(ringGeo, ringMat.clone()); m.position.set(s.x, WATER_Y + 0.03, s.z); m.userData = { s, ph: i / 3 }; spotGroup.add(m); rings.push(m); }
  const dotGeo = new THREE.SphereGeometry(0.035, 5, 4); const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const splash = []; for (const s of spots) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(dotGeo, dotMat); m.userData = { s, t: Math.random() * 2, a: Math.random() * 6.28 }; spotGroup.add(m); splash.push(m); }

  // ── own bobber, line, aim marker, splash rings (never shared with Mochi's ambient props) ──
  const bob = new THREE.Group(); bob.name = 'player-bobber';
  bob.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8, 0, 6.29, 0, 1.57), new THREE.MeshStandardMaterial({ color: 0xe8463c, roughness: 0.5 })));
  bob.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8, 0, 6.29, 1.57, 1.57), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })));
  bob.visible = false; scene.add(bob);
  const LN = 14; const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LN * 3), 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf6f2e6, transparent: true, opacity: 0.85 })); line.frustumCulled = false; line.visible = false; scene.add(line);
  // cast target: a bright reticle (ring + cross + beam) shows where the bait will land, plus a dotted path out to max range. visible while idle AND charging,
  // moves with the aim and the charge power. Orange/yellow + a vertical beam so it never reads like the big white splash-zone rings.
  const aim = new THREE.Group(); aim.name = 'cast-target'; aim.visible = false; scene.add(aim);
  const tgtMat = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
  const tgt = { ring: new THREE.Mesh(new THREE.RingGeometry(0.44, 0.66, 32).rotateX(-Math.PI / 2), tgtMat(0xffc83a)), core: new THREE.Mesh(new THREE.CircleGeometry(0.11, 14).rotateX(-Math.PI / 2), tgtMat(0xffffff)), cross: [], beam: null, dots: [] };
  aim.add(tgt.ring, tgt.core);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.3).rotateX(-Math.PI / 2), tgtMat(0xffc83a)); const a = i * Math.PI / 2; m.position.set(Math.sin(a) * 0.78, 0, Math.cos(a) * 0.78); m.rotation.y = -a; aim.add(m); tgt.cross.push(m); }
  tgt.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6, 1, true), tgtMat(0xfff0b0, 0.7)); tgt.beam.position.y = 0.75; aim.add(tgt.beam);
  tgt.ring.renderOrder = tgt.core.renderOrder = tgt.beam.renderOrder = 999; tgt.cross.forEach((m) => { m.renderOrder = 999; });
  const dotGroup = new THREE.Group(); dotGroup.name = 'cast-path'; dotGroup.visible = false; scene.add(dotGroup);
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.1, 10).rotateX(-Math.PI / 2), tgtMat(0xffe08a, 0.7)); m.renderOrder = 998; dotGroup.add(m); tgt.dots.push(m); }
  const _tc = new THREE.Color();
  function updateTarget(t) {
    const show = G.on && !G.paused && (G.phase === 'idle' || G.phase === 'charge') && !G.card && !el.j.innerHTML && !el.choose.innerHTML && !el.shop.innerHTML;
    aim.visible = show; dotGroup.visible = show;
    const bubbleEl = document.querySelector('#bubbles .bubble');
    if (!show) { if (bubbleEl?._fg) { bubbleEl.style.opacity = ''; bubbleEl._fg = false; } for (const tg of tagEls) if (tg._fg) { tg.style.opacity = ''; tg._fg = false; } return; }
    const charging = G.phase === 'charge', pw = charging ? (G.fixedPow ?? G.power) : 0.55, m = M();
    const to = landing(pw), ok = isWater(to.x, to.z); to.y = WATER_Y + 0.05; aim.position.copy(to);
    const dcam = camera.position.distanceTo(to), sc = THREE.MathUtils.clamp(dcam / 5, 1, 3.2) * (charging ? 1 + Math.sin(t * 14) * 0.06 : 1 + Math.sin(t * 4) * 0.08); aim.scale.setScalar(sc);
    { /* the spot labels + Mochi's speech bubble are HTML and can sit right on the target: fade whatever overlaps the ring so it always reads (labels/bubbles are untouched outside fishing) */
      _v.copy(to).project(camera); const cx = (_v.x * 0.5 + 0.5) * innerWidth, cy = (-_v.y * 0.5 + 0.5) * innerHeight;
      _v.copy(to).addScaledVector(_f.setFromMatrixColumn(camera.matrixWorld, 0), 0.75 * sc).project(camera); const rr = Math.max(34, Math.abs((_v.x * 0.5 + 0.5) * innerWidth - cx)) + 16;
      const hit = (node) => { if (!node) return false; const b = node.getBoundingClientRect(); return b.width > 0 && b.right > cx - rr && b.left < cx + rr && b.bottom > cy - rr * 0.8 - 40 && b.top < cy + rr * 0.8; };
      if (bubbleEl) { const h = hit(bubbleEl); bubbleEl.style.opacity = h ? '0.08' : ''; bubbleEl._fg = h; }
      for (const tg of tagEls) { const h = !tg.hidden && hit(tg); tg.style.opacity = h ? '0.1' : ''; tg._fg = h; } }
    _tc.set(ok ? 0xffc83a : 0xff5a4a); tgt.ring.material.color.copy(_tc); tgt.cross.forEach((x) => x.material.color.copy(_tc));
    tgt.ring.material.opacity = charging ? 1 : 0.8; tgt.beam.material.opacity = charging ? 0.8 : 0.5; { const bh = charging ? 1.1 : 0.7; tgt.beam.scale.set(1, bh / (1.5 * sc), 1); tgt.beam.position.y = bh / 2 / sc; } tgt.ring.rotation.y = t * (charging ? 2.4 : 0.6);
    const y = G.aimYaw, sx = Math.sin(y), cz = Math.cos(y), d0 = castDist(0), d1 = castDist(1);
    tgt.dots.forEach((dm, i) => { const u = i / (tgt.dots.length - 1), d = d0 + (d1 - d0) * u; const x = m.x + sx * d, z = m.z + cz * d;
      dm.position.set(x, WATER_Y + 0.05, z); dm.scale.setScalar(THREE.MathUtils.clamp(camera.position.distanceTo(dm.position) / 8, 0.9, 2.2));
      const w = isWater(x, z); dm.material.color.set(w ? 0xffe08a : 0xff6a5a); dm.material.opacity = (charging ? (u <= pw + 0.04 ? 0.9 : 0.3) : 0.65) * (Math.abs(u - pw) < 0.07 ? 0 : 1); });
  }
  const fxRings = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; m.userData.t = 9; scene.add(m); fxRings.push(m); }
  const wake = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.userData.t = 9; scene.add(m); wake.push(m); }
  const ripple = (x, z, s = 0.5, col) => { const m = fxRings.find((r) => r.userData.t > 1) || fxRings[0]; m.position.set(x, WATER_Y + 0.035, z); m.userData = { t: 0, s }; if (col) m.material.color.set(col); else m.material.color.set(0xffffff); m.visible = true; };
  // the dock/perch decoration rods lean right across the camera while you fish (huge black bars): hide them for the mode
  let decorRods = null;
  const setDecor = (v) => { if (!decorRods) { decorRods = []; scene.traverse((o) => { if (o.userData?.decorRod) decorRods.push(o); }); } decorRods.forEach((o) => { o.visible = v; }); };
  let wakeAcc = 0;
  const spawnWake = (x, z, s = 0.9) => { const m = wake.find((r) => r.userData.t > 1) || wake[0]; m.position.set(x, WATER_Y + 0.045, z); m.userData = { t: 0, s }; m.material.color.set(0xffffff); m.visible = true; };

  // ── the rod: Mochi's own segmented rod with a spinning reel. It swings left/right as you steer and bends with line tension ──
  const ROD_SEG = 7, SEG_L = 0.24;
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.5 }), wrapMat = new THREE.MeshStandardMaterial({ color: 0xc8322a, roughness: 0.5 }), metal = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.7, roughness: 0.35 });
  const rodRoot = new THREE.Group(); rodRoot.name = 'player-rod'; rodRoot.rotation.order = 'YXZ';
  { const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.34, 8), new THREE.MeshStandardMaterial({ color: 0xc89a5a, roughness: 0.9 })); cork.position.y = -0.1; rodRoot.add(cork); }
  const reel = new THREE.Group(); reel.position.set(0, 0.02, 0.07); rodRoot.add(reel);
  { const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), metal); spool.rotation.z = Math.PI / 2; reel.add(spool);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.07), metal); foot.position.z = -0.04; reel.add(foot); }
  const crank = new THREE.Group(); crank.position.x = 0.045; reel.add(crank);
  { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.13, 0.018), metal); arm.position.y = 0.05; crank.add(arm); const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8), wrapMat); knob.rotation.z = Math.PI / 2; knob.position.set(0.025, 0.11, 0); crank.add(knob); }
  const segs = []; { let parent = rodRoot, y0 = 0.07;
    for (let i = 0; i < ROD_SEG; i++) { const r0 = 0.03 - i * 0.0032, r1 = r0 - 0.0032; const g = new THREE.Group(); g.position.y = i ? SEG_L : y0; parent.add(g);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.006, r1), Math.max(0.007, r0), SEG_L, 6), rodMat); m.position.y = SEG_L / 2; g.add(m);
      if (i % 2 === 1) { const w = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.012, r0 + 0.006), 0.004, 4, 8), wrapMat); w.rotation.x = Math.PI / 2; w.position.y = SEG_L * 0.9; g.add(w); }
      segs.push(g); parent = g; } }
  const tipObj = new THREE.Object3D(); tipObj.position.y = SEG_L; segs[ROD_SEG - 1].add(tipObj);
  let rod = null; // = rodRoot while in the mode
  const rodView = { yaw: 0, bendF: 0.1, bendL: 0, crank: 0 };
  function poseRod(dt) {
    const F = G.fight; const ten = F ? F.ten : 0; const steer = G.steer;
    rodView.yaw += (-steer * 1.6 - rodView.yaw) * Math.min(1, dt * 14);
    const wantF = 0.08 + (G.phase === 'fight' ? 0.14 + ten * 0.007 : G.phase === 'retrieve' ? 0.18 : G.phase === 'charge' ? 0.2 : 0);
    const wantL = (F ? THREE.MathUtils.clamp(F.lat * 0.22, -0.7, 0.7) * (0.45 + ten / 100) : 0) + steer * 0.55;
    rodView.bendF += (wantF - rodView.bendF) * Math.min(1, dt * 8); rodView.bendL += (wantL - rodView.bendL) * Math.min(1, dt * 8);
    rodRoot.scale.setScalar(1.25); rodRoot.position.set(-steer * 0.3, 0, 0);
    rodRoot.rotation.set(0.92 - rodView.bendF * 0.28, rodView.yaw, steer * 0.9);
    for (let i = 0; i < ROD_SEG; i++) { const k = (i + 1) / ROD_SEG; segs[i].rotation.set(rodView.bendF * k * 0.48, 0, -rodView.bendL * k * 0.7); }
    if (input.reelOn && (G.phase === 'fight' || G.phase === 'retrieve')) rodView.crank -= dt * (F?.tired ? 16 : 9) * (REEL_MUL[gear.reel - 1] || 1); crank.rotation.x = rodView.crank;
    if (mochi.pose) mochi.pose.sway = steer * 1.05;
  }

  // ── the hooked fish, visible thrashing at the surface ──
  let fishVis = null; let fishVisKey = '';
  const fishHalo = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false })); fishHalo.visible = false; fishHalo.scale.set(1.6, 1, 1.1); scene.add(fishHalo);
  const fishArrow = document.createElement('div');

  // ── state ──
  const G = { on: false, phase: 'off', station: 'dock', bait: 'fly', power: 0, chargeAt: 0, cast: null, wait: 0, nibbles: 0, nibT: 0, biteT: 0, fish: null, fight: null, card: null, flyT: 0, aimYaw: 0, y: null, steer: 0, steerT: 0, scare: 0, ret: null };
  const input = { a: false, d: false, keyReel: false, mReel: false, btnReel: false, btnL: false, btnR: false, drag: null, hold: null, reelOn: false };
  const SKEY = 'mochi.fishctl.v1';
  let scheme = (() => { try { return localStorage.getItem(SKEY) || ''; } catch { return ''; } })();
  let saved = null, boatSaved = null, held = null, hookAt = 0, lastMX = null, prevSteer = 0;
  const PREDATOR = { bull: true, brown: true, pikeminnow: true };

  // ── DOM ──
  const css = document.createElement('style'); css.textContent = `
  body.fishing #ui > :not(#fishHud):not(#bubble) { display: none !important; }
  body.fishing .tools { display: none !important; }
  @media (max-width: 640px) { #fishBtn { position: fixed; right: 10px; bottom: calc(max(8px, env(safe-area-inset-bottom)) + 52px); padding: 10px 14px; font-size: 15px; } }
  #fishBtn.on { background: var(--ink, #2a1a10); color: #fff8ec; }
  /* walk-up entry: its own button (not #eprompt, not inside #tools) so it stays tappable during body.touchwalk */
  #fishWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; pointer-events: auto; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#3aa8d8, #2a82b8); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(20,50,80,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; animation: fgWalkPulse 1.6s ease-in-out infinite; }
  #fishWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .92; }
  #fishWalkup:active { transform: translateX(-50%) scale(.97); }
  #fishWalkup[hidden] { display: none !important; }
  body.fishing #fishWalkup { display: none !important; }
  @keyframes fgWalkPulse { 50% { box-shadow: 0 8px 22px rgba(20,50,80,.4), 0 0 0 6px #ffffff55; } }
  @media (max-width: 640px) { #fishWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; } #fishWalkup small { font-size: 13px; } }
  body.touchwalk #fishWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); padding: 12px 28px 11px; min-height: 64px; font-size: 22px; }
  #fishHud { position: fixed; inset: 0; pointer-events: none; z-index: 30; font: 700 13px var(--font, system-ui), system-ui, sans-serif; color: #2a1a10; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  #fishHud[hidden], #fishHud [hidden] { display: none !important; }
  #fishHud button { pointer-events: auto; border: 0; border-radius: 99px; padding: 8px 12px; background: #fff8ecee; color: #2a1a10; font: inherit; cursor: pointer; box-shadow: 0 4px 14px rgba(40,20,5,.22); touch-action: none; }
  #fishHud button.on { background: #2a1a10; color: #fff8ec; }
  #fishHud button:disabled { opacity: .45; }
  #fishHud #fgTop { position: absolute; top: max(10px, env(safe-area-inset-top)); left: 10px; right: 10px; display: flex; flex-direction: column; gap: 6px; }
  #fishHud #fgTop .r1 { display: flex; justify-content: space-between; gap: 6px; }
  #fishHud .grp { display: flex; gap: 6px; flex-wrap: wrap; }
  #fishHud.busy #fgTop .grp:first-child, #fishHud.busy #fgBaits { opacity: .35; pointer-events: none; }
  #fishHud.fighting #fgTop { display: none; }
  @media (max-width: 520px) { #fishHud .long { display: none; } #fishHud button { padding: 7px 10px; font-size: 12px; } #fishHud #fgBaits .lbl { display: none; } #fishHud #fgBaits button { padding: 6px 9px; } }
  #fishHud .lbl { pointer-events: none; align-self: center; background: #2a1a10aa; color: #fff8ec; border-radius: 99px; padding: 4px 9px; font-size: 11px; }
  #fishHud .hint { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(var(--fgHintB, 150px) + env(safe-area-inset-bottom)); background: #2a1a10c8; color: #fff8ec; padding: 6px 12px; border-radius: 12px; font-size: 13px; text-align: center; max-width: 90vw; }
  #fishHud.fighting { --fgHintB: 196px; }
  #fishHud .castWrap { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(22px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: center; gap: 8px; }
  #fishHud .power { width: 220px; height: 16px; border-radius: 99px; background: #2a1a1088; overflow: hidden; border: 2px solid #fff8ec; position: relative; }
  #fishHud .power i { display: block; height: 100%; width: 0; background: linear-gradient(90deg, #7fd36b, #ffd34a 60%, #ff7a3a); border-radius: 99px; }
  #fishHud .power.pace i { background: #fff8ec; width: 6px !important; position: absolute; top: 0; border-radius: 3px; transform: translateX(-3px); }
  #fishHud .power .band { position: absolute; top: 0; bottom: 0; background: #6bc46b; opacity: .85; }
  #fishHud #fgAct { width: 104px; height: 104px; border-radius: 50%; font-size: 16px; background: #ffd34a; border: 4px solid #fff8ec; line-height: 1.15; }
  #fishHud #fgAct.hook, #fishHud #fgAct.land { background: #ff5a4a; color: #fff; animation: fgPulse .28s infinite alternate; }
  #fishHud #fgAct.land { background: #3aa84a; width: 128px; height: 128px; font-size: 19px; }
  #fishHud #fgAct.reel { background: #9fd8ff; } #fishHud #fgAct.reel.held { background: #2a6fa8; color: #fff; }
  #fishHud #fgAct.still { background: #e8e0cc; }
  @keyframes fgPulse { to { transform: scale(1.08); } }
  #fishHud .bar { position: absolute; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom)); background: #fff8ecf2; border-radius: 18px; padding: 8px 10px; box-shadow: 0 6px 20px rgba(40,20,5,.3); display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: center; max-width: 720px; margin: 0 auto; }
  #fishHud .meter b { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 3px; }
  #fishHud .meter .tr { height: 14px; border-radius: 99px; background: #2a1a1022; overflow: hidden; }
  #fishHud .meter .tr i { display: block; height: 100%; border-radius: 99px; transition: background .2s; }
  #fishHud .mid { text-align: center; min-width: 120px; }
  #fishHud .dir { font-size: 30px; line-height: 1; }
  #fishHud .dir small { display: block; font-size: 10px; margin-top: 2px; }
  #fishHud .gauge { position: relative; height: 10px; width: 120px; margin: 5px auto 2px; border-radius: 99px; background: linear-gradient(90deg, #7ab8e855, #2a1a1015 50%, #7ab8e855); }
  #fishHud .gauge i { position: absolute; top: -4px; width: 6px; height: 18px; margin-left: -3px; border-radius: 3px; background: #2a1a10; left: 50%; }
  #fishHud .dist { font-size: 12px; }
  #fishHud .bar.warn { box-shadow: 0 0 0 3px #ff4a3a, 0 6px 20px rgba(40,20,5,.3); animation: fgWarn .3s infinite alternate; }
  @keyframes fgWarn { to { box-shadow: 0 0 0 6px #ff4a3a99, 0 6px 20px rgba(40,20,5,.3); } }
  #fishHud .warnTxt { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(150px + env(safe-area-inset-bottom)); background: #ff4a3a; color: #fff; padding: 6px 14px; border-radius: 99px; font-size: 14px; }
  #fishHud .fightBtns { position: absolute; right: 12px; bottom: calc(96px + env(safe-area-inset-bottom)); display: flex; gap: 8px; align-items: flex-end; }
  #fishHud .fightBtns.left { left: 12px; right: auto; }
  #fishHud .fightBtns button { width: 64px; height: 64px; border-radius: 18px; font-size: 13px; }
  #fishHud .fightBtns button.held { background: #2a1a10; color: #fff8ec; }
  #fishHud #fgReelBtn { width: 92px; height: 92px; border-radius: 50%; background: #9fd8ff; font-size: 15px; }
  #fishHud #fgReelBtn.held { background: #2a6fa8; color: #fff; }
  #fishHud #fgLandBtn { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(104px + env(safe-area-inset-bottom)); width: auto; padding: 14px 28px; font-size: 20px; background: #3aa84a; color: #fff; animation: fgPulse .28s infinite alternate; border: 3px solid #fff8ec; }
  #fishHud .fishArrow { position: absolute; transform: translate(-50%, -140%); font-size: 22px; filter: drop-shadow(0 1px 2px rgba(0,0,0,.55)); pointer-events: none; }
  #fishHud .tag { position: absolute; transform: translate(-50%, -100%); background: #fff8ecdd; border-radius: 10px; padding: 4px 8px; font-size: 11px; white-space: nowrap; box-shadow: 0 3px 10px rgba(40,20,5,.2); }
  #fishHud .tag b { display: block; font-size: 12px; }
  @media (max-width: 520px) { #fishHud .tag { white-space: normal; width: max-content; max-width: 138px; text-align: center; font-size: 10px; padding: 3px 6px; } #fishHud .tag b { font-size: 11px; } #fishHud #fgBaits button { padding: 5px 8px; font-size: 11px; } #fishHud .meter b { gap: 8px; } }
  #fishHud .card, #fishHud .journal, #fishHud .chooser { pointer-events: auto; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(340px, 92vw); background: #fff8ec; border-radius: 22px; padding: 16px; box-shadow: 0 14px 40px rgba(40,20,5,.4); text-align: center; border: 4px solid #e8c88a; }
  #fishHud .chooser h3 { margin: 0 0 4px; } #fishHud .chooser p { margin: 0 0 10px; font-size: 12px; font-weight: 600; }
  #fishHud .chooser button { display: block; width: 100%; margin: 6px 0; border-radius: 14px; text-align: left; padding: 10px 12px; }
  #fishHud .chooser button small { display: block; font-weight: 600; font-size: 11px; opacity: .8; }
  #fishHud .chooser button.rec { outline: 3px solid #ffd34a; }
  #fishHud .card h3 { margin: 4px 0 2px; font-size: 20px; text-transform: capitalize; }
  #fishHud .card .big { font-size: 40px; margin: 6px 0 0; }
  #fishHud .card .st { color: #e8a21a; font-size: 26px; letter-spacing: 2px; }
  #fishHud .card .badges span { display: inline-block; margin: 3px; padding: 3px 8px; border-radius: 99px; background: #2a1a1012; font-size: 11px; }
  #fishHud .card .badges .new { background: #ffd34a; } #fishHud .card .badges .pb { background: #9fe0a0; }
  #fishHud .card p { font-size: 12px; font-weight: 600; margin: 8px 0; }
  #fishHud .card .btns { display: flex; gap: 8px; justify-content: center; margin-top: 6px; }
  #fishHud .card .fishpic { font-size: 54px; line-height: 1; }
  #fishHud .shop { text-align: left; }
  #fishHud .shop h3 { margin: 0 0 8px; text-align: center; }
  #fishHud .shop .row { display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: center; padding: 8px 0; border-bottom: 1px solid #2a1a1018; font-size: 13px; }
  #fishHud .shop .row b { text-transform: capitalize; }
  #fishHud .shop .muted { font-size: 11px; font-weight: 600; opacity: .7; }
  #fishHud .journal { max-height: 78vh; overflow: auto; text-align: left; }
  #fishHud .journal h3 { margin: 0 0 8px; text-align: center; }
  #fishHud .jr { display: grid; grid-template-columns: 1fr auto; padding: 6px 4px; border-bottom: 1px solid #2a1a1015; font-size: 12px; }
  #fishHud .jr.unk { opacity: .55; } #fishHud .jr .s { color: #e8a21a; }
  `; document.head.appendChild(css);
  const hud = document.createElement('div'); hud.id = 'fishHud'; hud.hidden = true; (document.getElementById('ui') || document.body).appendChild(hud);
  hud.innerHTML = `
    <div id="fgTop"><div class="r1"><div class="grp" id="fgStations"></div><div class="grp"><button id="fgCtl" title="rod controls">🎮<span class="long"> controls</span></button><button id="fgShop" title="rod and line (caps)">🧵<span class="long"> gear</span></button><button id="fgJournal" title="fish journal (J)">📖<span class="long"> journal</span></button><button id="fgExit" title="stop fishing (Esc)">✕<span class="long"> done</span></button></div></div>
    <div class="grp" id="fgBaits"></div></div>
    <div class="tags" id="fgTags"></div>
    <div class="hint" id="fgHint"></div>
    <div class="castWrap" id="fgCastWrap"><div class="power" id="fgPowWrap"><span class="band" id="fgBand" hidden></span><i id="fgPow"></i></div><button id="fgAct">hold to<br>CAST</button></div>
    <div class="warnTxt" id="fgWarn" hidden>⚠️ LINE TENSION — ease off the reel!</div>
    <button id="fgLandBtn" hidden>🐟 LAND FISH</button>
    <div class="fightBtns" id="fgBtnsR" hidden><button id="fgR" hidden>rod<br>▶</button><button id="fgReelBtn">⟲<br>REEL</button></div>
    <div class="fightBtns left" id="fgBtnsL" hidden><button id="fgL">◀<br>rod</button></div>
    <div class="bar" id="fgBar" hidden>
      <div class="meter"><b><span>🐟 fish energy</span><span id="fgStaN"></span></b><div class="tr"><i id="fgSta" style="background:#6bc46b"></i></div></div>
      <div class="mid"><div class="dir" id="fgDir"></div><div class="gauge" title="your rod"><i id="fgGauge"></i></div><div class="dist" id="fgDist"></div></div>
      <div class="meter"><b><span>🧵 line tension</span><span id="fgTenN"></span></b><div class="tr"><i id="fgTen"></i></div></div>
    </div>
    <div id="fgCard"></div><div id="fgJ"></div><div id="fgChoose"></div><div id="fgShopP"></div>`;
  hud.appendChild(fishArrow); fishArrow.className = 'fishArrow'; fishArrow.hidden = true;
  const $ = (id) => hud.querySelector('#' + id);
  const el = { hint: $('fgHint'), pow: $('fgPow'), powWrap: $('fgPowWrap'), band: $('fgBand'), act: $('fgAct'), castWrap: $('fgCastWrap'), bar: $('fgBar'), sta: $('fgSta'), staN: $('fgStaN'), ten: $('fgTen'), tenN: $('fgTenN'), dist: $('fgDist'), dir: $('fgDir'), gauge: $('fgGauge'), warn: $('fgWarn'), land: $('fgLandBtn'), btnsR: $('fgBtnsR'), btnsL: $('fgBtnsL'), bR: $('fgR'), bL: $('fgL'), reelBtn: $('fgReelBtn'), card: $('fgCard'), j: $('fgJ'), choose: $('fgChoose'), shop: $('fgShopP'), tags: $('fgTags'), stations: $('fgStations'), baits: $('fgBaits') };
  const tagEls = spots.map(() => { const d = document.createElement('div'); d.className = 'tag'; d.hidden = true; el.tags.appendChild(d); return d; });
  const hint = (t) => { if (el.hint.textContent !== t) el.hint.textContent = t; el.hint.hidden = !t; };
  const act = (html, cls = '') => { if (el.act._h !== html + cls) { el.act.innerHTML = html; el.act.className = cls; el.act._h = html + cls; } };

  const placeLevels = () => { const b = document.getElementById('levelsMiniBtn'), t = hud.querySelector('#fgTop'); if (!b || !t) return; if (!G.on) { b.style.top = ''; return; } const r = t.getBoundingClientRect(); if (r.height) b.style.top = `${Math.round(r.bottom + 8)}px`; };
  addEventListener('resize', () => placeLevels());
  function renderChips() {
    el.stations.innerHTML = Object.entries(STATIONS).filter(([, s]) => !(s.hidden && s.hidden())).map(([k, s]) => `<button data-st="${k}" title="fish from the ${s.name}" class="${G.station === k ? 'on' : ''}" ${s.ok && !s.ok() ? 'disabled' : ''}>${s.icon} ${s.short}</button>`).join('');
    const worms = life?.inv?.worms ?? 0;
    const lockedB = (k) => !!(skills && BAITS[k].gate && !skills.gateOpen(BAITS[k].gate));
    el.baits.innerHTML = '<span class="lbl">bait</span>' + Object.entries(BAITS).map(([k, b]) => `<button data-bait="${k}" title="${lockedB(k) ? `unlocks at fishing level ${skills.gateLevel(b.gate)}` : b.pred ? 'predators: cast into a splash zone, then reel at a steady pace' : 'peaceful fish: keep the bait still and wait'}" class="${G.bait === k ? 'on' : ''}" ${(k === 'worm' && !worms) || lockedB(k) ? 'disabled' : ''}>${lockedB(k) ? '🔒' : b.icon} ${lockedB(k) ? `<span class="bn">lvl ${skills.gateLevel(b.gate)}</span>` : b.name}${k === 'worm' ? ` ×${worms}` : ''}</button>`).join('');
  }
  el.stations.addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b && !b.disabled && G.phase === 'idle') goStation(b.dataset.st); });
  el.baits.addEventListener('click', (e) => { const b = e.target.closest('[data-bait]'); if (b && !b.disabled && G.phase === 'idle') { G.bait = b.dataset.bait; G.pickedBait = true; renderChips(); sfx('click'); hint(baitHint()); } });
  $('fgExit').addEventListener('click', () => stop());
  $('fgJournal').addEventListener('click', () => toggleJournal());
  $('fgCtl').addEventListener('click', () => openChooser());
  $('fgShop').addEventListener('click', () => toggleShop());
  const baitHint = () => (BAITS[G.bait].pred ? `${BAITS[G.bait].icon} ${BAITS[G.bait].name} = predators: hold anywhere to charge, let go to throw into a splash zone, then reel at a steady pace` : `${BAITS[G.bait].icon} ${BAITS[G.bait].name} = peaceful fish: hold anywhere to charge, let go to throw, then keep still`);
  const aimHint = () => coarse ? '🎯 yellow ring = where it lands · drag to aim · hold to charge, let go to throw' : '🎯 yellow ring = where it lands · right-drag to aim · hold left-click (or Space) to charge, let go to throw';


  // ── controls ──
  const reelPressed = () => { // a fresh press of "reel": lands the fish when the prompt is up
    if (G.phase === 'fight' && G.fight?.canLand) tryLand();
  };
  // the big action button: cast (hold) / hook / reel (hold) / land
  el.act.addEventListener('pointerdown', (e) => { e.preventDefault(); el.act.setPointerCapture?.(e.pointerId);
    if (G.phase === 'idle') { G.phase = 'charge'; G.chargeAt = performance.now(); G.power = 0; return; }
    if (G.phase === 'bite') return setHook(e);
    if (G.phase === 'wait') return fidget(0.7, 'tapped');
    if (G.phase === 'retrieve' || G.phase === 'fight') { input.btnReel = true; el.act.classList.add('held'); reelPressed(); } });
  const actUp = (e) => { e?.preventDefault?.(); input.btnReel = false; el.act.classList.remove('held'); if (G.phase === 'charge') release(); };
  el.act.addEventListener('pointerup', actUp); el.act.addEventListener('pointercancel', actUp); el.act.addEventListener('contextmenu', (e) => e.preventDefault());
  const holdBtn = (b, key, onDown) => { const on = (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture?.(e.pointerId); input[key] = true; b.classList.add('held'); onDown?.(); }; const off = (e) => { e.preventDefault(); input[key] = false; b.classList.remove('held'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', (e) => e.preventDefault()); };
  holdBtn(el.reelBtn, 'btnReel', reelPressed); holdBtn(el.bL, 'btnL'); holdBtn(el.bR, 'btnR');
  el.land.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); tryLand(); });

  // canvas: idle = hold left / one-finger hold to charge a cast (drag first aims). fight = mouse-move or finger-drag steers, hold left / REEL to reel
  const rodPhase = () => G.phase === 'wait' || G.phase === 'retrieve' || G.phase === 'fight';
  const hudOpen = () => !!(G.paused || G.card || el.j.innerHTML || el.choose.innerHTML || el.shop.innerHTML);
  const _sph = new THREE.Spherical(), _off = new THREE.Vector3();
  function orbitBy(dx, dy) {
    _off.copy(camera.position).sub(controls.target); _sph.setFromVector3(_off);
    _sph.theta -= dx * 0.006; _sph.phi = THREE.MathUtils.clamp(_sph.phi + dy * 0.005, 0.16, Math.PI * 0.48);
    _sph.radius = THREE.MathUtils.clamp(_sph.radius, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(_off.setFromSpherical(_sph)); controls.update();
  }
  function beginHold(e) { input.hold = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, t: performance.now(), aiming: false }; try { dom.setPointerCapture?.(e.pointerId); } catch { /* ok */ } }
  function endHold(e) {
    const h = input.hold; if (!h || (e && e.pointerId != null && e.pointerId !== h.id && e.pointerType !== 'mouse')) return;
    if (G.phase === 'charge' && !h.fromBtn && !h.aiming) release();
    input.hold = null;
  }
  function onHoldMove(e) {
    const h = input.hold; if (!h || (e.pointerId != null && e.pointerId !== h.id)) return false;
    if (G.phase !== 'idle' && G.phase !== 'charge') return false;
    const dx = e.clientX - h.ox, dy = e.clientY - h.oy;
    if (G.phase === 'idle' && !h.aiming && Math.hypot(dx, dy) > AIM_PX) h.aiming = true;
    if (h.aiming && G.phase === 'idle') {
      const mx = (e.movementX && Math.abs(e.movementX) < 80 ? e.movementX : e.clientX - h.x);
      const my = (e.movementY && Math.abs(e.movementY) < 80 ? e.movementY : e.clientY - h.y);
      orbitBy(mx, my); h.x = e.clientX; h.y = e.clientY;
    }
    return true;
  }
  dom.addEventListener('pointerdown', (e) => { if (!G.on || hudOpen()) return;
    if (G.phase === 'bite') { setHook(e); return; }
    if (G.phase === 'idle') {
      if (e.pointerType === 'mouse' && e.button !== 0) return; // right/middle: OrbitControls aims
      beginHold(e); return;
    }
    if (!rodPhase()) return;
    if (e.pointerType === 'mouse') { if (e.button === 0) { input.mReel = true; reelPressed(); if (G.phase === 'wait') fidget(0.7, 'clicked'); } lastMX = e.clientX; }
    else { input.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, s0: G.steerT }; } });
  const onMove = (e) => {
    if (!G.on) { lastMX = e.clientX; return; }
    if (onHoldMove(e)) return;
    if (!rodPhase()) { lastMX = e.clientX; return; }
    if (e.pointerType === 'mouse') { if (scheme !== 'mouse' && G.phase === 'fight') { lastMX = e.clientX; return; }
      const dx = document.pointerLockElement === dom ? e.movementX : (lastMX == null ? 0 : e.clientX - lastMX); lastMX = e.clientX;
      if (scheme === 'mouse') G.steerT = THREE.MathUtils.clamp(G.steerT + dx * (innerWidth < 700 ? 0.008 : 0.0045), -1, 1); return; }
    if (input.drag && e.pointerId === input.drag.id) G.steerT = THREE.MathUtils.clamp(input.drag.s0 + (e.clientX - input.drag.x) / (innerWidth * 0.32), -1, 1); };
  addEventListener('pointermove', onMove); dom.addEventListener('pointermove', onMove);
  dom.addEventListener('touchmove', (e) => { if (!G.on || !input.hold || (G.phase !== 'idle' && G.phase !== 'charge')) return; const t = e.touches[0]; if (!t) return; e.preventDefault(); onHoldMove({ pointerId: input.hold.id, clientX: t.clientX, clientY: t.clientY, movementX: 0, movementY: 0 }); }, { passive: false });

  const ptrEnd = (e) => { if (e.pointerType === 'mouse' && e.button === 0) input.mReel = false; if (input.drag && e.pointerId === input.drag.id) input.drag = null; endHold(e); };
  addEventListener('pointerup', ptrEnd); addEventListener('pointercancel', ptrEnd);
  dom.addEventListener('contextmenu', (e) => { if (G.on) e.preventDefault(); });
  const typing = (e) => /input|textarea|select/i.test(e.target?.tagName || '') || e.target?.isContentEditable;
  addEventListener('keydown', (e) => { if (!G.on || typing(e)) return; const k = e.key.toLowerCase();
    if (k === 'escape') { if (G.card || el.choose.innerHTML) return; if (el.j.innerHTML) return toggleJournal(false); if (el.shop.innerHTML) return toggleShop(false); return stop(); }
    if (el.choose.innerHTML) { if (k === '1' || k === '2' || k === '3' || k === '4') pickScheme(['mouse', 'keys', 'touch', 'buttons'][+k - 1]); return; }
    if (k === 'j') return toggleJournal();
    if (G.phase === 'idle' && /^[1-5]$/.test(k)) { const b = Object.keys(BAITS)[+k - 1]; if (b && (b !== 'worm' || life?.inv?.worms) && !(skills && BAITS[b].gate && !skills.gateOpen(BAITS[b].gate))) { G.bait = b; G.pickedBait = true; renderChips(); hint(baitHint()); } return; }
    if (k === 'a' || k === 'arrowleft') { if (!input.a && G.phase === 'wait') fidget(0.5, 'rod'); input.a = true; e.preventDefault(); }
    if (k === 'd' || k === 'arrowright') { if (!input.d && G.phase === 'wait') fidget(0.5, 'rod'); input.d = true; e.preventDefault(); }
    if (k === ' ' || k === 's' || k === 'arrowdown' || k === 'enter' || k === 'e') { e.preventDefault(); if (e.repeat) return;
      if (G.card) return keepOrRelease(G.card.keep);
      if (G.phase === 'idle' && (k === ' ' || k === 'enter')) { G.phase = 'charge'; G.chargeAt = performance.now(); return; }
      if (G.phase === 'bite') return setHook(e);
      if (G.phase === 'wait') return fidget(0.7, 'reel');
      if (G.phase === 'retrieve' || G.phase === 'fight') { input.keyReel = true; reelPressed(); } } });
  addEventListener('keyup', (e) => { if (!G.on) return; const k = e.key.toLowerCase();
    if (k === 'a' || k === 'arrowleft') input.a = false;
    if (k === 'd' || k === 'arrowright') input.d = false;
    if (k === ' ' || k === 's' || k === 'arrowdown' || k === 'enter' || k === 'e') { input.keyReel = false; if (G.phase === 'charge') release(); } });

  function openChooser(thenFight) {
    const rec = coarse ? 'touch' : 'mouse';
    const opt = (k, t, s, n) => `<button data-sch="${k}" class="${(scheme || rec) === k ? 'rec' : ''}">${t}<small>${s}</small></button>`;
    el.choose.innerHTML = `<div class="chooser"><h3>🎣 how do you steer the rod?</h3><p>pull the rod AGAINST the fish, and reel while you steer. you can change this any time with 🎮.</p>
      ${opt('mouse', '🖱️ mouse', 'move the mouse left/right to swing the rod · hold left button to reel', 1)}
      ${opt('keys', '⌨️ keyboard', 'A / D swing the rod · hold Space or S to reel', 2)}
      ${opt('touch', '👆 touch drag', 'drag left/right anywhere to swing the rod · hold REEL with your other thumb', 3)}
      ${opt('buttons', '🔘 buttons (fallback)', 'hold ◀ / ▶ to swing the rod · hold REEL', 4)}</div>`;
    G.paused = true; G.afterChoose = thenFight ? 'fight' : null;
  }
  el.choose.addEventListener('click', (e) => { const b = e.target.closest('[data-sch]'); if (b) pickScheme(b.dataset.sch, e); });
  function pickScheme(k, e) {
    scheme = k; try { localStorage.setItem(SKEY, k); } catch { /* fine */ } el.choose.innerHTML = ''; G.paused = false; sfx('click');
    if (k === 'mouse' && G.phase === 'fight' && e && !coarse) dom.requestPointerLock?.()?.catch?.(() => {});
    layoutFight(); if (G.phase === 'fight') hint(fightHint());
  }
  const fightHint = () => ({ mouse: 'move the mouse AGAINST the fish · hold left button to reel', keys: 'A / D to pull AGAINST the fish · hold Space / S to reel', touch: 'drag AGAINST the fish · hold REEL to reel', buttons: 'hold ◀ / ▶ AGAINST the fish · hold REEL' }[scheme] || 'pull against the fish, reel while you steer');
  function layoutFight() { const on = G.phase === 'fight'; el.bar.hidden = !on; el.btnsR.hidden = !on || scheme === 'mouse' || scheme === 'keys'; el.bR.hidden = scheme !== 'buttons'; el.btnsL.hidden = !on || scheme !== 'buttons'; el.castWrap.hidden = on; hud.classList.toggle('fighting', on); }

  // ── helpers ──
  const M = () => mochi.root.position;
  const _v = new THREE.Vector3(), _f = new THREE.Vector3();
  const tip = () => { if (rod) { rodRoot.updateWorldMatrix(true, true); return tipObj.getWorldPosition(new THREE.Vector3()); } return M().clone().add(new THREE.Vector3(0, 1.4, 0)); };
  const outYaw = () => { const [ox, oz] = STATIONS[G.station].out(); return Math.atan2(ox, oz); };
  function aimYaw() { camera.getWorldDirection(_f); const cy = Math.atan2(_f.x, _f.z), o = outYaw(); let d = Math.atan2(Math.sin(cy - o), Math.cos(cy - o)); d = THREE.MathUtils.clamp(d, -1.25, 1.25); return o + d; }
  const castDist = (p) => (2.6 + p * 10) * (1 + Math.min(0.3, skills?.perk('cast') || 0));
  const focus = (p, o) => new THREE.Vector3(p.x + Math.sin(o) * 3.2, WATER_Y + 0.9, p.z + Math.cos(o) * 3.2);
  function landing(p) { if (G.station === 'ice') return new THREE.Vector3(ICE.hx, WATER_Y + 0.03, ICE.hz); const y = G.aimYaw, d = castDist(p), m = M(); return new THREE.Vector3(m.x + Math.sin(y) * d, WATER_Y + 0.03, m.z + Math.cos(y) * d); }
  function nearestSpot(x, z) { let best = null, bd = 1e9; for (const s of spots) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } } return best ? { s: best, d: bd } : null; }
  function drawLine(a, b, sag) { const p = lineGeo.attributes.position; for (let i = 0; i < LN; i++) { const u = i / (LN - 1); p.setXYZ(i, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * sag, a.z + (b.z - a.z) * u); } p.needsUpdate = true; line.visible = true; }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function screenRight() { camera.getWorldDirection(_f); const rx = -_f.z, rz = _f.x, l = Math.hypot(rx, rz) || 1; return [rx / l, rz / l]; }

  function rollCatch(sweet, spot, predator) {
    const bait = BAITS[G.bait].m; const iceOn = G.station === 'ice'; const lured = bonus.lure() > 0; const pool = iceOn ? SPECIES.filter((k) => ICE_FISH.includes(k)) : SPECIES.filter((k) => !!PREDATOR[k] === !!predator);
    const w = pool.map((k) => { let v = FISH[k].w * (bait[k] ?? 1); if (spot) v *= spot.hab.fish.includes(k) ? 3 : 0.25; if (sweet) v *= 1 + 0.9 * (RARITY[k] - 1); if (lured) v *= 1 + 0.3 * (RARITY[k] - 1); return v; });
    let r = Math.random() * w.reduce((a, b) => a + b, 0), k = pool[0]; for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) { k = pool[i]; break; } }
    const f = FISH[k]; const u = Math.pow(Math.random(), (sweet ? 0.55 : 1.1) * (lured ? 0.82 : 1)); const inches = Math.round((f.inch[0] + u * (f.inch[1] - f.inch[0])) * 2) / 2;
    return { species: k, inches, frac: u, rarity: RARITY[k], predator: !!PREDATOR[k], weight: fishWeight(k, inches), lured, ice: iceOn };
  }

  // ── stations ──
  function goStation(k) {
    if (k === 'boat' && !C()) k = 'dock';
    if (G.station === 'boat' && k !== 'boat') parkBoat();
    G.station = k; G.y = null; resetLine();
    if (k === 'boat') { const b = C().boatState; Object.assign(b, { x: boatAnchor.x, z: boatAnchor.z, yaw: Math.atan2(boatAnchor.ox, boatAnchor.oz) + Math.PI / 2, row: 0 }); }
    const p = STATIONS[k].pos(); M().x = p.x; M().z = p.z; mochi.hop?.(0.5);
    const o = outYaw(); G.aimYaw = o;
    const f = new THREE.Vector3(Math.sin(o), 0, Math.cos(o)); const py = k === 'boat' ? WATER_Y + 0.3 : k === 'ice' ? ICE.top + 0.6 : topH(p.x, p.z); const tall = innerHeight > innerWidth;
    controls.target.copy(focus(p, o));
    camera.position.set(p.x, py, p.z).addScaledVector(f, tall ? -5.6 : -4.4).add(new THREE.Vector3(-f.z * 1.3, tall ? 4.4 : 3.1, f.x * 1.3)); controls.update();
    renderChips(); G.phase = 'idle'; hint(aimHint() + ' · ' + baitHint()); placeLevels(); requestAnimationFrame(placeLevels);
  }
  function parkBoat() { const c = C(); if (!c) return; Object.assign(c.boatState, { x: c.moor.x, z: c.moor.z, yaw: c.yawOut, row: 0 }); }
  function hideFish() { fishHalo.visible = false; if (fishVis) fishVis.visible = false; fishArrow.hidden = true; for (const r of wake) { r.visible = false; r.userData.t = 9; } }
  function resetLine() {
    hud.classList.remove('fighting', 'busy'); if (mochi.pose) mochi.pose.sway = 0; bob.visible = false; line.visible = false; aim.visible = false; hideFish();
    G.cast = null; G.fish = null; G.fight = null; G.ret = null; G.steerT = 0; G.scare = 0; G.paused = false;
    el.pow.style.width = '0%'; el.powWrap.classList.remove('pace'); el.band.hidden = true; act('hold to<br>CAST'); el.castWrap.hidden = false; el.bar.hidden = true; el.btnsR.hidden = true; el.btnsL.hidden = true; el.land.hidden = true; el.warn.hidden = true;
    Object.assign(input, { a: false, d: false, keyReel: false, mReel: false, btnReel: false, btnL: false, btnR: false, drag: null, hold: null, reelOn: false });
    line.material.color.set(0xf6f2e6); controls.enabled = true; if (document.pointerLockElement === dom) document.exitPointerLock?.();
  }
  /* self-light the hooked fish so it stays colourful at night. whitefish/sucker/brook get their 3D model loaded a moment later (wildmodels), so this runs every frame and only touches meshes it hasn't seen */
  function litFish(root) { root.traverse((o) => { if (!o.isMesh || o.name === 'fish-rim' || !o.material || o.material.userData?.fgLit) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    const out = ms.map((m) => { if (!m.isMeshStandardMaterial) return m; const c = m.clone(); c.userData = { ...c.userData, fgLit: true }; if (c.map) { c.emissiveMap = c.map; c.emissive = new THREE.Color(0xffffff); c.emissiveIntensity = 1.1; } else { c.emissive = c.color.clone().multiplyScalar(0.9); c.emissiveIntensity = 1; } return c; }); o.material = Array.isArray(o.material) ? out : out[0]; }); }
  function ensureFish(k, inches) {
    if (fishVisKey !== k) {
      if (fishVis) scene.remove(fishVis);
      fishVis = fishMesh(k); fishVisKey = k;
      // keep the real species paint from fishMesh (rainbow band, spots, slash…). a thin dark rim + a tiny pin above help it read at range, without a giant halo
      const body = fishVis.children.find((o) => o.isMesh);
      if (body) { const rim = new THREE.Mesh(body.geometry, new THREE.MeshBasicMaterial({ color: 0xcfe9ff, side: THREE.BackSide, toneMapped: false })); rim.scale.setScalar(1.1); rim.name = 'fish-rim'; body.add(rim); }
      const pin = new THREE.Group(); pin.name = 'fish-loc';
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 5), new THREE.MeshBasicMaterial({ color: 0xf4efe6 })); stem.position.y = 0.42; pin.add(stem);
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe8463c, toneMapped: false })); bead.position.y = 0.58; pin.add(bead);
      fishVis.add(pin);
      scene.add(fishVis);
    }
    fishVis.scale.setScalar((0.85 + inches * 0.04) * 1.55); litFish(fishVis); fishVis.visible = true; return fishVis;
  }

  // ── cast → peaceful wait or predator retrieve ──
  function release() {
    const p = G.fixedPow ?? Math.min(1, (performance.now() - G.chargeAt) / 1000 / POWER_T); G.power = p; const to = landing(p);
    if (!isWater(to.x, to.z)) { G.phase = 'idle'; say(pick(['that is grass. the fish are not in the grass', 'plonk. landed on the shore', 'aim for the wet part']), 2); el.pow.style.width = '0%'; return; }
    if (G.bait === 'worm' && !(life?.inv?.worms > 0)) { G.bait = 'fly'; renderChips(); }
    const near = nearestSpot(to.x, to.z); const inSpot = near && near.d < near.s.r * 1.6 ? near.s : null; const sweet = !!(near && near.d < near.s.r);
    G.cast = { from: tip(), to, spot: inSpot, sweet, t: 0, dur: 0.45 + castDist(p) * 0.04, lure: !!BAITS[G.bait].pred }; G.phase = 'fly'; aim.visible = false; dotGroup.visible = false; bob.visible = !G.cast.lure; controls.enabled = false; hud.classList.add('busy'); sfx('hop'); mochi.flap?.(0.7);
    if (G.cast.lure) { bob.visible = true; bob.scale.setScalar(0.55); } else bob.scale.setScalar(1);
    act('…', 'still'); hint(sweet ? '✨ sweet spot! bigger + rarer fish here' : inSpot ? `${inSpot.hab.icon} ${inSpot.hab.name}` : 'open water… splash zones bite more');
  }
  function afterLanding() {
    const c = G.cast; ripple(c.to.x, c.to.z, 0.6); sfx('tink');
    if (c.lure) { // predator: retrieve at a steady pace
      G.phase = 'retrieve'; G.ret = { pos: c.to.clone(), v: 0, interest: 0, follow: 0, pred: null, msgT: 0 };
      el.powWrap.classList.add('pace'); el.band.hidden = false; el.band.style.left = '38%'; el.band.style.width = '30%';
      act('hold to<br>REEL', 'reel'); hint(c.spot ? 'reel at a STEADY pace (keep the marker in the green) · too fast and it can’t keep up, too still and it gets bored' : 'no splash zone here… predators hunt in the splash zones');
      return;
    }
    G.phase = 'wait'; const base = c.sweet ? 2.2 + Math.random() * 2.4 : c.spot ? 3 + Math.random() * 3.5 : 5 + Math.random() * 6;
    G.wait = base * (1 - Math.min(0.4, skills?.perk('bite') || 0)); G.nibbles = Math.floor(Math.random() * 3); G.nibT = 0; G.scare = 0; prevSteer = G.steer;
    act('🤫 keep<br>still', 'still'); hint('peaceful fish: keep the bait STILL · moving the rod or reeling scares them off');
  }
  function fidget(amount, why) { if (G.phase !== 'wait') return; G.scare += amount; if (why === 'tapped' || why === 'clicked' || why === 'reel') say(pick(['shh. not yet. wait for the dunk', 'still… still…', 'easy. let them come to you']), 1.6); }
  function spook() { G.spooks = (G.spooks || 0) + 1; const c = G.cast; ripple(c.to.x, c.to.z, 0.7); say(pick(['spooked them! keep the rod still', 'too much wiggling. they scattered', 'whoops. the fish noped out']), 2.2); G.wait = 4 + Math.random() * 4; G.nibbles = Math.floor(Math.random() * 2); G.scare = 0; buzz(30); hint('you moved too much and spooked them · keep still'); }
  function bite(predator) {
    G.phase = 'bite'; G.biteT = coarse ? 1.0 : 0.85; hookAt = performance.now(); G.fish = G.fish || rollCatch(G.cast.sweet, G.cast.spot, predator);
    act('HOOK!', 'hook'); hint('NOW! tap / click / Space to set the hook'); const p = G.ret ? G.ret.pos : G.cast.to; ripple(p.x, p.z, 0.8); buzz(80); sfx('clay');
  }
  function useBait() { G.wormUsed = false; if (G.bait === 'worm' && life?.inv?.worms > 0) { life.inv.worms--; G.wormUsed = true; renderChips(); onCatch(null); } }

  // ── the fight ──
  function setHook(e) {
    if (G.phase !== 'bite') return; useBait(); const f = G.fish, FT = FIGHT[f.species]; const size = 0.7 + 0.6 * f.frac;
    const at = G.ret ? G.ret.pos : G.cast.to; const d0 = Math.max(3, Math.hypot(at.x - M().x, at.z - M().z));
    G.cast.to = at.clone();
    const st = styleOf(f.species); const easy = !!(st.easy || f.inches < 8);
    G.fight = { sta: 1, heart: 1, ten: 20, dist: d0, max: d0 + 11, d: Math.random() < 0.5 ? -1 : 1, swT: 1.4 / st.flip, tired: false, tiredT: 0, staT: FT[0] * size * 1.5 * (easy ? 0.62 : 1), ag: FT[1] * st.flip, run: FT[2] * 0.7 * (0.8 + 0.4 * f.frac) * st.runMul, lat: 0, t: 0, bolt: 0, cycles: 0, canLand: false, q: 0, warnT: 0, st, easy };
    G.phase = 'fight'; G.steerT = 0; bob.visible = false; G.ret = null; el.powWrap.classList.remove('pace'); el.band.hidden = true;
    buzz(40); sfx('thunk'); mochi.flap?.(1); say(pick(['FISH ON!', 'got one! it’s pulling!', 'hooked! here we go']), 1.6);
    if (!scheme) scheme = coarse ? 'touch' : 'keys'; /* never interrupt the fight with a menu: a sensible default per device (not saved) · 🎮 controls changes it any time */
    layoutFight();
    hint(fightHint()); if (scheme === 'mouse' && e && e.pointerType === 'mouse') dom.requestPointerLock?.()?.catch?.(() => {});
  }
  function tryLand() {
    const F = G.fight; if (!F || !F.canLand) return;
    if (!F.tired && F.sta > 0.35) { F.bolt = 1.4; F.ten += 18; say('it’s still fighting! tire it out first', 1.8); hint('still too strong to land — tire it again'); return; }
    land();
  }
  function lose(why) { const msg = { miss: pick(['it stole the bait. rude', 'missed it! too slow', 'gone. the river keeps its secrets']), snap: pick(['SNAP. line broke. too much tension', 'snapped! ease off the reel when it pulls']), run: pick(['it ran off with all the line', 'too far! it got away']), bored: pick(['no takers. reel in and cast again', 'lure’s back. nobody followed it']) }[why];
    say(msg, 2.6); if (why === 'snap') { sfx('clang'); buzz(150); } G.phase = 'idle'; resetLine(); renderChips(); hint(msg + ' · cast again'); }
  function land() {
    const f = G.fish; G.phase = 'flyin'; G.flyT = 0; resetLineKeepFish(); hideFish();
    const m = fishMesh(f.species); m.scale.setScalar(0.25 + f.inches * 0.022); scene.add(m); G.flyMesh = m; G.flyFrom = fishVis ? fishVis.position.clone() : new THREE.Vector3(G.cast.to.x, WATER_Y, G.cast.to.z); sfx('spray'); mochi.flap?.(1);
  }
  function resetLineKeepFish() { const keep = { fish: G.fish, cast: G.cast, wormUsed: G.wormUsed }; resetLine(); Object.assign(G, keep); hud.classList.add('busy'); }
  function showCard() {
    const f = G.fish, F = FISH[f.species]; const j = journal[f.species] || { n: 0, best: 0, first: '' };
    const isNew = !j.n, pb = !isNew && f.inches > j.best; const trophy = f.frac > 0.85;
    j.n++; j.best = Math.max(j.best, f.inches); j.first ||= new Date().toLocaleDateString('en-CA'); journal[f.species] = j; saveJournal();
    G.phase = 'card'; G.card = { keep: !!F.keep }; line.visible = false;
    try { act('fish', { species: f.species, inches: f.inches, station: G.station, ice: !!f.ice, n: 1 }); if (f.lured && bonus.useLure()) toast('✨ spinner lure helped!<small>' + (bonus.lure() > 0 ? 'more lures left' : 'that was your last one') + '</small>'); } catch { /* extras are optional */ }
    if (held) mochi.hold.remove(held); held = G.flyMesh; G.flyMesh = null; if (held) { scene.remove(held); held.position.set(0, 0, 0); held.rotation.set(0, Math.PI / 2, 0.2); held.scale.setScalar(0.2 + f.inches * 0.016); rodRoot.visible = false; mochi.hold.add(held); }
    el.card.innerHTML = `<div class="card"><div class="fishpic">🐟</div><h3>${esc(F.name)}</h3><div class="st">${stars(RARITY[f.species])}</div><div class="big">${f.inches}<small style="font-size:16px"> in</small></div><div style="font-size:16px;margin-top:2px">${esc((f.weight || fishWeight(f.species, f.inches)).text)}</div>
      <div class="badges">${isNew ? '<span class="new">NEW species!</span>' : ''}${pb ? '<span class="pb">personal best!</span>' : ''}${trophy ? '<span>🏆 trophy size</span>' : ''}<span>${F.native ? '🌲 native' : 'non-native'}</span>${f.predator ? '<span>⚡ predator</span>' : ''}${G.cast?.sweet ? '<span>✨ sweet spot</span>' : ''}<span>${BAITS[G.bait].icon} ${BAITS[G.bait].name}</span></div>
      <p>${F.keep ? 'nice one. bucket or back to the Bitterroot?' : `<b>catch + release only</b><br>${esc(F.why)}`}</p>
      <div class="btns">${F.keep ? '<button id="fgKeep">🪣 keep</button>' : ''}<button id="fgRel">💧 release${F.keep ? '' : ' gently'}</button></div></div>`;
    el.card.querySelector('#fgKeep')?.addEventListener('click', () => keepOrRelease(true));
    el.card.querySelector('#fgRel').addEventListener('click', () => keepOrRelease(false));
    el.castWrap.hidden = true; hint(''); say(`${F.name}! ${f.inches} in ${isNew ? '— new one for the journal!' : ''}`, 3); sfx('ping');
    try { skills?.grantCatch({ species: f.species, inches: f.inches, frac: f.frac, player: true, sweet: !!G.cast?.sweet }, { user: true }); } catch (e) { console.warn('skills', e); }
  }
  function keepOrRelease(keep) {
    if (!G.card) return; const f = G.fish, F = FISH[f.species]; keep = keep && F.keep;
    life?.fishLog?.push({ species: F.name, inches: f.inches, kept: keep, at: G.station, date: new Date().toLocaleDateString('en-CA'), player: true });
    if (keep) { life.inv.fish[f.species] = (life.inv.fish[f.species] || 0) + 1; say('into the bucket 🪣', 1.6); }
    else { const b = G.cast?.to || M(); ripple(b.x, b.z, 0.6); say(F.keep ? 'back you go. swim strong' : pick(['released gently. go be a legend', 'back home, buddy. respect']), 2); }
    onCatch({ species: f.species, inches: f.inches, kept: keep, keepable: !!F.keep, wormUsed: !!G.wormUsed });
    if (held) { mochi.hold.remove(held); held = null; } rodRoot.visible = true;
    G.card = null; el.card.innerHTML = ''; G.phase = 'idle'; resetLine(); renderChips(); hint('cast again · try other spots + baits to fill the journal');
  }
  function toggleJournal(force) {
    const open = force ?? !el.j.innerHTML; if (!open) { el.j.innerHTML = ''; return; }
    const got = SPECIES.filter((k) => journal[k]?.n).length;
    el.j.innerHTML = `<div class="journal"><h3>📖 Bitterroot fish journal · ${got}/${SPECIES.length}</h3>${SPECIES.map((k) => { const j = journal[k], F = FISH[k]; const hab = Object.values(HABITATS).filter((h) => h.fish.includes(k)).map((h) => h.name).join(', ');
      const how = PREDATOR[k] ? '⚡ predator · spinner, steady retrieve' : 'peaceful · worm or fly, keep still';
      return j?.n ? `<div class="jr"><div><b style="text-transform:capitalize">${esc(F.name)}</b> <span class="s">${stars(RARITY[k])}</span><br><small>${j.n} caught · best ${j.best} in${F.keep ? '' : ' · catch + release'} · ${how}</small></div><div>🐟</div></div>`
        : `<div class="jr unk"><div><b>???</b> <span class="s">${stars(RARITY[k])}</span><br><small>try: ${esc(hab)} · ${how}</small></div><div>❔</div></div>`; }).join('')}<div style="text-align:center;margin-top:10px"><button id="fgJClose">close</button></div></div>`;
    el.j.querySelector('#fgJClose').addEventListener('click', () => toggleJournal(false));
  }
  function toggleShop(force) {
    const open = force ?? !el.shop.innerHTML; if (!open) { el.shop.innerHTML = ''; return; }
    const row = (kind) => {
      const t = gear[kind], next = t + 1, cost = GEAR_COST[kind][next - 1];
      const now = `<b>${GEAR_NAME[kind][t - 1]}</b> · tier ${t}/3<br><span class="muted">${kind === 'line' ? `tension builds ${Math.round(100 / lineK())}% as fast` : `retrieve ${Math.round(reelK() * 100)}% speed`}</span>`;
      const gate = next <= 3 ? GEAR_GATE[kind][next - 1] : null; const locked = !!(skills && gate && !skills.gateOpen(gate));
      const btn = next > 3 ? '<span class="muted">maxed</span>' : locked ? `<button disabled>🔒 fishing lvl ${skills.gateLevel(gate)} · ${GEAR_NAME[kind][next - 1]}</button>` : `<button data-up="${kind}" ${capsN() < cost ? 'disabled' : ''}>🧢 ${cost} · ${GEAR_NAME[kind][next - 1]}</button>`;
      return `<div class="row"><div>${now}</div><div>${btn}</div></div>`;
    };
    el.shop.innerHTML = `<div class="card shop"><h3>🧵 fishing gear</h3><p class="muted" style="text-align:center;margin:0 0 8px">paid with Mochi's bottle caps · you have 🧢 ${capsN()}</p>${row('line')}${row('reel')}<div style="text-align:center;margin-top:10px"><button id="fgShopX">close</button></div></div>`;
    el.shop.querySelector('#fgShopX').addEventListener('click', () => toggleShop(false));
    el.shop.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => buyGear(b.dataset.up)));
  }
  function buyGear(kind) {
    const next = gear[kind] + 1; if (next > 3) return;
    { const gate = GEAR_GATE[kind][next - 1]; if (skills && gate && !skills.gateOpen(gate)) { say(`needs fishing level ${skills.gateLevel(gate)}`, 2); return; } }
    const cost = GEAR_COST[kind][next - 1]; if (capsN() < cost) { say(`need 🧢 ${cost}. you have ${capsN()}`, 2); return; }
    life.inv.caps -= cost; gear[kind] = next; saveGear(); sfx('ping'); say(`new ${GEAR_NAME[kind][next - 1]}! 🧢 −${cost}`, 2);
    onCatch?.({ gear: true, item: kind + next, cost }); toggleShop(true);
  }

  // ── enter / exit ──
  function start(station) {
    if (G.on || document.body.classList.contains('chopping') || document.body.classList.contains('mining')) return; hideWalkup(); setDecor(false); G.on = true; document.body.classList.add('fishing'); hud.hidden = false; spotGroup.visible = true; btn?.classList.add('on');
    try { if (life?.current) life.cancel(); } catch { /* keep going */ }
    saved = { pos: camera.position.clone(), tgt: controls.target.clone(), min: controls.minDistance, max: controls.maxDistance, maxP: controls.maxPolarAngle, auto: controls.autoRotate, pan: controls.enablePan, mb: { ...controls.mouseButtons }, touches: { ...controls.touches } };
    controls.minDistance = 2.2; controls.maxDistance = 16; controls.maxPolarAngle = Math.PI * 0.49; controls.autoRotate = false; controls.enablePan = false; controls.enabled = true;
    controls.mouseButtons.LEFT = -1; controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE; controls.touches.ONE = -1; // left/one-finger = hold-to-cast; right-drag (or a one-finger drag, handled here) aims
    if (C()) boatSaved = { ...C().boatState };
    rod = rodRoot; rodRoot.visible = true; rodRoot.position.set(0, 0, 0); mochi.hold.add(rodRoot); G.steer = G.steerT = 0;
    if (G.bait === 'fly' && life?.inv?.worms > 0 && !G.pickedBait) G.bait = 'worm';
    onEnter(); goStation(STATIONS[station] ? station : G.station);
  }
  function stop() {
    if (!G.on) return; if (G.flyMesh) { scene.remove(G.flyMesh); G.flyMesh = null; } if (held) { mochi.hold.remove(held); held = null; } mochi.hold.remove(rodRoot); rod = null;
    if (G.station === 'boat') { parkBoat(); const c = C(); if (c) { M().x = c.boardPt.x; M().z = c.boardPt.z; } }
    resetLine(); setDecor(true); aim.visible = false; dotGroup.visible = false; G.on = false; placeLevels(); G.phase = 'off'; G.card = null; G.y = null; el.card.innerHTML = ''; el.j.innerHTML = ''; el.choose.innerHTML = ''; el.shop.innerHTML = ''; hud.hidden = true; spotGroup.visible = false; tagEls.forEach((t) => { t.hidden = true; }); document.body.classList.remove('fishing'); btn?.classList.remove('on');
    if (saved) { controls.minDistance = saved.min; controls.maxDistance = saved.max; controls.maxPolarAngle = saved.maxP; controls.enablePan = saved.pan; if (saved.mb) Object.assign(controls.mouseButtons, saved.mb); if (saved.touches) Object.assign(controls.touches, saved.touches); camera.position.copy(saved.pos); controls.target.copy(saved.tgt); controls.update(); }
    onExit();
  }
  let btn = null; { const tools = document.getElementById('tools'); if (tools) { btn = document.createElement('button'); btn.id = 'fishBtn'; btn.title = 'play the fishing game'; btn.innerHTML = '🎣<span class="fl"> fish</span>'; btn.setAttribute('aria-label', 'fishing game'); btn.addEventListener('click', (e) => { e.currentTarget.blur(); G.on ? stop() : start(); }); tools.insertBefore(btn, tools.firstChild); } }

  /* walk-up prompt: shown in walk mode near a station. own element so it stays visible when body.touchwalk hides #tools. E is left for Mochi's interactNear (ambiguous at the dock) */
  const walkBtn = document.createElement('button');
  walkBtn.id = 'fishWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true;
  walkBtn.innerHTML = `<span class="wt">🎣 fish here?</span><small>${coarse ? 'tap to start fishing' : 'click or press F to start fishing'}</small>`;
  walkBtn.setAttribute('aria-label', 'start fishing here');
  (document.getElementById('app') || document.body).appendChild(walkBtn);
  let walkStation = null;
  const hideWalkup = () => { walkStation = null; walkBtn.hidden = true; };
  walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); if (walkStation && !G.on) start(walkStation); });
  function stationNear() {
    if (!walk?.on || G.on) return null;
    const p = walk.pos || camera.position; const x = p.x, z = p.z;
    let best = null, bd = 4.5;
    for (const [k, st] of Object.entries(STATIONS)) {
      if (st.ok && !st.ok()) continue;
      const sp = st.pos(); let d = Math.hypot(sp.x - x, sp.z - z);
      if (k === 'dock' && onDock(x, z)) d = Math.min(d, 1.15);
      if (k === 'perch' && onFish2(x, z)) d = Math.min(d, 1.15);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  let walkWas = null;
  function updateWalkup() {
    if (!walk?.on || G.on) { hideWalkup(); walkWas = null; return; }
    const k = stationNear();
    walkStation = k;
    walkBtn.hidden = !k;
    if (k) {
      walkBtn.setAttribute('aria-label', `start fishing from the ${STATIONS[k].name}`);
      /* first moment the prompt appears: if the player is staring at the sky, tip the view down to the water so the spot is obvious */
      if (walkWas !== k && walk.pitch > -0.1) walk.pitch = -0.2;
    }
    walkWas = k;
  }
  addEventListener('keydown', (e) => { if (G.on || !walkStation || e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return; if (e.key === 'f' || e.key === 'F') { e.preventDefault(); start(walkStation); } });

  // ── per-frame ──
  const _p = new THREE.Vector3();
  function update(dt, t) {
    if (!G.on) { updateWalkup(); return; }
    hideWalkup();
    dt = Math.min(dt, 0.1);
    const m = M();
    if (G.station === 'boat' && C()) { const s = STATIONS.boat.pos(); m.x = s.x; m.z = s.z; G.y = C().boat.position.y + 0.05; } else G.y = G.station === 'ice' ? ICE.top + 0.3 : null; /* on the upturned bucket */
    if (input.hold && !input.hold.aiming && G.phase === 'idle' && !hudOpen() && performance.now() - input.hold.t >= CAST_HOLD_MS) { G.phase = 'charge'; G.chargeAt = performance.now(); G.power = 0; G.aimYaw = aimYaw(); }
    if (G.phase === 'idle') G.aimYaw = aimYaw();

    controls.target.lerp(focus(m, outYaw()), Math.min(1, dt * 4));
    // steering: keys / fallback buttons drive the target; mouse + drag set it directly. the rod eases toward it
    input.reelOn = input.keyReel || input.mReel || input.btnReel;
    const kb = (input.d || input.btnR ? 1 : 0) - (input.a || input.btnL ? 1 : 0);
    if (kb) G.steerT = THREE.MathUtils.clamp(G.steerT + kb * dt * 5, -1, 1); else if (input.kbWas) G.steerT *= Math.max(0, 1 - dt * 6);
    input.kbWas = !!kb || (input.kbWas && Math.abs(G.steerT) > 0.02);
    G.steer += (G.steerT - G.steer) * Math.min(1, dt * 12);
    // spots
    for (const r of rings) { const u = (t * 0.45 + r.userData.ph) % 1; r.scale.setScalar(r.userData.s.r * (0.3 + u)); r.material.opacity = 0.55 * (1 - u); }
    for (const s of splash) { const d = s.userData; d.t += dt; if (d.t > 1.6) { d.t = 0; d.a = Math.random() * 6.28; } const k = d.t / 0.5; s.visible = k < 1; if (s.visible) s.position.set(d.s.x + Math.cos(d.a) * 0.6, WATER_Y + 0.05 + Math.sin(k * Math.PI) * 0.22, d.s.z + Math.sin(d.a) * 0.6); }
    const showTags = G.phase === 'idle' || G.phase === 'charge' || G.phase === 'retrieve';
    spots.forEach((s, i) => { const tg = tagEls[i]; const d = Math.hypot(s.x - m.x, s.z - m.z); if (d > 16 || !showTags) { tg.hidden = true; return; }
      _p.set(s.x, WATER_Y + 0.9, s.z).project(camera); if (_p.z > 1 || Math.abs(_p.x) > 1.1 || Math.abs(_p.y) > 1.1) { tg.hidden = true; return; }
      tg.hidden = false; const html = `<b>${s.hab.icon} ${s.hab.name}</b>${s.hab.fish.map((k) => (journal[k]?.n ? '✓ ' : '') + (PREDATOR[k] ? '⚡' : '') + FISH[k].name.replace('westslope ', '').replace('mountain ', '').replace('northern ', '').replace('largescale ', '').replace('slimy ', '')).join(' · ')}`;
      if (tg._h !== html) { tg.innerHTML = html; tg._h = html; } const hw = (tg.offsetWidth || 120) / 2 + 6; tg.style.left = `${THREE.MathUtils.clamp((_p.x * 0.5 + 0.5) * innerWidth, hw, innerWidth - hw)}px`; tg.style.top = `${(-_p.y * 0.5 + 0.5) * innerHeight}px`; });
    { const vis = []; spots.forEach((s, i) => { const tg = tagEls[i]; if (!tg.hidden) vis.push({ tg, x: parseFloat(tg.style.left) || 0, y: parseFloat(tg.style.top) || 0, w: tg.offsetWidth || 120, h: tg.offsetHeight || 34 }); });
      vis.sort((a, b) => a.y - b.y); for (let i = 1; i < vis.length; i++) for (let j = 0; j < i; j++) { const a = vis[i], b = vis[j]; if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 4 && a.y - b.y < a.h + 4) a.y = b.y + a.h + 6; } for (const v of vis) v.tg.style.top = `${v.y}px`; }
    for (const r of fxRings) { const d = r.userData; if (d.t > 1) { r.visible = false; continue; } d.t += dt * 1.2; r.scale.setScalar(0.2 + d.t * d.s * 1.6); r.material.opacity = 0.8 * (1 - d.t); }
    for (const r of wake) { const d = r.userData; if (d.t > 1) { r.visible = false; continue; } d.t += dt * 1.1; r.scale.setScalar(0.18 + d.t * d.s * 1.15); r.material.opacity = 0.7 * (1 - d.t); }

    poseRod(dt);
    updateTarget(t);
    const tp = tip();
    if (G.paused) { if (G.fight) drawLine(tp, fishVis?.visible ? fishVis.position : G.cast.to, 0.05); return; }
    if (G.phase === 'charge') { G.power = G.fixedPow ?? Math.min(1, (performance.now() - G.chargeAt) / 1000 / POWER_T); el.pow.style.width = `${(G.power * 100).toFixed(0)}%`; act(G.power >= 1 ? 'MAX!<br>let go' : 'let go to<br>throw'); }
    else if (G.phase === 'fly') { const c = G.cast; c.t += dt / c.dur; const u = Math.min(1, c.t); bob.position.set(c.from.x + (c.to.x - c.from.x) * u, c.from.y + (c.to.y - c.from.y) * u + Math.sin(u * Math.PI) * (1 + castDist(G.power) * 0.18), c.from.z + (c.to.z - c.from.z) * u); drawLine(tp, bob.position, 0.05); if (u >= 1) afterLanding(); }
    else if (G.phase === 'wait') waitStep(dt, t, tp);
    else if (G.phase === 'retrieve') retrieveStep(dt, t, tp);
    else if (G.phase === 'bite') { const c = G.cast, p = G.ret ? G.ret.pos : c.to; G.biteT -= dt; bob.position.set(p.x, WATER_Y - 0.12 - Math.abs(Math.sin(t * 18)) * 0.05, p.z); drawLine(tp, bob.position, 0.02); if (Math.random() < dt * 6) ripple(p.x, p.z, 0.5); if (G.biteT <= 0 && performance.now() - hookAt > (coarse ? 1000 : 850)) lose('miss'); }
    else if (G.phase === 'fight') fightStep(dt, t, tp);
    else if (G.phase === 'flyin') { G.flyT += dt / 0.9; const u = Math.min(1, G.flyT), a = G.flyFrom, b = tp; G.flyMesh.position.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * 1.4, a.z + (b.z - a.z) * u); G.flyMesh.rotation.set(Math.sin(u * 20) * 0.6, u * 6, 0); drawLine(tp, G.flyMesh.position, 0); if (u >= 1) showCard(); }
    G.face = G.cast && G.phase !== 'idle' && G.phase !== 'charge' ? Math.atan2(G.cast.to.x - m.x, G.cast.to.z - m.z) : G.aimYaw;
  }
  function waitStep(dt, t, tp) {
    const c = G.cast; G.wait -= dt; let y = WATER_Y + 0.03 + Math.sin(t * 2.2) * 0.012;
    // moving the rod drags the bait: scares peaceful fish
    const moved = Math.abs(G.steer - prevSteer); prevSteer = G.steer; G.scare += moved * 1.6 + (input.reelOn ? 0.9 * dt : 0); G.scare = Math.max(0, G.scare - dt * 0.18);
    if (G.scare >= 1) return spook();
    const dx = G.steer * 0.5; const [rx, rz] = screenRight();
    if (G.nibbles > 0 && G.wait < G.nibbles * 1.2 + 0.4) { G.nibT += dt; const k = G.nibT / 0.35; y -= Math.sin(Math.min(1, k) * Math.PI) * 0.035; if (k >= 1.6) { G.nibbles--; G.nibT = 0; ripple(c.to.x, c.to.z, 0.25); } }
    bob.position.set(c.to.x + rx * dx, y, c.to.z + rz * dx); drawLine(tp, bob.position, 0.25);
    el.pow.style.width = `${Math.min(100, G.scare * 100).toFixed(0)}%`; el.pow.style.background = G.scare > 0.6 ? '#ff6a3a' : '#c8b88a';
    act(G.scare > 0.6 ? '😬 too<br>much!' : '🤫 keep<br>still', 'still');
    if (G.wait <= 0) bite(false);
  }
  function retrieveStep(dt, t, tp) {
    const R = G.ret, c = G.cast, m = M();
    R.v = THREE.MathUtils.clamp(R.v + (input.reelOn ? 0.9 : -1.2) * dt, 0, 1);
    const speed = R.v * 1.5; const dx = m.x - R.pos.x, dz = m.z - R.pos.z, L = Math.hypot(dx, dz) || 1;
    R.pos.x += (dx / L) * speed * dt; R.pos.z += (dz / L) * speed * dt; const [rx, rz] = screenRight(); R.pos.x += rx * G.steer * dt * 0.6; R.pos.z += rz * G.steer * dt * 0.6;
    bob.position.set(R.pos.x, WATER_Y + 0.02 + (R.v > 0.05 ? Math.sin(t * 20) * 0.01 : 0), R.pos.z); drawLine(tp, bob.position, 0.04);
    if (R.v > 0.1 && Math.random() < dt * 6 * R.v) ripple(R.pos.x, R.pos.z, 0.18);
    const near = nearestSpot(R.pos.x, R.pos.z); const inZone = near && near.d < near.s.r * 2.2 && near.s.hab.fish.some((k) => PREDATOR[k]);
    const steady = R.v >= 0.38 && R.v <= 0.68; const fast = R.v > 0.68;
    R.interest += (steady ? (inZone ? 0.34 : 0.1) : fast ? -0.22 : -0.14) * dt; R.interest = THREE.MathUtils.clamp(R.interest, 0, 1);
    el.pow.style.left = `${(R.v * 100).toFixed(0)}%`; el.pow.style.width = '';
    const cat = steady ? (inZone ? 2 : 1) : fast ? 3 : 0; R.msgT -= dt; if (R.msgT <= 0 || cat !== R.cat) { R.cat = cat; R.msgT = 0.4; hint(steady ? (inZone ? `✅ steady… something’s following (${Math.round(R.interest * 100)}%)` : 'steady, but no predators out here — retrieve through a splash zone') : fast ? '🐇 too fast — it can’t keep up' : '🐌 too still — it’s losing interest'); }
    // the predator visibly follows the lure once it's interested
    if (R.interest > 0.25) { if (!R.pred) { R.pred = rollCatch(c.sweet, near && near.d < near.s.r * 2.2 ? near.s : null, true); } const fv = ensureFish(R.pred.species, R.pred.inches); const back = 0.5 + (1 - R.interest) * 1.4;
      fv.position.set(R.pos.x - (dx / L) * back, WATER_Y + 0.03, R.pos.z - (dz / L) * back); fv.rotation.set(0, Math.atan2(dx, dz) + Math.sin(t * 12) * 0.2, 0); }
    else hideFish();
    if (R.interest >= 1) { G.fish = R.pred || rollCatch(c.sweet, null, true); hideFish(); return bite(true); }
    if (L < 1.6) return lose('bored');
  }
  function fightStep(dt, t, tp) {
    const F = G.fight, fish = G.fish, st = F.st || styleOf(fish.species); F.t += dt; const reel = input.reelOn;
    // q > 0: rod pulled AGAINST the fish's swim direction
    const q = -F.d * G.steer; F.q = q;
    const latMax = Math.min(5.8, 0.55 * F.dist + 1.3);
    if (!F.tired) {
      F.swT -= dt;
      if (st.jumpy && Math.random() < dt * 0.7) { F.d = -F.d; F.swT = 0.35 + Math.random() * 0.5; } // brown trout: sudden direction flips
      if (F.swT <= 0 || (Math.abs(F.lat) >= latMax && Math.sign(F.lat) === F.d)) { F.d = -F.d; F.swT = (0.9 + Math.random() * 1.7) / Math.max(0.4, F.ag); }
      F.sta -= 0.018 * dt; /* fish slowly wear out even when you're not perfect: no endless fights */ if (q > 0.15) F.sta -= (q / F.staT) * dt; else if (q < -0.15) F.sta = Math.min(1, F.sta + -q * 0.22 * dt); // holding the old side feeds it stamina back
      const endBolt = (F.dist < 5 ? 0.55 : 0.07) * F.heart * (1 + F.cycles) * (F.easy ? 0.3 : 1);
      if (F.bolt <= 0 && Math.random() < dt * endBolt) { F.bolt = (0.75 + Math.random() * 0.85) * st.boltLen; ripple(fishVis?.position.x ?? 0, fishVis?.position.z ?? 0, 1.1, 0xfff080); }
      const bolt = F.bolt > 0; if (bolt) F.bolt -= dt;
      F.dist += F.run * (bolt ? 2.6 * st.boltMul : 1) * (1 - 0.75 * Math.max(0, q)) * (0.4 + 0.6 * F.sta) * dt;
      F.lat += F.d * (2.3 + F.ag * 0.7) * (bolt ? 1.8 : 1) * dt;
      if (reel) { F.ten += ((st.heavy ? 40 : 30) + (bolt ? 32 : 0)) / lineK() * dt; F.dist -= 0.95 * reelK() * st.reelResist * dt; } else F.ten -= 40 * dt;
      if (q < -0.3) F.ten += 8 / lineK() * dt;
      if (F.dist > F.max * 0.82) F.ten += 30 / lineK() * dt;
      if (F.sta <= 0) { F.sta = 0; F.tired = true; F.tiredT = 2.2 + Math.random() * 1.6; F.cycles++; sfx('tink'); buzz(30); }
    } else {
      F.lat *= Math.max(0, 1 - dt * 0.8);
      if (reel) { F.dist -= 1.9 * reelK() * dt; F.ten += 4 / lineK() * dt; } else F.ten -= 40 * dt;
      F.tiredT -= dt;
      if (F.tiredT <= 0) { F.heart *= 0.62; F.sta = Math.min(1, 0.22 + F.heart * 0.6); F.tired = false; F.swT = 0.5; if (F.dist < 5 && Math.random() < 0.6) F.bolt = 1.1; say(pick(['it’s got a second wind!', 'it’s fighting again!', 'whoa, it bolted!']), 1.4); }
    }
    F.lat = THREE.MathUtils.clamp(F.lat, -latMax, latMax);
    F.ten = THREE.MathUtils.clamp(F.ten, 0, 100); F.dist = Math.max(0.8, F.dist);
    if (F.ten >= 100) return lose('snap');
    if (F.dist > F.max) return lose('run');
    F.canLand = F.dist <= 1.4 + Math.min(1.2, skills?.perk('net') || 0);
    // the fish, swimming left/right in the water
    const m = M(), c = G.cast; const dx = c.to.x - m.x, dz = c.to.z - m.z, L = Math.hypot(dx, dz) || 1; const [rx, rz] = screenRight();
    const k = F.dist / L; const fx = m.x + dx * k + rx * F.lat, fz = m.z + dz * k + rz * F.lat;
    const fv = ensureFish(fish.species, fish.inches); fishHalo.visible = true; fishHalo.position.set(fx, WATER_Y + 0.05, fz); fishHalo.scale.setScalar(0.85 + fish.inches * 0.04); fishHalo.scale.multiply(new THREE.Vector3(1.5, 1, 1)); const vx = F.tired ? -dx : rx * F.d, vz = F.tired ? -dz : rz * F.d;
    fv.position.set(fx, WATER_Y + (F.tired ? 0.1 : 0.17) + Math.sin(t * 9) * 0.02 + (F.bolt > 0 ? Math.max(0, Math.sin(F.t * 7)) * 0.35 : 0), fz); fv.rotation.set(0, Math.atan2(vx, vz) + Math.sin(t * (F.tired ? 4 : 16)) * (F.tired ? 0.1 : 0.32), F.tired ? 0.7 : 0.55 * F.d);
    wakeAcc += dt; if (wakeAcc > (F.tired ? 0.2 : 0.09)) { wakeAcc = 0; spawnWake(fx, fz, F.bolt > 0 ? 0.85 : 0.5); ripple(fx, fz, F.tired ? 0.28 : 0.45); }
    drawLine(tp, fv.position, Math.max(0, 0.22 - F.ten * 0.0022));
    line.material.color.setRGB(1, 1 - F.ten * 0.0065, 1 - F.ten * 0.0085);
    _p.set(fx, WATER_Y + 0.7, fz).project(camera); fishArrow.hidden = _p.z > 1; fishArrow.style.left = `${(_p.x * 0.5 + 0.5) * innerWidth}px`; fishArrow.style.top = `${(-_p.y * 0.5 + 0.5) * innerHeight}px`;
    const arr = F.tired ? '💤' : F.d < 0 ? '⬅️' : '➡️'; if (fishArrow._h !== arr) { fishArrow.textContent = arr; fishArrow._h = arr; }
    // HUD (bottom bar)
    el.sta.style.width = `${(F.sta * 100).toFixed(0)}%`; el.sta.style.background = F.tired ? '#9a9a9a' : F.sta < 0.3 ? '#ffb43a' : '#6bc46b'; el.staN.textContent = F.tired ? 'TIRED' : `${Math.round(F.sta * 100)}%`;
    el.ten.style.width = `${F.ten.toFixed(0)}%`; el.ten.style.background = F.ten > 75 ? '#ff4a3a' : F.ten > 50 ? '#ffb43a' : '#6bc46b'; el.tenN.textContent = `${Math.round(F.ten)}%`;
    el.dist.textContent = `📏 ${F.dist <= 0.85 ? '0.0' : (F.dist - 0.8).toFixed(1)} m${F.bolt > 0 ? ' · BOLTING!' : ''}`;
    el.gauge.style.left = `${50 + G.steer * 46}%`;
    const dir = F.tired ? '💤<small>tired — REEL now</small>' : F.d < 0 ? '⬅️🐟<small>swimming left → pull RIGHT</small>' : '🐟➡️<small>swimming right → pull LEFT</small>'; if (el.dir._h !== dir) { el.dir.innerHTML = dir; el.dir._h = dir; }
    const warn = F.ten > 75; el.warn.hidden = !warn; el.bar.classList.toggle('warn', warn); if (warn) { F.warnT -= dt; if (F.warnT <= 0) { F.warnT = 0.5; buzz(25); } }
    el.land.hidden = !F.canLand; if (scheme === 'touch' || scheme === 'buttons') { el.btnsR.hidden = F.canLand; el.btnsL.hidden = F.canLand || scheme !== 'buttons'; }
    if (!G.paused && F.t > 0.3) hint(F.canLand ? '🐟 it’s close — LAND IT!' : F.tired ? 'it’s tired — hold REEL to bring it in (before it gets its second wind)' : warn ? 'ease off the reel — let the tension drop' : fightHint());
  }

  const api = {
    get on() { return G.on; }, get phase() { return G.phase; }, get y() { return G.y; }, get face() { return G.face; }, get state() { return G; }, get scheme() { return scheme; }, get walkupOn() { return !walkBtn.hidden; }, spots, journal, start, stop, update, input, rodRoot, stations: STATIONS,
    debug: { bite: () => { if (G.phase === 'wait') G.wait = 0; }, fixPower: (p) => { G.fixedPow = p; }, setBait: (b) => { G.bait = b; G.pickedBait = true; renderChips(); }, setScheme: (s) => { scheme = s; }, gear, setGear: (g) => { Object.assign(gear, g); saveGear(); }, weight: fishWeight, stationNear, walkup: walkBtn },
  };
  return api;
}

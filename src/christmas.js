// 🎄 December / Christmas island decorations (Dec 2026). Active all of December, or ?christmas=1 (off with ?christmas=0).
// Lightweight: emissive MeshStandardMaterials + a few InstancedMeshes for bulbs/ornaments, only 3 warm PointLights.
import * as THREE from 'three';
import * as LAYOUT from './layout.js';

export function isChristmasSeason(params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')) {
  const q = params.get('christmas');
  if (q === '0') return false;
  if (q === '1') return true;
  let d = new Date(); const dq = params.get('date');
  if (dq && /^\d{4}-\d{2}-\d{2}$/.test(dq)) { const [y, m, dd] = dq.split('-').map(Number); d = new Date(y, m - 1, dd); }
  return d.getMonth() === 11;
}

const XMAS_TREE = { x: -7.5, z: -5.0 }; // central open clearing: ~6m clear of hut/pond/picnic obstacles, ~5m off the paths

export function buildChristmas(scene, { groundY, layout = LAYOUT, params } = {}) {
  const group = new THREE.Group(); group.name = 'christmas';
  const noop = { group, update() {}, on: false };
  if (!isChristmasSeason(params)) return noop;
  const L = layout || LAYOUT;
  const gY = (x, z) => { const y = typeof groundY === 'function' ? groundY(x, z) : L.groundY(x, z); return Number.isFinite(y) ? y : 0; };
  scene.add(group);

  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
  const M = {
    pine: std(0x1f5a2e, { roughness: 1 }), pineD: std(0x184a26, { roughness: 1 }), snow: std(0xf4f7ff, { roughness: 0.95 }),
    trunk: std(0x5a3a22, { roughness: 1 }), wood: std(0x7a5230, { roughness: 1 }),
    red: std(0xd4242c, { roughness: 0.6 }), white: std(0xffffff, { roughness: 0.6 }), green: std(0x2f7a38, { roughness: 1 }),
    wreath: std(0x245e2e, { roughness: 1 }), coal: std(0x151515, { roughness: 0.5 }), carrot: std(0xf07a1a, { roughness: 0.7 }),
    hat: std(0x141414, { roughness: 0.6 }), wire: new THREE.MeshBasicMaterial({ color: 0x1c2a1c }),
    ribbon: std(0xfff1b0, { roughness: 0.4, metalness: 0.2 }),
  };
  const add = (parent, geo, m, pos, rot, scale) => { const o = new THREE.Mesh(geo, m); if (pos) o.position.set(...pos); if (rot) o.rotation.set(...rot); if (scale) o.scale.set(...scale); o.castShadow = false; o.receiveShadow = false; parent.add(o); return o; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // twinkling light materials: one per colour, intensity animated together in update()
  const LIGHT_COLS = [0xff3b3b, 0xffd23b, 0x3ba0ff, 0x4cff6a, 0xff7ad8, 0xfff2c0];
  const twinkleMats = LIGHT_COLS.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.35 })); twinkleMats.forEach((m) => (m.userData.lamp = true));
  const ornMats = [0xd8202a, 0xf2c230, 0x2a6fd8, 0xd8dde6, 0x2fa34a].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, roughness: 0.18, metalness: 0.55 }));
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffe07a, emissive: 0xffc22e, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.4 }); starMat.userData.lamp = true;

  // ── instanced bulbs: collected per colour, built once ──
  const bulbSets = LIGHT_COLS.map(() => []);
  const bulb = (p, ci) => bulbSets[((ci % LIGHT_COLS.length) + LIGHT_COLS.length) % LIGHT_COLS.length].push(p);
  const buildBulbs = (r = 0.065) => { const geo = new THREE.SphereGeometry(r, 6, 4); const m4 = new THREE.Matrix4();
    bulbSets.forEach((arr, ci) => { if (!arr.length) return; const im = new THREE.InstancedMesh(geo, twinkleMats[ci], arr.length); im.frustumCulled = false;
      arr.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; group.add(im); }); };
  const wires = [];
  const addWires = () => { if (!wires.length) return; const g = new THREE.BufferGeometry().setFromPoints(wires); group.add(new THREE.LineSegments(g, M.wire)); };
  // a strand of bulbs from a to b, sagging, optional spacing
  const strand = (a, b, { sag = 0.35, step = 0.32, ci0 = 0, swags = 0 } = {}) => {
    const len = a.distanceTo(b), n = Math.max(2, Math.round(len / step)); let prev = null;
    for (let i = 0; i <= n; i++) { const t = i / n; const p = a.clone().lerp(b, t);
      p.y -= swags ? sag * Math.abs(Math.sin(t * Math.PI * swags)) : sag * Math.sin(t * Math.PI);
      bulb(p, ci0 + i);
      if (prev) wires.push(prev, p.clone()); prev = p.clone(); }
  };

  // ═══════════ Giant decorated Christmas tree ═══════════
  const TX = XMAS_TREE.x, TZ = XMAS_TREE.z, TY = gY(TX, TZ);
  const tree = new THREE.Group(); tree.position.set(TX, TY, TZ); group.add(tree);
  add(tree, new THREE.CylinderGeometry(0.32, 0.42, 1.1, 10), M.trunk, [0, 0.55, 0]);
  add(tree, new THREE.CylinderGeometry(2.3, 2.45, 0.22, 24), M.snow, [0, 0.08, 0]); // snowy skirt
  const TIERS = [[2.35, 2.3, 1.55], [1.95, 2.2, 2.85], [1.55, 2.0, 4.1], [1.12, 1.8, 5.25], [0.68, 1.5, 6.3]];
  TIERS.forEach(([r, h, y], i) => {
    add(tree, new THREE.ConeGeometry(r, h, 18), i % 2 ? M.pineD : M.pine, [0, y, 0]);
    add(tree, new THREE.ConeGeometry(r * 0.42, h * 0.42, 18), M.snow, [0, y + h * 0.29, 0]); // snow cap on each tier tip-ish
    const rim = new THREE.TorusGeometry(r * 0.93, 0.09, 6, 28); add(tree, rim, M.snow, [0, y - h / 2 + 0.08, 0], [Math.PI / 2, 0, 0]);
  });
  const TREE_TOP = 6.3 + 0.75;
  // ornaments: ring around each tier's lower skirt, instanced
  { const pts = []; TIERS.forEach(([r, h, y], ti) => { const n = 10 - ti * 1; const rr = r * 0.86, yy = y - h / 2 + 0.32;
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + ti * 0.5; pts.push([Math.cos(a) * rr, yy + (k % 2) * 0.45, Math.sin(a) * rr, (k + ti) % ornMats.length]); } });
    const geo = new THREE.SphereGeometry(0.13, 10, 8); const m4 = new THREE.Matrix4();
    ornMats.forEach((m, mi) => { const arr = pts.filter((p) => p[3] === mi); if (!arr.length) return; const im = new THREE.InstancedMesh(geo, m, arr.length);
      arr.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; tree.add(im); });
  }
  // spiral string lights winding up the tree
  { const N = 150, turns = 7; let prev = null;
    for (let i = 0; i <= N; i++) { const u = i / N, y = 1.0 + u * (TREE_TOP - 1.4), a = u * turns * Math.PI * 2;
      // radius follows the tier profile (roughly linear taper)
      const rr = 2.45 * (1 - (y - 1.0) / (TREE_TOP - 0.6)) + 0.1; const p = V(Math.cos(a) * rr, y, Math.sin(a) * rr);
      bulb(p.clone().add(V(TX, TY, TZ)), i); if (prev) wires.push(prev.clone().add(V(TX, TY, TZ)), p.clone().add(V(TX, TY, TZ))); prev = p; } }
  // glowing golden star on top
  const starShape = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.2 : 0.5; const x = Math.cos(a) * r, y = Math.sin(a) * r; i ? starShape.lineTo(x, y) : starShape.moveTo(x, y); } starShape.closePath();
  const star = add(tree, new THREE.ExtrudeGeometry(starShape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }), starMat, [0, TREE_TOP + 0.45, -0.06]);

  // ── presents ──
  const GIFT_COLS = [0xd4242c, 0x2a6fd8, 0x2fa34a, 0xf2c230, 0xb04ad8, 0xf07ab8];
  const giftMats = GIFT_COLS.map((c) => std(c, { roughness: 0.55 }));
  function present(x, z, s = 0.5, ci = 0, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, gY(x, z), z); g.rotation.y = yaw; group.add(g);
    add(g, new THREE.BoxGeometry(s, s * 0.8, s), giftMats[ci % giftMats.length], [0, s * 0.4, 0]);
    add(g, new THREE.BoxGeometry(s * 0.16, s * 0.82, s * 1.02), M.ribbon, [0, s * 0.4, 0]);
    add(g, new THREE.BoxGeometry(s * 1.02, s * 0.82, s * 0.16), M.ribbon, [0, s * 0.4, 0]);
    for (const sx of [-1, 1]) add(g, new THREE.TorusGeometry(s * 0.13, s * 0.045, 6, 12), M.ribbon, [sx * s * 0.12, s * 0.86, 0], [0, sx * 0.5, 0]);
    return g;
  }
  [[2.0, 0.6, 0.62, 0], [1.6, -1.6, 0.5, 1], [-0.4, -2.3, 0.7, 2], [-2.1, -1.2, 0.48, 3], [-2.2, 1.1, 0.58, 4], [-0.6, 2.4, 0.52, 5], [1.0, 2.1, 0.4, 1], [2.6, -0.9, 0.42, 2]]
    .forEach(([dx, dz, s, ci], i) => present(TX + dx, TZ + dz, s, ci, i * 0.7));

  // ═══════════ landmarks ═══════════
  const hutZ = L.ZONES.find((z) => z.id === 'hut'); const HX = hutZ.pos[0], HZ = hutZ.pos[1], HY = L.topH(HX, HZ) - 0.05, HUT_YAW = 0.5;
  const hutW = (lx, ly, lz) => { const c = Math.cos(HUT_YAW), s = Math.sin(HUT_YAW); return V(HX + lx * c + lz * s, HY + ly, HZ - lx * s + lz * c); };
  const C = L.CABIN, CY = gY(C.x, C.z);
  const cabW = (lx, ly, lz) => { const c = Math.cos(C.yaw), s = Math.sin(C.yaw); return V(C.x + lx * c + lz * s, CY + ly, C.z - lx * s + lz * c); };
  const BT = L.BIGTREE;

  // hut roof: ring of lights around the thatch eave + a spiral up the cone
  { const n = 44; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; bulb(hutW(Math.cos(a) * 2.22, 1.74, Math.sin(a) * 2.22), i); }
    for (let i = 0; i <= 40; i++) { const u = i / 40, a = u * Math.PI * 4, rr = 2.1 * (1 - u) + 0.12; bulb(hutW(Math.cos(a) * rr, 1.85 + u * 1.5, Math.sin(a) * rr), i + 2); } }
  // cabin: along both eaves + the ridge (cabin roof stage sits at WH 1.9, eave run ±2.25, ridge ~3.05)
  for (const sx of [-1, 1]) { const a = cabW(sx * 2.2, 1.92, -1.95), b = cabW(sx * 2.2, 1.92, 1.95); strand(a, b, { sag: 0.12, step: 0.3, ci0: sx > 0 ? 0 : 3, swags: 6 }); }
  strand(cabW(0, 3.2, -1.9), cabW(0, 3.2, 1.9), { sag: 0.04, step: 0.3, ci0: 1 });
  { const a = cabW(-2.2, 1.92, 1.95), b = cabW(2.2, 1.92, 1.95); strand(a, b, { sag: 0.1, step: 0.3, ci0: 2, swags: 5 }); } // front eave
  // treehouse tree: spiral of lights up the trunk + ring round the deck
  { for (let i = 0; i <= 70; i++) { const u = i / 70, y = 0.6 + u * (BT.h - 0.6), a = 2.2 + u * 4 * Math.PI * 2; const rr = BT.radiusAt(y) + 0.14; bulb(V(BT.x + Math.cos(a) * rr, BT.y + y, BT.z + Math.sin(a) * rr), i); }
    const n = 40; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; bulb(V(BT.x + Math.cos(a) * (BT.deckR + 0.08), BT.y + BT.deckH + 0.62, BT.z + Math.sin(a) * (BT.deckR + 0.08)), i + 1); } }
  // dock posts: lights along both sides + candy-cane posts
  const DK = L.DOCK, dpx = -DK.dz, dpz = DK.dx;
  for (const side of [-1, 1]) { const off = side * (DK.w / 2 + 0.08);
    const a = V(DK.x0 + dpx * off, DK.y + 0.95, DK.z0 + dpz * off), b = V(DK.x1 + dpx * off, DK.y + 0.95, DK.z1 + dpz * off);
    strand(a, b, { sag: 0.0, step: 0.34, ci0: side > 0 ? 0 : 2, swags: 5 }); }
  // bridge to the beach islet: lights along both rails
  const BR = L.BRIDGE, bpx = -BR.dz, bpz = BR.dx;
  for (const side of [-1, 1]) { let prev = null; const n = 26;
    for (let i = 0; i <= n; i++) { const t = i / n; const [x, z] = L.bridgePoint(t); const p = V(x + bpx * side * 0.95, L.bridgeYt(t) + 0.95, z + bpz * side * 0.95);
      bulb(p, i + (side > 0 ? 0 : 3)); if (prev) wires.push(prev, p.clone()); prev = p.clone(); } }

  // ── wreaths with red bows ──
  function wreath(pos, yaw, s = 1) {
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = yaw; group.add(g);
    add(g, new THREE.TorusGeometry(0.34 * s, 0.1 * s, 8, 24), M.wreath);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.3; add(g, new THREE.SphereGeometry(0.045 * s, 6, 5), i % 2 ? ornMats[1] : M.red, [Math.cos(a) * 0.34 * s, Math.sin(a) * 0.34 * s, 0.08 * s]); }
    add(g, new THREE.BoxGeometry(0.2 * s, 0.12 * s, 0.06 * s), M.red, [0, -0.36 * s, 0.08 * s]);
    for (const sx of [-1, 1]) add(g, new THREE.BoxGeometry(0.07 * s, 0.22 * s, 0.04 * s), M.red, [sx * 0.07 * s, -0.5 * s, 0.07 * s], [0, 0, sx * 0.35]);
  }
  wreath(hutW(0, 1.5, 1.66), HUT_YAW, 0.9);            // above Mochi's hut door (local +z front)
  wreath(cabW(0.0, 1.95, 1.56), C.yaw, 1.0);            // cabin front wall, above the door

  // ── candy cane lamp posts ──
  function candyCane(x, z, h = 1.9, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, gY(x, z), z); g.rotation.y = yaw; group.add(g);
    const R = 0.09, hook = 0.38;
    for (let i = 0; i < 7; i++) add(g, new THREE.CylinderGeometry(R, R, h / 7 + 0.002, 8), i % 2 ? M.white : M.red, [0, (i + 0.5) * h / 7, 0]);
    for (let i = 0; i < 6; i++) { const a = Math.PI - (i + 0.5) / 6 * Math.PI; add(g, new THREE.SphereGeometry(R * 1.02, 8, 6), i % 2 ? M.white : M.red, [hook + Math.cos(a) * hook, h + Math.sin(a) * hook, 0]); }
    for (let i = 0; i < 3; i++) add(g, new THREE.CylinderGeometry(R, R, 0.14, 8), i % 2 ? M.red : M.white, [hook * 2, h - 0.07 - i * 0.14, 0]);
    const lampM = twinkleMats[5]; add(g, new THREE.SphereGeometry(0.1, 8, 6), lampM, [hook * 2, h - 0.56, 0]);
    add(g, new THREE.CylinderGeometry(0.2, 0.24, 0.1, 10), M.snow, [0, 0.05, 0]);
  }
  const canes = [
    [HX + 2.6, HZ + 2.2], [HX - 2.9, HZ + 1.6],                       // Mochi's hut
    [TX + 3.4, TZ + 2.6], [TX - 3.3, TZ - 2.8], [TX + 3.2, TZ - 3.0],  // around the giant tree
    [C.x + C.fx * 5.6 + 1.6, C.z + C.fz * 5.6 - 0.6], [C.x + C.fx * 5.6 - 1.6, C.z + C.fz * 5.6 + 0.8], // cabin front path
    [DK.x0 - DK.dx * 1.6 + dpx * 1.7, DK.z0 - DK.dz * 1.6 + dpz * 1.7], [DK.x0 - DK.dx * 1.6 - dpx * 1.7, DK.z0 - DK.dz * 1.6 - dpz * 1.7], // dock land end
    [BR.ax - BR.dx * 1.2 + bpx * 1.6, BR.az - BR.dz * 1.2 + bpz * 1.6], [BR.ax - BR.dx * 1.2 - bpx * 1.6, BR.az - BR.dz * 1.2 - bpz * 1.6], // bridge start
    [L.SHOP.x + L.SHOP.fx * 4.2 + 2.0, L.SHOP.z + L.SHOP.fz * 4.2], // by the art shop
  ];
  canes.forEach(([x, z], i) => { if (gY(x, z) < -0.5) return; candyCane(x, z, 1.9, i * 0.9); });

  // ── snowmen ──
  function snowman(x, z, faceYaw = 0, scarf = M.red) {
    const g = new THREE.Group(); g.position.set(x, gY(x, z), z); g.rotation.y = faceYaw; group.add(g);
    add(g, new THREE.SphereGeometry(0.62, 16, 12), M.snow, [0, 0.55, 0]);
    add(g, new THREE.SphereGeometry(0.46, 16, 12), M.snow, [0, 1.38, 0]);
    add(g, new THREE.SphereGeometry(0.33, 16, 12), M.snow, [0, 2.02, 0]);
    add(g, new THREE.ConeGeometry(0.07, 0.42, 8), M.carrot, [0, 2.02, 0.46], [Math.PI / 2, 0, 0]);
    for (const sx of [-1, 1]) { add(g, new THREE.SphereGeometry(0.04, 6, 5), M.coal, [sx * 0.12, 2.12, 0.3]);
      const arm = add(g, new THREE.CylinderGeometry(0.035, 0.05, 0.9, 6), M.trunk, [sx * 0.7, 1.55, 0], [0, 0, sx * 1.1]); }
    for (const yy of [1.2, 1.42, 1.62]) add(g, new THREE.SphereGeometry(0.045, 6, 5), M.coal, [0, yy, 0.45 - (yy - 1.4) * 0.1]);
    add(g, new THREE.TorusGeometry(0.36, 0.09, 8, 20), scarf, [0, 1.72, 0], [Math.PI / 2, 0, 0]);
    add(g, new THREE.BoxGeometry(0.16, 0.5, 0.06), scarf, [0.12, 1.45, 0.36], [0.1, 0, 0.1]);
    add(g, new THREE.CylinderGeometry(0.36, 0.36, 0.06, 16), M.hat, [0, 2.31, 0]);
    add(g, new THREE.CylinderGeometry(0.24, 0.25, 0.42, 16), M.hat, [0, 2.53, 0]);
    add(g, new THREE.CylinderGeometry(0.252, 0.252, 0.09, 16), M.red, [0, 2.37, 0]);
  }
  const snowmen = [[TX - 3.6, TZ + 3.2, 0.6, M.red], [C.x + C.fx * 6.5 - 3.0, C.z + C.fz * 6.5 - 1.2, C.yaw + Math.PI, M.green], [5.0, 30.0, 0.2, M.red]];
  snowmen.forEach(([x, z, yw, sc]) => { if (gY(x, z) < -0.5) return; snowman(x, z, yw, sc); });
  // snowmen hold a little warm lantern (emissive only, no extra light) — tagged as a lamp so the night glow boost picks it up
  const snowLanternM = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46b, emissiveIntensity: 1.2, roughness: 0.4 }); snowLanternM.userData.lamp = true;
  snowmen.forEach(([x, z, yw]) => { if (gY(x, z) < -0.5) return; const g = new THREE.Group(); g.position.set(x, gY(x, z), z); g.rotation.y = yw; group.add(g);
    add(g, new THREE.BoxGeometry(0.16, 0.22, 0.16), snowLanternM, [0.98, 0.86, 0.12]);
    add(g, new THREE.BoxGeometry(0.2, 0.03, 0.2), M.trunk, [0.98, 0.985, 0.12]); add(g, new THREE.BoxGeometry(0.2, 0.03, 0.2), M.trunk, [0.98, 0.735, 0.12]);
    add(g, new THREE.TorusGeometry(0.05, 0.012, 5, 10), M.trunk, [0.98, 1.04, 0.12]); });

  // ── scattered presents near the hut + cabin ──
  [[hutW(2.6, 0, -1.4), 0.55, 0], [hutW(3.2, 0, -0.6), 0.4, 3], [hutW(-2.7, 0, 1.4), 0.5, 1],
   [cabW(2.6, 0, 2.6), 0.55, 2], [cabW(3.2, 0, 2.2), 0.38, 5], [cabW(-2.7, 0, 2.4), 0.48, 4], [cabW(C.fx * 0 + 0.2, 0, 3.4), 0.42, 0]]
    .forEach(([p, s, ci], i) => present(p.x, p.z, s, ci, i * 0.5));

  buildBulbs(); addWires();

  // ── warm glow: 3 point lights total ──
  const lights = [
    new THREE.PointLight(0xffc46a, 0, 16, 1.6), new THREE.PointLight(0xffb85a, 0, 10, 1.8), new THREE.PointLight(0xffb85a, 0, 10, 1.8),
  ];
  lights[0].position.set(TX, TY + 3.6, TZ);
  lights[1].position.copy(hutW(0, 2.2, 2.6));
  lights[2].position.copy(cabW(0, 2.4, 2.8));
  lights.forEach((l) => group.add(l));

  function update(t, isNight = 0) {
    const n = typeof isNight === 'boolean' ? (isNight ? 1 : 0) : Math.max(0, Math.min(1, +isNight || 0));
    const tw = 0.5 + 0.5 * Math.sin(t * 3.1);
    twinkleMats.forEach((m, i) => { const ph = 0.5 + 0.5 * Math.sin(t * (2.4 + i * 0.37) + i * 1.3); m.emissiveIntensity = 0.52 + 0.32 * ph + n * (0.62 + 0.52 * ph); });
    ornMats.forEach((m, i) => { m.emissiveIntensity = 0.14 + 0.09 * Math.sin(t * 1.7 + i) + n * (0.32 + 0.16 * Math.sin(t * 2.2 + i * 1.1)); });
    snowLanternM.emissiveIntensity = 0.30 + n * 1.15;
    star.rotation.y = t * 0.6; starMat.emissiveIntensity = 0.85 + 0.25 * tw + n * (0.85 + 0.35 * tw);
    star.scale.setScalar(1 + 0.05 * Math.sin(t * 2.0));
    lights[0].intensity = 1.1 + n * 4.4 + tw * 0.35; lights[1].intensity = 0.5 + n * 2.3; lights[2].intensity = 0.5 + n * 2.3;
  }
  update(0, 0);
  return { group, update, on: true, tree: XMAS_TREE };
}

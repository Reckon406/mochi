// The river island: ground, gravel skirt, islet, bridge, grass + every zone's props
import * as THREE from 'three';
import { noise, fbm, smoothstep, rng, clamp } from './noise.js';
import { ISLAND_R, islandRadius, topH, isletH, CLIFF, POND, POND_Y, ISLET, LAGOON_Y, WATER_Y, ISLET_D, skirtD as islandSkirtD, skirtY as islandSkirtY, RIVER_ROCKS, BRIDGE, bridgeYt, bridgePoint, ZONES, BIGTREE, groundY, K, SP, mv, SHOP, MUSIC, DOCK, FISH2, OBSTACLES, KNOLL, GROVE, MEADOW2 } from './layout.js';
import { planHangs, framed } from './hang.js';
import { canopy as seasonCanopy } from './season.js';
import { makeBigCottonwood, makePonderosa, makeFir, makeCottonwood, makeAspen, makeWillow, bindSway } from './trees.js';
import { makeBigCottonwood2 } from './bigtree.js';
import { aiTex } from './aitex.js';
import { barkBump, rockBump, addInstancedSway } from './gfx.js';
import { plank, signpost } from './signs.js';
const BARK = new Set([0x6b4a33, 0x5a3a24, 0x6a4a30]); const ROCK = new Set([0x9a948e, 0x8f8a84, 0x8a8580, 0x8a8490, 0x7a7670]);
import { makeWaterMaterial, ENV } from './water.js';
import { woodTex, thatchTex, signTex, artTex, stripes, canvasTex, shingleTex } from './textures.js';
import { TRAPPER_DIR } from './landscape.js';
import { applyArtFile } from './artfiles.js';

const MAT = {};
function mat(color, o = {}) { const k = color + JSON.stringify(o); if (MAT[k]) return MAT[k]; const extra = BARK.has(color) ? { bumpMap: barkBump(), bumpScale: 2.5 } : ROCK.has(color) ? { bumpMap: rockBump(), bumpScale: 3, roughness: 0.95 } : {}; return (MAT[k] = new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra, ...o })); }
function add(parent, geo, material, p = [0, 0, 0], r = [0, 0, 0], s = null, shadow = true) {
  const m = new THREE.Mesh(geo, material); m.position.set(...p); m.rotation.set(...r); if (s) (typeof s === 'number' ? m.scale.setScalar(s) : m.scale.set(...s));
  m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
const at = (x, z, dy = 0) => [x, topH(x, z) + dy, z];
const atm = (x, z, dy = 0) => at(...mv(x, z), dy); // old (pre-v2) coordinate -> new spot

// Generic floating-landmass mesh (top surface + rocky underside), vertex coloured
function landmass({ cx = 0, cz = 0, R, H, skirtD, skirtY, rings = 40, under = 22, seg = 140, topColor, sideColor }) {
  const rowsTop = rings + 1, rows = rowsTop + under, cols = seg + 1;
  const pos = new Float32Array(rows * cols * 3), col = new Float32Array(rows * cols * 3);
  const c = new THREE.Color();
  for (let j = 0; j < cols; j++) {
    const th = (j / seg) * Math.PI * 2; const Rt = R(th); const cs = Math.cos(th), sn = Math.sin(th);
    for (let i = 0; i < rowsTop; i++) {
      const f = Math.pow(i / rings, 0.85); const x = cx + cs * Rt * f, z = cz + sn * Rt * f; const y = H(x, z);
      const k = (i * cols + j) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; topColor(x, y, z, f, c); col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
    const rimY = H(cx + cs * Rt, cz + sn * Rt); const D = skirtD(th);
    for (let u = 1; u <= under; u++) {
      const t = u / under; const rr = Rt + D * t + 0.25 * noise(th * 6, t * 3) * t;
      const x = cx + cs * rr, z = cz + sn * rr; const y = skirtY(rimY, t, th);
      const k = ((rowsTop + u - 1) * cols + j) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; sideColor(x, y, z, t, th, c); col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
  }
  const idx = [];
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < seg; j++) { const a = i * cols + j, b = a + 1, d = a + cols, e = d + 1; idx.push(a, b, d, b, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// every procedural tree planted on the island (not the treehouse cottonwood), for the CC0 model swap in realworld.js
export const TREE_SPOTS = [];
// twisted three-strand manila rope: diagonal strands + fibre noise, tiled along the tube's length (u)
function ropeTex(rep) { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#8a6a40'; g.fillRect(0, 0, 64, 64);
  for (let k = -3; k < 6; k++) { const x0 = k * 21.3; const gr = g.createLinearGradient(x0, 0, x0 + 21, 0); gr.addColorStop(0, '#6e5230'); gr.addColorStop(0.45, '#d9b884'); gr.addColorStop(1, '#6e5230');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x0, 64); g.lineTo(x0 + 21.3, 64); g.lineTo(x0 + 21.3 + 64, 0); g.lineTo(x0 + 64, 0); g.closePath(); g.fill(); }
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,28,14' : '240,220,180'},${0.12 + Math.random() * 0.15})`; const x = Math.random() * 64, y = Math.random() * 64; g.fillRect(x, y, 2, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, 1); t.anisotropy = 4; return t; }

export function buildIsland(scene, { snowy = false, mobile = false, state, detail = 1, season = 'fall', lite = false, tier = 2, cal = {} } = {}) {
  const treeLite = !!lite; // Medium phones keep fuller trees; Low still lite
  const world = new THREE.Group(); scene.add(world);
  const anim = []; // per-frame updaters (t, dt)
  const sways = []; // tree canopy wind
  const glow = []; // emissive materials that brighten at night
  const lights = []; // point lights for night
  const R0 = rng(21);
  const zs = (id) => ZONES.find((q) => q.id === id).spot;
  const PATHS = [['hut', 'meadow'], ['meadow', 'pond'], ['pond', 'shop'], ['shop', 'market'], ['shop', 'garden'], ['pond', 'campfire'], ['campfire', 'ramp'], ['campfire', 'squirrel'], ['squirrel', 'music'], ['music', 'tree'], ['tree', 'meadow'],
    ['pond', 'picnic'], ['picnic', 'museum'], ['museum', 'cliff'], ['picnic', 'pumpkins'], ['pumpkins', 'dock'], ['museum', 'hut'], ['market', 'pumpkins'], ['garden', 'knoll'], ['campfire', 'outmeadow'], ['outmeadow', 'knoll'], ['music', 'grove'], ['cliff', 'grove'], ['outmeadow', 'southdock'], ['garden', 'southdock']].map(([a, b]) => [zs(a), zs(b)]);
  PATHS.push([zs('tree'), [BRIDGE.ax - BRIDGE.dx, BRIDGE.az - BRIDGE.dz]]);
  const clickables = []; const hangs = planHangs(state.art || []); const hangAt = (loc, k) => hangs[loc] && hangs[loc][k];
  const snowC = new THREE.Color(0xf3f6ff);

  // ── main island ──
  const grassA = new THREE.Color(0x5d8a38), grassB = new THREE.Color(0x7ea048), grassC = new THREE.Color(0x4a7330), rock = new THREE.Color(0x9a8774);
  const grassDry = new THREE.Color(0xb7a45a), grassSage = new THREE.Color(0x7a9460);
  const sandC = new THREE.Color(0xdcc89a), gravelC = new THREE.Color(0x968c7c), cobbleC = new THREE.Color(0x857e72), wetC = new THREE.Color(0x4a4334), bedC = new THREE.Color(0x3c3c2c), dryCob = new THREE.Color(0x9a9282);
  const shoreColor = (x, y, z, c) => { // sand above the waterline, cobbles at it, wet gravel/bed below
    const n = noise(x * 0.9, z * 0.9), n2 = noise(x * 3.1 + 4, z * 3.1);
    // grey river cobbles above the waterline, a dark wet band at it, green-brown silty bed below (matches the far bank)
    if (y > WATER_Y + 0.35) c.copy(dryCob).lerp(gravelC, clamp(0.5 + n, 0, 1) * 0.45).lerp(cobbleC, smoothstep(0.35, 0.7, n2) * 0.6);
    else if (y > WATER_Y - 0.2) c.copy(cobbleC).lerp(wetC, smoothstep(WATER_Y + 0.35, WATER_Y - 0.05, y) * 0.85).lerp(cobbleC.clone().multiplyScalar(0.7), smoothstep(0.2, 0.6, n2) * 0.4);
    else c.copy(wetC).lerp(bedC, smoothstep(WATER_Y - 0.2, WATER_Y - 1.0, y));
    if (snowy && y > WATER_Y + 0.05) c.lerp(snowC, 0.7);
  };
  const g = landmass({
    R: islandRadius, H: topH, skirtD: islandSkirtD, skirtY: islandSkirtY, rings: mobile ? 68 : 96, under: 22, seg: mobile ? 200 : 280,
    topColor: (x, y, z, f, c) => {
      const n = fbm(x * 0.15, z * 0.15, 3);
      const n2 = noise(x * 0.22 + 3, z * 0.22), n3 = noise(x * 0.08 - 2, z * 0.08);
      c.copy(grassA).lerp(grassB, clamp(0.5 + n, 0, 1)).lerp(grassC, clamp(n2 * 0.55, 0, 1));
      c.lerp(grassSage, clamp(0.25 + n3 * 0.5, 0, 0.45));
      c.lerp(grassDry, clamp(smoothstep(0.35, 0.85, n3) * 0.35, 0, 0.4)); // Bitterroot dry-meadow patches
      const sl = Math.hypot(topH(x + 0.2, z) - topH(x - 0.2, z), topH(x, z + 0.2) - topH(x, z - 0.2)) / 0.4;
      { const rk = rock.clone().lerp(new THREE.Color(0xc2ae94), 0.5 + 0.5 * Math.sin(y * 7 + noise(x, z) * 2)); c.lerp(rk, smoothstep(1.25, 2.0, sl)); }
      const dp = Math.hypot(x - POND.x, z - POND.z); if (dp < POND.r + 0.3) c.lerp(new THREE.Color(0xc9b27a), smoothstep(POND.r + 0.3, POND.r - 0.2, dp));
      const path = smoothstep(0.75, 0.35, pathD(x, z) + 0.25 * noise(x * 0.7, z * 0.7)) * 0.6; c.lerp(new THREE.Color(0xb59766), path * (1 - smoothstep(0.6, 1.2, sl)));
      if (snowy) c.lerp(snowC, 0.85 * (1 - smoothstep(0.9, 1.6, sl) * 0.5));
      if (y < -0.25) { const sc = new THREE.Color(); shoreColor(x, y, z, sc); c.lerp(sc, smoothstep(-0.25, -0.5, y)); }
    },
    sideColor: (x, y, z, t, th, c) => {
      shoreColor(x, y, z, c);
      if (y > 0.2) { c.copy(rock).lerp(new THREE.Color(0xb09c84), 0.5 + 0.5 * Math.sin(y * 6 + noise(th * 5, 0) * 2)); if (snowy) c.lerp(snowC, 0.4); } // the bluff under the lookout
    },
  });
  // drop the ground under the skate ramp's riding surface so winter snow doesn't poke through the wood
  // (the half-pipe sits 0.05 below topH at its centre, and the terrain rolls enough to come up through the floor)
  { const zn = ZONES.find((z) => z.id === 'ramp'); if (zn) {
    const rx = zn.pos[0], rz = zn.pos[1], yaw = -0.55, c = Math.cos(yaw), s = Math.sin(yaw);
    const floorY = topH(rx, rz) - 0.05, target = floorY - 0.14;
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const dx = x - rx, dz = z - rz;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const inset = 1 - Math.max(Math.abs(lx) / 1.72, Math.abs(lz) / 1.55);
      if (inset > 0 && y > target) pos.setY(i, y + (target - y) * Math.min(1, inset * 3));
    }
    pos.needsUpdate = true; g.computeVertexNormals();
  } }
  const ground = add(world, g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), [0, 0, 0], [0, 0, 0], null, true);
  ground.name = 'ground'; ground.material.userData.pbrGround = true;

  // ── beach islet ──
  const sand = new THREE.Color(0xf1dca6), wetSand = new THREE.Color(0xcdb07a);
  const ig = landmass({ cx: ISLET.x, cz: ISLET.z, R: (th) => ISLET.r, H: isletH, skirtD: () => ISLET_D, skirtY: (rimY, t) => rimY + (-2.8 - rimY) * Math.pow(t, 1.4), rings: 24, under: 10, seg: 96,
    topColor: (x, y, z, f, c) => { shoreColor(x, y, z, c); if (y > WATER_Y + 0.3 && !snowy) c.lerp(sandC, 0.6); },
    sideColor: (x, y, z, t, th, c) => shoreColor(x, y, z, c),
  });
  add(world, ig, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, userData: { pbrGround: true } }));
  // beach umbrella, towel, sandcastle and an aspirational sign
  { const bx = ISLET.x - 2.2, bz = ISLET.z - 1.6; const by = isletH(bx, bz);
    add(world, new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), mat(0xeeeeee), [bx, by + 1.0, bz], [0.12, 0, 0.1]);
    const um = new THREE.ConeGeometry(1.3, 0.5, 12, 1, true); const ut = stripes(['#ff6b6b', '#fff6e0', '#4fb3e8', '#fff6e0'], 12, true, 256, 16);
    add(world, um, new THREE.MeshStandardMaterial({ map: ut, side: THREE.DoubleSide, roughness: 0.8 }), [bx + 0.13, by + 2.15, bz + 0.12], [0.12, 0, 0.1]);
    add(world, new THREE.BoxGeometry(1.0, 0.02, 1.6), new THREE.MeshStandardMaterial({ map: stripes(['#ffd34d', '#ff8a5c'], 8, false, 32, 128), roughness: 0.9 }), [bx + 1.0, isletH(bx + 1, bz + 0.3) + 0.02, bz + 0.3], [0, 0.3, 0]);
    const sx = ISLET.x - 0.4, sz = ISLET.z + 2.3, sy = isletH(sx, sz);
    add(world, new THREE.CylinderGeometry(0.3, 0.38, 0.35, 8), mat(0xe3c48a), [sx, sy + 0.17, sz]); add(world, new THREE.CylinderGeometry(0.16, 0.2, 0.3, 8), mat(0xe3c48a), [sx, sy + 0.5, sz]);
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28; add(world, new THREE.BoxGeometry(0.1, 0.14, 0.1), mat(0xe3c48a), [sx + Math.cos(a) * 0.3, sy + 0.42, sz + Math.sin(a) * 0.3]); }
    sign(world, ['OCEAN', '(practice)'], [ISLET.x - 3.4, isletH(ISLET.x - 3.4, ISLET.z + 1.2), ISLET.z + 1.2], -Math.PI / 2 + 0.5, 0.9);
    // shells
    for (let i = 0; i < 7; i++) { const x = ISLET.x - 2 + R0() * 3, z = ISLET.z - 2 + R0() * 4; add(world, new THREE.SphereGeometry(0.07, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat([0xffc0cb, 0xfff1d6, 0xffd8a8][i % 3]), [x, isletH(x, z) + 0.01, z], [0, R0() * 6, 0], [1, 0.5, 1.3], false); }
  }

  // ── rope bridge ──
  { const n = 34; const plank = new THREE.BoxGeometry(1.15, 0.06, 0.3); const pm = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#a77a4c', 3, true), roughness: 0.9 }), 'fence', { rot: true, tint: 0xd8c8b0 });
    const yaw = Math.atan2(BRIDGE.dx, BRIDGE.dz); const px = -BRIDGE.dz, pz = BRIDGE.dx; // lateral unit vector
    const br = new THREE.Group(); world.add(br);
    for (let i = 0; i <= n; i++) { const t = i / n; const [x, z] = bridgePoint(t); add(br, plank, pm, [x, bridgeYt(t) - 0.03, z], [0, yaw, (R0() - 0.5) * 0.06]); }
    const ropeM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }); ropeM.map = ropeTex(Math.round(BRIDGE.len / 0.07) || 300); ropeM.bumpMap = ropeM.map; ropeM.bumpScale = 1.5;
    for (const side of [-0.6, 0.6]) {
      for (const hh of [0.0, 0.72]) {
        const pts = []; for (let i = 0; i <= 30; i++) { const t = -0.03 + (i / 30) * 1.06; const tt = clamp(t, 0, 1); const [x, z] = bridgePoint(t); pts.push(new THREE.Vector3(x + px * side, bridgeYt(tt) + hh + (hh > 0 ? 0.25 * Math.sin(Math.PI * tt) : 0), z + pz * side)); }
        add(br, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.035, 6), ropeM);
      }
      for (const t of [-0.03, 1.03]) { const [x, z] = bridgePoint(t); const y = t < 0.5 ? topH(x, z) : isletH(x, z); add(br, new THREE.CylinderGeometry(0.08, 0.1, 1.4, 8), mat(0x7a5232), [x + px * side, y + 0.5, z + pz * side]); }
      for (let i = 1; i < n; i += 2) { const t = i / n; const [x, z] = bridgePoint(t); add(br, new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4), ropeM, [x + px * side, bridgeYt(t) + 0.35 + 0.12 * Math.sin(Math.PI * t), z + pz * side], [0, 0, 0], null, false); }
    }
  }

  // ── pond ──
  const pondMat = makeWaterMaterial({ deep: 0x1f5f7a, shallow: 0x58b6c4, amp: 0.008, freq: 3, opacity: 0.9, sparkle: 1.0, scale: 1.4 });
  const pond = new THREE.Mesh(new THREE.CircleGeometry(POND.r + 0.15, 48).rotateX(-Math.PI / 2), pondMat); pond.position.set(POND.x, POND_Y, POND.z); pond.renderOrder = 2; world.add(pond);
  if (snowy) { pondMat.uniforms.uDeep.value.set(0x9cc6d8); pondMat.uniforms.uShallow.value.set(0xd8eef5); }
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + R0() * 0.3; const rr = POND.r + 0.25 + R0() * 0.3; const x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
    add(world, new THREE.DodecahedronGeometry(0.22 + R0() * 0.22, 1), mat(snowy ? 0xdfe4ea : 0x9a948e), [x, topH(x, z) + 0.05, z], [R0(), R0(), R0()], [1, 0.6, 1]).userData.real = 'rock'; }
  for (let i = 0; i < 5; i++) { const a = R0() * 6.28, rr = R0() * (POND.r - 0.6); const lp = add(world, new THREE.CircleGeometry(0.28, 16, 0.3, Math.PI * 1.85).rotateX(-Math.PI / 2), mat(0x4f9a3a, { side: THREE.DoubleSide }), [POND.x + Math.cos(a) * rr, POND_Y + 0.02, POND.z + Math.sin(a) * rr], [0, R0() * 6, 0], null, false);
    if (i < 2) add(world, new THREE.SphereGeometry(0.08, 10, 8), mat(0xffb3c8, { emissive: 0xff7aa0, emissiveIntensity: 0.15 }), [lp.position.x, POND_Y + 0.08, lp.position.z], [0, 0, 0], [1, 0.6, 1]); }
  // cattails
  for (let i = 0; i < 9; i++) { const a = 3.6 + R0() * 1.2, rr = POND.r - 0.1; const x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr; const h = 0.9 + R0() * 0.5;
    const ct = new THREE.Group(); ct.position.set(x, POND_Y, z); world.add(ct); add(ct, new THREE.CylinderGeometry(0.015, 0.02, h, 4), mat(0x6c8a3a), [0, h / 2, 0], [0, 0, 0], null, false); add(ct, new THREE.CapsuleGeometry(0.045, 0.18, 4, 8), mat(0x6b3f22), [0, h, 0]);
    const ph = R0() * 6; anim.push((t) => { ct.rotation.z = Math.sin(t * 1.5 + ph) * 0.06 * (0.5 + ENV.uWind.value * 2); }); }

  // ── hut with nest + ladder ──
  { const [hx, hy, hz] = atm(-4.2, -8.0); const hut = new THREE.Group(); hut.position.set(hx, hy - 0.05, hz); hut.rotation.y = 0.5; world.add(hut);
    const wt = woodTex('#a8784a', 14, true); wt.repeat.set(2, 1);
    add(hut, new THREE.CylinderGeometry(1.5, 1.6, 1.8, 28), aiTex(new THREE.MeshStandardMaterial({ map: wt, roughness: 0.9 }), 'logwall', { mode: 'uv', rep: [3, 0.55] }), [0, 0.9, 0]);
    const roofT = thatchTex(); const roofM = new THREE.MeshStandardMaterial({ map: roofT, roughness: 1, color: snowy ? 0xffffff : 0xffffff });
    if (!snowy) aiTex(roofM, 'thatch', { mode: 'uv', rep: [9, 2.2] }); add(hut, new THREE.ConeGeometry(2.25, 1.7, 28, 3), roofM, [0, 2.55, 0]);
    if (snowy) add(hut, new THREE.ConeGeometry(2.0, 1.1, 28, 1, true), mat(0xf6f8ff), [0, 2.85, 0]);
    add(hut, new THREE.TorusGeometry(2.05, 0.1, 6, 36), mat(0xb0874a), [0, 1.72, 0], [Math.PI / 2, 0, 0]);
    // door
    const doorS = new THREE.Shape(); doorS.moveTo(-0.38, 0); doorS.lineTo(-0.38, 0.75); doorS.absarc(0, 0.75, 0.38, Math.PI, 0, true); doorS.lineTo(0.38, 0); doorS.closePath();
    add(hut, new THREE.ExtrudeGeometry(doorS, { depth: 0.08, bevelEnabled: false }), mat(0x6e4325), [0, 0.02, 1.53], [0, 0, 0]);
    add(hut, new THREE.SphereGeometry(0.05, 8, 6), mat(0xf0c060, { metalness: 0.6, roughness: 0.3 }), [0.24, 0.6, 1.63]);
    const hutW = (lx, lz) => { const c = Math.cos(0.5), sn = Math.sin(0.5); const x = hx + lx * c + lz * sn, z = hz - lx * sn + lz * c; return [x, topH(x, z), z]; };
    // December: a wreath on the door + a little decorated tree beside the hut (bulbs glow at night, no extra lights)
    if (cal.december) {
      add(hut, new THREE.TorusGeometry(0.2, 0.065, 8, 20), mat(0x2f6b34, { roughness: 1 }), [0, 0.86, 1.67]);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; add(hut, new THREE.SphereGeometry(0.03, 6, 4), mat(0xd8323a), [Math.cos(a) * 0.2, 0.86 + Math.sin(a) * 0.2, 1.72], [0, 0, 0], null, false); }
      add(hut, new THREE.BoxGeometry(0.14, 0.08, 0.04), mat(0xd8323a), [0, 0.66, 1.72], [0, 0, 0.0], null, false);
      for (const sx of [-1, 1]) add(hut, new THREE.BoxGeometry(0.05, 0.14, 0.03), mat(0xd8323a), [sx * 0.05, 0.57, 1.72], [0, 0, sx * 0.4], null, false);
      const [tx, ty, tz] = hutW(2.3, 1.3); const xt = new THREE.Group(); xt.position.set(tx, ty, tz); world.add(xt);
      add(xt, new THREE.CylinderGeometry(0.08, 0.1, 0.3, 8), mat(0x5a3a22), [0, 0.15, 0]);
      const needles = mat(snowy ? 0x3d6e48 : 0x2e6a38, { roughness: 1 });
      [[0.62, 0.7, 0.5], [0.5, 0.6, 0.95], [0.36, 0.5, 1.35]].forEach(([r, h, y]) => add(xt, new THREE.ConeGeometry(r, h, 10), needles, [0, y, 0]));
      if (snowy) add(xt, new THREE.ConeGeometry(0.17, 0.16, 10), mat(0xf4f7ff), [0, 1.53, 0], [0, 0, 0], null, false);
      add(xt, new THREE.OctahedronGeometry(0.1, 0), (() => { const m = new THREE.MeshStandardMaterial({ color: 0xffe07a, emissive: 0xffc840, emissiveIntensity: 1 }); glow.push({ m, day: 0.6, night: 3 }); return m; })(), [0, 1.74, 0]);
      const bulbCols = [0xff4a4a, 0xffd24a, 0x4aa8ff, 0x7aff8a]; const bulbM = bulbCols.map((c) => { const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5, roughness: 0.4 }); glow.push({ m, day: 0.4, night: 2.6 }); return m; });
      const bg = new THREE.SphereGeometry(0.045, 6, 4); for (let i = 0; i < 16; i++) { const y = 0.35 + (i / 16) * 1.25, r = 0.6 * (1 - (y - 0.2) / 1.6) + 0.02, a = i * 2.4; add(xt, bg, bulbM[i % 4], [Math.cos(a) * r, y, Math.sin(a) * r], [0, 0, 0], null, false); }
      for (const [gx, gz, c] of [[0.42, 0.25, 0xd8323a], [-0.35, 0.38, 0x3a7ad8], [0.1, 0.55, 0xf0c040]]) add(xt, new THREE.BoxGeometry(0.2, 0.16, 0.2), mat(c), [gx, 0.08, gz], [0, gx * 3, 0]);
    }
    // Nov 5, Mochi's birthday: balloons tied by the door + a little cake on a stump
    if (cal.birthday) {
      const [bx, by, bz] = hutW(-1.5, 1.6); const bd = new THREE.Group(); bd.position.set(bx, by, bz); world.add(bd);
      add(bd, new THREE.CylinderGeometry(0.28, 0.32, 0.4, 12), mat(0x7a5232), [0, 0.2, 0]);
      add(bd, new THREE.CylinderGeometry(0.2, 0.2, 0.16, 18), mat(0xfff0f4), [0, 0.48, 0]); add(bd, new THREE.CylinderGeometry(0.205, 0.205, 0.04, 18), mat(0xff8ab0), [0, 0.54, 0]);
      const flame = new THREE.MeshStandardMaterial({ color: 0xffd070, emissive: 0xffa030, emissiveIntensity: 1 }); glow.push({ m: flame, day: 1, night: 3 });
      for (const [cx2, cz2, c] of [[0.07, 0, 0x6ab0ff], [-0.05, 0.06, 0xffd24a], [-0.03, -0.07, 0x9aff8a]]) { add(bd, new THREE.CylinderGeometry(0.012, 0.012, 0.1, 5), mat(c), [cx2, 0.61, cz2], [0, 0, 0], null, false); add(bd, new THREE.SphereGeometry(0.018, 5, 4), flame, [cx2, 0.68, cz2], [0, 0, 0], [1, 1.6, 1], false); }
      const string = new THREE.LineBasicMaterial({ color: 0xdddddd }); const balloons = [];
      [[0xff5a6a, 0.12, 0.0], [0x5ab0ff, -0.1, 0.12], [0xffd24a, 0.02, -0.14], [0x9a6aff, -0.16, -0.05]].forEach(([c, ox, oz], i) => {
        const b = new THREE.Group(); b.position.set(ox, 1.55 + i * 0.12, oz); bd.add(b); add(b, new THREE.SphereGeometry(0.17, 12, 10), mat(c, { roughness: 0.35 }), [0, 0, 0], [0, 0, 0], [1, 1.18, 1], false);
        const lgeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(-ox, -1.1 - i * 0.12, -oz)]); b.add(new THREE.Line(lgeo, string)); balloons.push(b); });
      anim.push((t) => balloons.forEach((b, i) => { b.rotation.z = Math.sin(t * 1.1 + i) * 0.08; b.rotation.x = Math.cos(t * 0.9 + i * 2) * 0.06; }));
    }
    // Oct 15–31: two carved jack-o'-lanterns flank the hut door (they glow at night)
    if (cal.halloween) {
      const jm = new THREE.MeshStandardMaterial({ color: 0x2a1406, emissive: 0xffa33a, emissiveIntensity: 1 }); glow.push({ m: jm, day: 0.5, night: 5 });
      for (const sx of [-1, 1]) { const s0 = 0.24; const [jx, jy, jz] = hutW(sx * 0.8, 1.95); const j = new THREE.Group(); j.position.set(jx, jy + s0 * 0.7, jz); j.rotation.y = 0.5 + sx * 0.25; world.add(j);
        add(j, new THREE.SphereGeometry(s0, 14, 10), mat(0xf07d1f, { roughness: 0.55 }), [0, 0, 0], [0, 0, 0], [1, 0.8, 1]); add(j, new THREE.CylinderGeometry(0.02, 0.03, 0.1, 5), mat(0x5a7a2a), [0, s0 * 0.85, 0]);
        for (const ex of [-1, 1]) add(j, new THREE.CircleGeometry(0.045, 3), jm, [ex * 0.08, 0.04, s0 * 0.97], [0, 0, Math.PI / 2], null, false);
        add(j, new THREE.PlaneGeometry(0.16, 0.04), jm, [0, -0.06, s0 * 0.96], [0, 0, 0], null, false); }
    }
    // round window that glows at night
    const winM = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb04a, emissiveIntensity: 0.0 }); glow.push({ m: winM, day: 0.15, night: 3.2 });
    for (const a of [-0.9, 0.95]) { add(hut, new THREE.CircleGeometry(0.28, 20), winM, [Math.sin(a) * 1.565, 1.15, Math.cos(a) * 1.565], [0, a, 0]); add(hut, new THREE.TorusGeometry(0.29, 0.05, 6, 20), mat(0x6e4325), [Math.sin(a) * 1.57, 1.15, Math.cos(a) * 1.57], [0, a, 0]); }
    const hl = new THREE.PointLight(0xffa850, 0, 7, 1.6); hl.position.set(0, 1.2, 2.0); hut.add(hl); lights.push({ l: hl, night: 6 });
    // nest on the roof
    const nest = new THREE.Group(); nest.position.set(0, 3.32, 0); hut.add(nest);
    const twig = aiTex(new THREE.MeshStandardMaterial({ map: thatchTex(), color: 0x9a6a3a, roughness: 1 }), 'thatch', { mode: 'uv', rep: [5, 1], tint: 0x9a7a52 });
    add(nest, new THREE.TorusGeometry(0.55, 0.22, 10, 24), twig, [0, 0.0, 0], [Math.PI / 2, 0, 0]);
    add(nest, new THREE.CylinderGeometry(0.5, 0.4, 0.2, 16), mat(0x6b4524), [0, -0.05, 0]);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; add(nest, new THREE.CylinderGeometry(0.015, 0.015, 0.5, 3), mat(0x7a5230), [Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6], [R0() - 0.5, a, 1.2 + R0() * 0.4], null, false); }
    if (snowy) add(nest, new THREE.TorusGeometry(0.55, 0.12, 6, 24), mat(0xf6f8ff), [0, 0.15, 0], [Math.PI / 2, 0, 0]);
    // little stone chimney with smoke
    add(hut, new THREE.CylinderGeometry(0.18, 0.22, 0.9, 8), mat(0x8c8580), [-0.95, 2.6, -0.45]);
    const smokeM = new THREE.MeshStandardMaterial({ color: 0xdedede, transparent: true, opacity: 0.5, roughness: 1, depthWrite: false });
    const puffs = []; for (let i = 0; i < 6; i++) { const p = add(hut, new THREE.SphereGeometry(0.16, 10, 8), smokeM.clone(), [-0.95, 3.1, -0.45], [0, 0, 0], null, false); puffs.push(p); }
    anim.push((t) => { puffs.forEach((p, i) => { const u = ((t * 0.25 + i / 6) % 1); p.position.set(-0.95 + u * 0.8 * (0.5 + ENV.uWind.value * 2), 3.1 + u * 2.2, -0.45 + Math.sin(u * 6 + i) * 0.15); p.scale.setScalar(0.6 + u * 2.2); p.material.opacity = 0.45 * (1 - u); }); });
    // ladder from ground to roof edge
    const lad = new THREE.Group(); lad.position.set(1.35, 0, -1.05); lad.rotation.y = -0.65; hut.add(lad);
    const lm = mat(0x8a5a32); const L = 3.3, tilt = -0.42;
    for (const s of [-0.28, 0.28]) add(lad, new THREE.CylinderGeometry(0.05, 0.05, L, 6), lm, [s, L / 2 * Math.cos(tilt), -L / 2 * Math.sin(tilt)], [tilt, 0, 0]);
    for (let i = 1; i < 9; i++) { const u = i / 9 * L; add(lad, new THREE.CylinderGeometry(0.035, 0.035, 0.6, 5), lm, [0, u * Math.cos(tilt), -u * Math.sin(tilt)], [0, 0, Math.PI / 2]); }
    // welcome mat + mailbox
    add(hut, new THREE.BoxGeometry(0.9, 0.02, 0.5), mat(0xc0563a), [0, 0.02, 1.95]);
    // his pictures on the hut wall (either side of the door)
    [-0.55, 0.55].forEach((a, k) => { const it = hangAt('hut', k); if (it) framed(hut, it, { w: 0.42, h: 0.52, pos: [Math.sin(a) * 1.6, 1.0, Math.cos(a) * 1.6], rot: [0, a, 0], style: k + 1, clickables }); });
    add(hut, new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5), mat(0x6e4325), [1.0, 0.45, 2.1]); add(hut, new THREE.BoxGeometry(0.3, 0.22, 0.4), mat(0x4aa3d8), [1.0, 0.95, 2.1]);
  }

  // ── Bitterroot trees (procedural: cottonwood / ponderosa / fir / aspen) ──
  // Big treehouse cottonwood keeps BIGTREE limb anchors (swing, owl, feeder, cabin).
  { const big = makeBigCottonwood2(BIGTREE, { season, snowy, seed: 3, lite: treeLite, tier }); big.position.set(BIGTREE.x, BIGTREE.y - 0.05, BIGTREE.z); world.add(big); bindSway(sways, big); }
  // (the old limb swing moved: the tiny swing now hangs under the treehouse deck, see wishes.js)
  if (season === 'fall') for (let i = 0; i < 26; i++) { const a = R0() * 6.28, rr = 1.7 + R0() * 2.2; const x = BIGTREE.x + Math.cos(a) * rr, z = BIGTREE.z + Math.sin(a) * rr; add(world, new THREE.CircleGeometry(0.09, 5).rotateX(-Math.PI / 2), mat([0xe58a2f, 0xf0b53a, 0xd4652c][i % 3], { side: THREE.DoubleSide }), [x, topH(x, z) + 0.02, z], [0, R0() * 6, 0], null, false); }

  function plantTree(maker, x, z, opts = {}) {
    const y = topH(x, z); const g = maker({ ...opts, season, snowy, lite: treeLite }); g.position.set(x, y - 0.05, z); world.add(g); bindSway(sways, g); TREE_SPOTS.push({ maker, g }); return g;
  }
  // island conifers: mix of ponderosa + Douglas fir
  [[-9.5, -7.5, 1.15, 'fir'], [-11, -4.5, 0.95, 'pine'], [-7.8, -10.3, 1.05, 'fir'], [12.4, -1.5, 0.85, 'pine'], [-12.5, 7.5, 0.9, 'fir'], [-9.2, 9.6, 1.05, 'pine'], [11.8, 9.0, 0.85, 'fir'], [1.5, 12.8, 0.85, 'pine'], [-13.8, 0.5, 0.8, 'fir'], [-10, 0.8, 0.75, 'pine'],
    [-4, -12.5, 0.95, 'fir'], [7.5, -11.5, 1.1, 'pine'], [13, -6.5, 0.9, 'fir'], [-6.5, 12.5, 0.95, 'pine'], [12.6, 4.2, 0.85, 'fir'], [-12.6, -1.5, 0.95, 'pine'], [0.5, -13.3, 0.85, 'fir'], [-2, 4.5, 0.8, 'pine'], [7.5, 2.0, 0.85, 'fir'], [-6.0, -4.0, 0.9, 'pine']]
    .map(([x, z, s, kind], i) => [x * K * SP, z * K * SP, s, kind, i]).filter(([x, z]) => clear(x, z, 2.6))
    .forEach(([x, z, s, kind, i]) => plantTree(kind === 'fir' ? makeFir : makePonderosa, x, z, { scale: s, seed: 10 + i }));

  // ── pumpkins (glowing jack-o-lanterns) + witch hat grave ──
  if (cal.patch === 'pumpkin') { const pm = new THREE.MeshStandardMaterial({ color: 0xf07d1f, roughness: 0.55 });
    const faceM = new THREE.MeshStandardMaterial({ color: 0x2a1406, emissive: 0xffa33a, emissiveIntensity: 1 }); glow.push({ m: faceM, day: cal.halloween ? 0.9 : 0.5, night: cal.halloween ? 6 : 2 }); // full glow for Oct 15–31
    const list = [[-7.4, 6.2, 0.62, true, 0.3], [-6.2, 7.1, 0.42, false, 0], [-8.3, 7.4, 0.48, true, -0.6], [-6.6, 5.5, 0.32, false, 0], [-7.9, 5.1, 0.38, true, 0.9], [-5.9, 6.4, 0.25, false, 0]];
    for (const [x0, z0, s, carved, yaw] of list) { const [x, z] = mv(x0, z0);
      const g = new THREE.Group(); g.position.set(x, topH(x, z) + s * 0.72, z); g.rotation.y = yaw + 0.8; world.add(g);
      const geo = new THREE.SphereGeometry(s, 40, 24); const p = geo.attributes.position; const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x); const rib = 1 - 0.07 * Math.pow(Math.abs(Math.cos(a * 5)), 0.5); v.x *= rib; v.z *= rib; v.y *= 0.78; if (v.y > s * 0.6) v.y -= (v.y - s * 0.6) * 0.5; p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals();
      add(g, geo, snowy ? new THREE.MeshStandardMaterial({ color: 0xf07d1f, roughness: 0.55 }) : pm);
      add(g, new THREE.CylinderGeometry(s * 0.06, s * 0.09, s * 0.35, 6), mat(0x5a7a2a), [0, s * 0.78, 0], [0.2, 0, 0.15]);
      if (snowy) add(g, new THREE.SphereGeometry(s * 0.82, 20, 8, 0, 6.29, 0, 0.9), mat(0xf6f8ff), [0, s * 0.02, 0], [0, 0, 0], null, false);
      if (carved) {
        const tri = (w, h) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath(); return new THREE.ShapeGeometry(sh); };
        const zf = s * 0.76;
        for (const sx of [-1, 1]) add(g, tri(s * 0.3, s * 0.26), faceM, [sx * s * 0.28, s * 0.12, zf * 0.95], [0, sx * 0.35, 0], null, false);
        const mouth = new THREE.Shape(); mouth.moveTo(-s * 0.4, 0); for (let i = 0; i <= 6; i++) { const u = i / 6; mouth.lineTo(-s * 0.4 + u * s * 0.8, (i % 2 ? -0.05 : 0.03) * s - Math.sin(u * Math.PI) * s * 0.12); } mouth.lineTo(s * 0.4, 0); mouth.quadraticCurveTo(0, -s * 0.42, -s * 0.4, 0);
        add(g, new THREE.ShapeGeometry(mouth), faceM, [0, -s * 0.12, zf * 0.98], [0, 0, 0], null, false);
      }
    }
    const pl = new THREE.PointLight(0xff8a2a, 0, 6, 1.5); { const [a, b] = mv(-7.1, 6.9); pl.position.set(a, topH(a, b) + 0.9, b); } world.add(pl); lights.push({ l: pl, night: cal.halloween ? 5 : 1.2 });
    // vines
    const vine = new THREE.CatmullRomCurve3([[-8.8, 6.6], [-8, 6.0], [-7.2, 6.8], [-6.4, 6.2], [-5.6, 6.9], [-5.2, 6.1]].map(([x0, z0]) => { const [x, z] = mv(x0, z0); return new THREE.Vector3(x, topH(x, z) + 0.05, z); }));
    add(world, new THREE.TubeGeometry(vine, 40, 0.03, 5), mat(0x4f7a2a), [0, 0, 0], [0, 0, 0], null, false);
    // R.I.P. witch hat (oct 31 – nov 1, 2026)
    const [gx, gz] = mv(-8.9, 4.7), gy = topH(gx, gz);
    add(world, new THREE.SphereGeometry(0.45, 16, 8, 0, 6.29, 0, 1.3), mat(0x6b4a2e), [gx, gy - 0.12, gz], [0, 0, 0], [1, 0.45, 0.7]);
    const flat = new THREE.Group(); flat.position.set(gx, gy + 0.12, gz); flat.rotation.set(0.05, 0.6, -0.08); world.add(flat);
    add(flat, new THREE.CylinderGeometry(0.4, 0.4, 0.03, 24), mat(0x3b2a5a)); add(flat, new THREE.ConeGeometry(0.2, 0.18, 20), mat(0x3b2a5a), [0.05, 0.09, 0], [0, 0, -0.9], [1, 1, 0.6]);
    add(flat, new THREE.CylinderGeometry(0.205, 0.215, 0.05, 20), mat(0xf2a63d), [0, 0.035, 0]);
    sign(world, ['RIP HAT', 'too powerful'], [gx - 0.6, gy, gz - 0.25], 0.9, 0.55);
  } else if (cal.patch) {
    // the rest of the year the patch grows something else: snow family (Dec–Feb), strawberries (Mar–May), sunflowers (Jun–Sep)
    const P0 = mv(-7.0, 6.3); const ring = (n, r0, r1) => Array.from({ length: n }, (_, i) => { const a = i * 2.39996, rr = r0 + (r1 - r0) * Math.sqrt((i + 0.5) / n); return [P0[0] + Math.cos(a) * rr, P0[1] + Math.sin(a) * rr, a]; });
    if (cal.patch === 'snowman') {
      const sm = mat(0xf4f7ff, { roughness: 0.95 }), coal = mat(0x1a1a1a), carrot = mat(0xf07d1f), scarfC = [0xd8323a, 0x3a7ad8, 0x6ab04a];
      [[-0.9, 0.2, 1.0], [0.3, -0.5, 0.75], [1.0, 0.5, 0.5]].forEach(([dx, dz, k], i) => { const x = P0[0] + dx * 1.2, z = P0[1] + dz * 1.2; const g = new THREE.Group(); g.position.set(x, topH(x, z), z); g.rotation.y = Math.atan2(-x, -z) + (i - 1) * 0.4; world.add(g);
        [[0.36, 0.3], [0.27, 0.8], [0.19, 1.18]].forEach(([r, yy]) => add(g, new THREE.SphereGeometry(r * k, 14, 10), sm, [0, yy * k, 0]));
        for (const ex of [-0.07, 0.07]) add(g, new THREE.SphereGeometry(0.025 * k, 6, 4), coal, [ex * k, 1.24 * k, 0.17 * k], [0, 0, 0], null, false);
        add(g, new THREE.ConeGeometry(0.035 * k, 0.18 * k, 6), carrot, [0, 1.18 * k, 0.25 * k], [Math.PI / 2, 0, 0], null, false);
        add(g, new THREE.TorusGeometry(0.22 * k, 0.05 * k, 6, 16), mat(scarfC[i]), [0, 1.0 * k, 0], [Math.PI / 2, 0, 0], null, false);
        add(g, new THREE.CylinderGeometry(0.1 * k, 0.12 * k, 0.12 * k, 10), mat(0x2a2a3a), [0, 1.42 * k, 0], [0, 0, 0.1], null, false); });
      const mg = new THREE.SphereGeometry(1, 10, 6, 0, 6.283, 0, Math.PI / 2); ring(10, 0.8, 3.4).forEach(([x, z], i) => add(world, mg, sm, [x, topH(x, z) - 0.02, z], [0, i, 0], [0.5 + (i % 3) * 0.2, 0.14, 0.4], false));
    } else if (cal.patch === 'strawberry') {
      const leaf = mat(0x3f8a34, { roughness: 0.9 }), berry = mat(0xd8223a, { roughness: 0.4 }), bloom = mat(0xfff6f0), soil = mat(0x5a3a24, { roughness: 1 });
      const lg = new THREE.SphereGeometry(0.2, 8, 5), bg = new THREE.SphereGeometry(0.045, 6, 5), fg = new THREE.CircleGeometry(0.04, 5);
      for (const [dx, dz, w, d] of [[-0.8, 0.2, 2.6, 0.7], [0.1, -0.8, 2.6, 0.7], [0.9, 0.9, 2.6, 0.7]]) { const x = P0[0] + dx * 1.3, z = P0[1] + dz * 1.3; add(world, new THREE.BoxGeometry(w, 0.12, d), soil, [x, topH(x, z) + 0.02, z], [0, 0.35 * dx, 0], null, false); }
      ring(15, 0.4, 3.0).forEach(([x, z, a], i) => { const g = new THREE.Group(); g.position.set(x, topH(x, z) + 0.08, z); world.add(g); add(g, lg, leaf, [0, 0.05, 0], [0, a, 0], [1.1, 0.45, 1.1], false);
        for (let k = 0; k < 3; k++) { const b = a + k * 2.1; add(g, bg, berry, [Math.cos(b) * 0.17, 0.12, Math.sin(b) * 0.17], [0, 0, 0], [1, 1.2, 1], false); }
        if (i % 3 === 0) add(g, fg, bloom, [0.05, 0.2, 0.02], [-Math.PI / 2, 0, 0], null, false); });
    } else {
      const stem = mat(0x4f7a2a), petal = mat(0xf6c01c, { roughness: 0.6 }), eye = mat(0x4a2f12, { roughness: 1 }), lf = mat(0x4a8a2c);
      const sg = new THREE.CylinderGeometry(0.03, 0.045, 1, 6), pg = new THREE.CircleGeometry(0.27, 14), cg2 = new THREE.CircleGeometry(0.11, 12), lg2 = new THREE.SphereGeometry(0.12, 6, 4);
      ring(9, 0.5, 3.0).forEach(([x, z, a], i) => { const h = 1.1 + (i % 4) * 0.28; const y = topH(x, z); const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.atan2(-x, -z) + (i % 3 - 1) * 0.3; world.add(g);
        add(g, sg, stem, [0, h / 2, 0], [0, 0, 0], [1, h, 1]); add(g, lg2, lf, [0.12, h * 0.4, 0], [0, 0, 0], [1.6, 0.25, 0.9], false); add(g, lg2, lf, [-0.12, h * 0.6, 0], [0, 0, 0], [1.6, 0.25, 0.9], false);
        const head = new THREE.Group(); head.position.set(0, h, 0.04); head.rotation.x = -0.25; g.add(head); add(head, pg, petal, [0, 0, 0], [0, 0, 0], null, false); add(head, cg2, eye, [0, 0, 0.012], [0, 0, 0], null, false);
        const back = add(head, pg, petal, [0, 0, -0.01], [0, Math.PI, 0], null, false); void back; });
    }
    sign(world, [cal.patch === 'snowman' ? 'SNOW FAMILY' : cal.patch === 'strawberry' ? 'STRAWBERRIES' : 'SUNFLOWERS'], (() => { const [a, b] = mv(-8.6, 5.2); return [a, topH(a, b), b]; })(), 0.9, 0.55);
  }

  // ── skate ramp (half-pipe) ──
  { const [x, y, z] = atm(9.6, 6.0); const ramp = new THREE.Group(); ramp.position.set(x, y - 0.05, z); ramp.rotation.y = -0.55; world.add(ramp);
    const sh = new THREE.Shape(); const W = 1.6, Rr = 1.1, flatW = 1.2; sh.moveTo(-flatW / 2 - Rr - 0.15, 0); sh.lineTo(-flatW / 2 - Rr - 0.15, Rr + 0.1); sh.lineTo(-flatW / 2 - Rr, Rr + 0.1);
    for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16) * Math.PI / 2; sh.lineTo(-flatW / 2 + Math.cos(a) * Rr, Rr + Math.sin(a) * Rr); }
    sh.lineTo(flatW / 2, 0);
    for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI / 2; sh.lineTo(flatW / 2 + Math.cos(a) * Rr, Rr + Math.sin(a) * Rr); }
    sh.lineTo(flatW / 2 + Rr + 0.15, Rr + 0.1); sh.lineTo(flatW / 2 + Rr + 0.15, 0); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: W * 2, bevelEnabled: false, curveSegments: 16 }); eg.translate(0, 0, -W);
    const wt = woodTex('#d0a36b', 10, false); wt.repeat.set(0.4, 0.4);
    add(ramp, eg, new THREE.MeshStandardMaterial({ map: wt, roughness: 0.7, color: 0xffffff })); // bare wood year-round — no winter frost tint on the riding surface
    for (const sx of [-1, 1]) add(ramp, new THREE.CylinderGeometry(0.06, 0.06, W * 2, 10), mat(0xb8c0c8, { metalness: 0.8, roughness: 0.3 }), [sx * (flatW / 2 + Rr), Rr + 0.1, 0], [Math.PI / 2, 0, 0]);
    // stencilled sign + tiny practice board
    { const pk = plank(['KICKFLIP ARC'], { width: 1.0, icon: '🛹', tone: 'blue', seed: 4 }); pk.position.set(0, 0.55, W + 0.03); ramp.add(pk); }
    const board = new THREE.Group(); board.position.set(-0.1, 0.06, 0.4); board.rotation.y = 0.4; ramp.add(board);
    add(board, new THREE.CapsuleGeometry(0.12, 0.45, 4, 10), mat(0xff5a5a), [0, 0.05, 0], [0, 0, Math.PI / 2], [1, 0.18, 1]);
    for (const a of [-0.24, 0.24]) for (const b of [-0.08, 0.08]) add(board, new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), mat(0xffee88), [a, 0.0, b], [Math.PI / 2, 0, 0]);
  }

  // ── art market stall + easel ──
  { const [x, y, z] = atm(-1.0, 9.9); const st = new THREE.Group(); st.position.set(x, y - 0.05, z); st.rotation.y = Math.PI + 0.05; world.add(st);
    const wm = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#b9855a', 6, false), roughness: 0.85 }), 'cabin', { tint: 0xe0c8a8 });
    add(st, new THREE.BoxGeometry(2.6, 0.9, 0.8), wm, [0, 0.45, 0.2]);
    add(st, new THREE.BoxGeometry(2.7, 0.06, 0.9), mat(0x8a5a32), [0, 0.92, 0.2]);
    for (const sx of [-1.25, 1.25]) for (const sz of [-0.2, 0.55]) add(st, new THREE.CylinderGeometry(0.05, 0.06, 2.3, 8), mat(0x7a5232), [sx, 1.15, sz]);
    const aw = stripes(['#ff6f6f', '#fff3e0'], 10, true, 256, 32);
    const awn = add(st, new THREE.PlaneGeometry(2.9, 1.2, 10, 1), new THREE.MeshStandardMaterial({ map: aw, side: THREE.DoubleSide, roughness: 0.8, color: snowy ? 0xf3f3ff : 0xffffff }), [0, 2.35, 0.55], [-1.15, 0, 0]);
    // scalloped awning edge
    for (let i = 0; i < 10; i++) add(st, new THREE.CircleGeometry(0.145, 12, Math.PI, Math.PI), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xfff3e0 : 0xff6f6f, side: THREE.DoubleSide }), [-1.305 + i * 0.29, 2.11, 1.05], [0, 0, 0], null, false);
    // sign
    { const pk = plank(["MOCHI'S ART"], { width: 1.3, icon: '🎨', tone: 'pine', seed: 5 }); pk.position.set(0, 1.95, -0.2); st.add(pk); }
    // prints from STATE.art on a back board + counter
    add(st, new THREE.BoxGeometry(2.5, 0.95, 0.05), mat(0x8a5a32), [0, 1.42, -0.2]);
    const mk = hangs.market.filter(Boolean);
    mk.forEach((it, i) => { const n = mk.length; const px = (i - (n - 1) / 2) * 0.48; framed(st, it, { w: 0.37, h: 0.46, pos: [px, 1.42, -0.165], style: 1, clickables }); });
    // string lights
    const bulbs = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46b, emissiveIntensity: 0.4 }); glow.push({ m: bulbs, day: 0.5, night: 3.5 });
    for (let i = 0; i < 11; i++) { const u = i / 10; add(st, new THREE.SphereGeometry(0.045, 8, 6), bulbs, [-1.25 + u * 2.5, 2.05 - Math.sin(u * Math.PI) * 0.18, 1.02], [0, 0, 0], null, false); }
    // real light from the string: a few warm point lights spread along it so the booth, prints and easel actually get lit
    for (const u of [0.15, 0.5, 0.85]) { const sl = new THREE.PointLight(0xffc46b, 0, 4.2, 1.4); sl.position.set(-1.25 + u * 2.5, 1.9 - Math.sin(u * Math.PI) * 0.18, 0.85); st.add(sl); lights.push({ l: sl, day: 0.15, night: 1.4 }); }
    // easel with work-in-progress
    const ez = new THREE.Group(); ez.position.set(1.85, 0, 1.0); ez.rotation.y = -0.6; st.add(ez); const em = mat(0x8a5a32);
    add(ez, new THREE.CylinderGeometry(0.03, 0.03, 1.8, 5), em, [-0.3, 0.88, 0], [0.12, 0, -0.15]); add(ez, new THREE.CylinderGeometry(0.03, 0.03, 1.8, 5), em, [0.3, 0.88, 0], [0.12, 0, 0.15]); add(ez, new THREE.CylinderGeometry(0.03, 0.03, 1.8, 5), em, [0, 0.85, -0.38], [-0.32, 0, 0]);
    add(ez, new THREE.BoxGeometry(0.7, 0.05, 0.1), em, [0, 0.7, 0.07]);
    const eIt = hangs.easel[0]; const last = eIt ? eIt.a : { kind: 'ocean', title: 'untitled', price: 0 };
    add(ez, new THREE.BoxGeometry(0.72, 0.86, 0.03), mat(0xf6f0e0), [0, 1.17, 0.07], [-0.12, 0, 0]);
    const easelM = new THREE.MeshStandardMaterial({ map: artTex(last.kind, 'work in progress', last.price), roughness: 0.75 });
    const em2 = add(ez, new THREE.PlaneGeometry(0.66, 0.8), easelM, [0, 1.17, 0.088], [-0.12, 0, 0], null, false); applyArtFile(last, easelM, 0.66 / 0.8); if (eIt) { em2.userData.artIndex = eIt.i; clickables.push(em2); }
    // paint palette + brush pots on counter
    add(st, new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16), mat(0xe8c89a), [-0.9, 0.96, 0.4]); [0xff5a5a, 0x4fb3e8, 0xffd34d, 0x5ac26a].forEach((c, i) => add(st, new THREE.SphereGeometry(0.035, 8, 6), mat(c), [-0.98 + i * 0.06, 0.99, 0.36 + (i % 2) * 0.07], [0, 0, 0], [1, 0.4, 1], false));
    add(st, new THREE.CylinderGeometry(0.08, 0.07, 0.18, 10), mat(0x4fb3e8), [0.9, 1.04, 0.4]); for (let i = 0; i < 3; i++) add(st, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 4), mat(0xc9a66b), [0.88 + i * 0.03, 1.2, 0.4], [0, 0, (i - 1) * 0.2], null, false);
  }

  // ── cap museum ──
  const caps = Math.max(0, Math.floor(state.caps || 0));
  { const [x, y, z] = atm(-8.5, -3.8); const mu = new THREE.Group(); mu.position.set(x, y - 0.05, z); mu.rotation.y = 0.85; world.add(mu);
    const wm = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#9a6a42', 5, true), roughness: 0.85 }), 'logwall', { mpt: 2.2, tint: 0xc8a888 });
    const W = 2.2, Hh = 2.0, D = 0.5; const rows = Math.max(3, Math.ceil(caps / 9));
    add(mu, new THREE.BoxGeometry(W, Hh, 0.06), wm, [0, Hh / 2, -D / 2]);
    for (const sx of [-1, 1]) add(mu, new THREE.BoxGeometry(0.08, Hh, D), wm, [sx * W / 2, Hh / 2, 0]);
    for (let r2 = 0; r2 <= rows; r2++) add(mu, new THREE.BoxGeometry(W, 0.06, D), wm, [0, 0.15 + r2 * ((Hh - 0.2) / rows), 0]);
    add(mu, new THREE.BoxGeometry(W + 0.3, 0.12, D + 0.2), mat(0x7a4a2a), [0, Hh + 0.05, 0]);
    { const pk = plank(['CAP MUSEUM', `${caps} shiny caps · est. 2026`], { width: 1.9, icon: '🧢', tone: 'cream', seed: 6 }); pk.position.set(0, Hh + 0.42, 0.04); mu.add(pk); }
    add(mu, new THREE.BoxGeometry(0.06, 0.4, 0.06), mat(0x7a4a2a), [-0.6, Hh + 0.25, 0]); add(mu, new THREE.BoxGeometry(0.06, 0.4, 0.06), mat(0x7a4a2a), [0.6, Hh + 0.25, 0]);
    // bottle caps (crimped)
    const capGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.035, 21, 1); { const p = capGeo.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const rr = Math.hypot(p.getX(i), p.getZ(i)); if (rr > 0.05) { const k = 1 + 0.08 * Math.cos(a * 21); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } capGeo.computeVertexNormals(); }
    const palette = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xffd166, 0x8ecae6, 0xc0c0c8, 0x06d6a0, 0xef476f, 0x9b5de5];
    const perRow = 9; const capM = palette.map((c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.75, roughness: 0.3 }));
    for (let i = 0; i < caps; i++) { const r2 = Math.floor(i / perRow), c = i % perRow; if (r2 >= rows) break;
      const isSon = i === 16; const cm = isSon ? new THREE.MeshStandardMaterial({ color: 0xffcf3a, metalness: 0.9, roughness: 0.2, emissive: 0x5a3a00, emissiveIntensity: 0.4 }) : capM[(i * 7) % capM.length];
      const cy = 0.15 + r2 * ((Hh - 0.2) / rows) + 0.12; add(mu, capGeo, cm, [-W / 2 + 0.2 + c * ((W - 0.4) / (perRow - 1)), cy, 0.02], [Math.PI / 2 - 0.25, 0, (R0() - 0.5) * 0.4], isSon ? 1.25 : 1, false);
      if (isSon) glow.push({ m: cm, day: 0.4, night: 1.6 }); }
    // pedestal for #17 (his son) in front
    add(mu, new THREE.CylinderGeometry(0.22, 0.26, 0.6, 12), mat(0xf2ead8), [1.45, 0.3, 0.55]);
    const son = add(mu, capGeo, new THREE.MeshStandardMaterial({ color: 0xffcf3a, metalness: 0.9, roughness: 0.2, emissive: 0xffa000, emissiveIntensity: 0.35 }), [1.45, 0.75, 0.55], [Math.PI / 2 - 0.3, 0, 0], 1.8);
    anim.push((t) => { son.rotation.z = t * 0.8; son.position.y = 0.76 + Math.sin(t * 2) * 0.03; });
    [-1, 1].forEach((sx, k) => { const it = hangAt('museum', k); if (it) framed(mu, it, { w: 0.34, h: 0.42, pos: [sx * (W / 2 + 0.045), 1.25, 0], rot: [0, sx * Math.PI / 2, 0], style: 3, clickables }); });
    add(mu, new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshStandardMaterial({ map: signTex(['#17 · my son'], { w: 256, h: 96, font: 'bold 40px sans-serif' }) }), [1.45, 0.42, 0.79], [0, 0, 0], null, false);
  }

  // ── squirrel's tree (cottonwood) ──
  const SQ = mv(10.0, -4.6); plantTree(makeCottonwood, SQ[0], SQ[1], { scale: 0.85, seed: 9, h: 3.6 });
  { const [x, y, z] = at(...SQ); add(world, new THREE.CircleGeometry(0.17, 16), mat(0x2a180c), [x - 0.32, y + 1.6, z + 0.2], [0, -1.1, 0], null, false);
    add(world, new THREE.BoxGeometry(0.9, 0.08, 0.7), mat(0x8a5a32), [x - 0.45, y + 2.55, z + 0.1]); // branch platform
    sign(world, ['NO KIWIS', '(esp. mochi)'], [x - 1.0, y, z + 0.95], -1.2, 0.6);
    for (let i = 0; i < 5; i++) { const a = R0() * 6.28; add(world, new THREE.SphereGeometry(0.06, 8, 6), mat(0x8a5a32), [x + Math.cos(a) * 0.9, topH(x, z) + 0.05, z + Math.sin(a) * 0.9], [0, 0, 0], [1, 1.2, 1], false); }
  }

  // ── garden ──
  { const [x, y, z] = atm(5.6, 9.4); const gd = new THREE.Group(); gd.position.set(x, y - 0.05, z); gd.rotation.y = -0.25; world.add(gd);
    const soil = mat(snowy ? 0xe8ecf4 : 0x5a3a24, { roughness: 1 });
    for (const bx of [-0.75, 0.75]) { add(gd, new THREE.BoxGeometry(1.2, 0.3, 2.2), mat(0x8a5a32), [bx, 0.15, 0]); add(gd, new THREE.BoxGeometry(1.05, 0.05, 2.05), soil, [bx, 0.31, 0]);
      for (let k = 0; k < 4; k++) { const pz = -0.75 + k * 0.5;
        if (bx < 0) { const cab = new THREE.Group(); cab.position.set(bx, 0.42, pz); gd.add(cab); add(cab, new THREE.SphereGeometry(0.17, 14, 10), mat(0x8cc56a), [0, 0, 0]); for (let l = 0; l < 5; l++) { const a = l / 5 * 6.28; add(cab, new THREE.SphereGeometry(0.15, 10, 6, 0, 6.29, 0, 1.2), mat(0x6aa84f, { side: THREE.DoubleSide }), [Math.cos(a) * 0.1, -0.03, Math.sin(a) * 0.1], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], null, false); } }
        else { for (const dx of [-0.22, 0.22]) { add(gd, new THREE.ConeGeometry(0.05, 0.14, 8), mat(0xf28a2a), [bx + dx, 0.36, pz], [Math.PI, 0, 0]); for (let l = 0; l < 3; l++) add(gd, new THREE.ConeGeometry(0.025, 0.3, 4), mat(0x5aa83a), [bx + dx + (l - 1) * 0.03, 0.5, pz], [0, 0, (l - 1) * 0.3], null, false); } }
      } }
    // sunflowers (late season, a bit droopy)
    for (const [sx, sz] of [[1.7, -0.9], [1.75, 0.0], [1.7, 0.9]]) { const h = 1.4 + R0() * 0.4; const f = new THREE.Group(); f.position.set(sx, 0, sz); gd.add(f);
      add(f, new THREE.CylinderGeometry(0.03, 0.04, h, 5), mat(0x5a8a2a), [0, h / 2, 0]); const head = new THREE.Group(); head.position.set(0, h, 0.08); head.rotation.x = 0.5; f.add(head);
      add(head, new THREE.CylinderGeometry(0.13, 0.13, 0.05, 16), mat(0x5a3a1a), [0, 0, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; add(head, new THREE.SphereGeometry(0.07, 6, 4), mat(0xf6c23a), [Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0], [0, 0, a], [1.6, 0.6, 0.3], false); }
      const ph = R0() * 6; anim.push((t) => { f.rotation.z = Math.sin(t * 1.2 + ph) * 0.05 * (0.4 + ENV.uWind.value * 2); }); }
    // little picket fence
    const picket = aiTex(new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.85 }), 'fence', { tint: 0xf6efe0, paint: 0.82, mpt: 0.7 }); // whitewashed boards: grain + knots show through the paint
    for (let i = 0; i < 9; i++) add(gd, new THREE.BoxGeometry(0.08, 0.5, 0.04), picket, [-1.6 + i * 0.4, 0.25, -1.3]);
    add(gd, new THREE.BoxGeometry(3.4, 0.06, 0.03), aiTex(new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.85 }), 'fence', { tint: 0xf6efe0, paint: 0.82, mpt: 0.7, rot: true }), [0, 0.36, -1.32]);
    add(gd, new THREE.CylinderGeometry(0.12, 0.14, 0.22, 12), mat(0x5aa0c8, { metalness: 0.5, roughness: 0.4 }), [-1.7, 0.11, 1.2]); add(gd, new THREE.CylinderGeometry(0.02, 0.03, 0.3, 6), mat(0x5aa0c8, { metalness: 0.5 }), [-1.55, 0.22, 1.2], [0, 0, -0.9]);
  }

  // ── lookout cliff ──
  { const cx = CLIFF.x - 0.2, cz = CLIFF.z + 0.1, cy = topH(cx, cz);
    const yaw = Math.atan2(TRAPPER_DIR.x, TRAPPER_DIR.y);
    // telescope pointing at Trapper Peak
    const tel = new THREE.Group(); tel.position.set(cx - 0.6, cy, cz - 1.0); tel.rotation.y = yaw; world.add(tel);
    for (const a of [0, 2.1, 4.2]) add(tel, new THREE.CylinderGeometry(0.025, 0.025, 1.0, 5), mat(0x7a5232), [Math.sin(a) * 0.18, 0.47, Math.cos(a) * 0.18], [Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35]);
    add(tel, new THREE.CylinderGeometry(0.07, 0.1, 0.7, 12), mat(0xc8a040, { metalness: 0.8, roughness: 0.3 }), [0, 1.0, 0.05], [Math.PI / 2 - 0.25, 0, 0]);
    sign(world, ['TRAPPER PEAK →'], [cx + 0.9, cy, cz - 0.8], yaw + Math.PI, 0.7);
    // log bench + boulders
    add(world, new THREE.CylinderGeometry(0.22, 0.22, 1.4, 12), mat(0x7a5232), [cx + 0.6, cy + 0.2, cz + 0.9], [0, yaw, Math.PI / 2]).userData.real = 'log';
    for (let i = 0; i < 6; i++) { const a = R0() * 6.28, rr = 1.2 + R0() * 1.4; const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; add(world, new THREE.DodecahedronGeometry(0.14 + R0() * 0.22, 1), mat(snowy ? 0xe0e4ea : 0x9a9088), [x, topH(x, z) + 0.05, z], [R0(), R0(), R0()], [1, 0.7, 1]).userData.real = 'rock'; }
    // tiny flag of conquest
    const flag = new THREE.Group(); flag.position.set(cx + 1.3, topH(cx + 1.3, cz - 1.4), cz - 1.4); world.add(flag);
    add(flag, new THREE.CylinderGeometry(0.02, 0.02, 1.3, 5), mat(0xdddddd), [0, 0.65, 0]);
    const fl = add(flag, new THREE.PlaneGeometry(0.5, 0.3, 6, 1), new THREE.MeshStandardMaterial({ map: signTex(['🥝 MINE'], { w: 256, h: 150, bg: '#ff6b8a', fg: '#fff', border: '#ff6b8a', font: 'bold 64px sans-serif' }), side: THREE.DoubleSide }), [0.25, 1.12, 0], [0, 0, 0], null, false);
    const fp = fl.geometry.attributes.position; const base = Float32Array.from(fp.array);
    anim.push((t) => { for (let i = 0; i < fp.count; i++) { const xx = base[i * 3] + 0.25; fp.setZ(i, Math.sin(t * 6 + xx * 9) * 0.05 * xx * (1 + ENV.uWind.value * 2)); } fp.needsUpdate = true; });
  }

  // ── picnic table + soda cooler ──
  { const [x, y, z] = atm(-3.2, 1.6); const pt = new THREE.Group(); pt.position.set(x, y - 0.03, z); pt.rotation.y = 0.3; world.add(pt);
    const wm = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#b88a5a', 5, false), roughness: 0.85 }), 'deck', { mpt: 1.4 });
    add(pt, new THREE.BoxGeometry(1.8, 0.07, 0.9), wm, [0, 0.75, 0]);
    for (const sz of [-0.75, 0.75]) add(pt, new THREE.BoxGeometry(1.8, 0.06, 0.3), wm, [0, 0.42, sz]);
    for (const sx of [-0.7, 0.7]) for (const s of [-1, 1]) add(pt, new THREE.BoxGeometry(0.07, 0.95, 0.07), mat(0x8a5a32), [sx, 0.4, s * 0.35], [s * 0.55, 0, 0]);
    add(pt, new THREE.BoxGeometry(1.0, 0.02, 0.6), new THREE.MeshStandardMaterial({ map: stripes(['#e8463c', '#fff4e0'], 8, true, 64, 64), roughness: 0.9 }), [0.2, 0.795, 0]);
    add(pt, new THREE.CylinderGeometry(0.04, 0.04, 0.16, 10), mat(0x4fb3e8, { metalness: 0.6, roughness: 0.3 }), [0.4, 0.88, 0.1]);
    add(pt, new THREE.BoxGeometry(0.6, 0.42, 0.42), mat(0xe8463c, { roughness: 0.5 }), [1.4, 0.21, 0.6], [0, 0.4, 0]);
    // signboard by the table with a picture on it
    { const it = hangAt('picnic', 0); if (it) { const sb = new THREE.Group(); sb.position.set(-1.5, 0, -0.6); sb.rotation.y = 0.5; pt.add(sb); for (const sx of [-0.35, 0.35]) add(sb, new THREE.CylinderGeometry(0.035, 0.04, 1.6, 6), mat(0x7a5232), [sx, 0.8, -0.03]);
      add(sb, new THREE.BoxGeometry(0.85, 0.95, 0.05), mat(0x8a5a32), [0, 1.15, -0.03]); framed(sb, it, { w: 0.55, h: 0.68, pos: [0, 1.15, 0.01], style: 0, clickables }); } } add(pt, new THREE.BoxGeometry(0.64, 0.08, 0.46), mat(0xf6f6f6, { roughness: 0.5 }), [1.4, 0.46, 0.6], [0, 0.4, 0]);
  }

  // ── wildflowers, mushrooms, rocks scattered ──
  { const fl = [0xffffff, 0xffd6e8, 0xfff07a, 0xc9b6ff, 0xff9aa2]; const stemG = new THREE.CylinderGeometry(0.01, 0.01, 0.25, 3); stemG.translate(0, 0.125, 0); const headG = new THREE.SphereGeometry(0.05, 6, 4);
    const N = snowy ? 0 : Math.round(420 * detail); const heads = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({ roughness: 0.8 }), N); const m4 = new THREE.Matrix4(); const c = new THREE.Color(); let k = 0;
    for (let i = 0; i < N * 4 && k < N; i++) { const a = R0() * 6.28, rr = Math.sqrt(R0()) * (ISLAND_R - 2); const x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (blocked(x, z)) continue; m4.makeTranslation(x, topH(x, z) + 0.2, z); heads.setMatrixAt(k, m4); heads.setColorAt(k, c.set(fl[k % fl.length])); k++; }
    heads.count = k; heads.dispose(); // old sphere flowers retired (wildflowers.js); loop kept so the R0 sequence below is unchanged
    for (let i = 0; i < 12; i++) { const a = R0() * 6.28, rr = 4 + R0() * 16; const x = Math.cos(a) * rr, z = Math.sin(a) * rr; if (blocked(x, z)) continue; const y = topH(x, z);
      add(world, new THREE.CylinderGeometry(0.04, 0.05, 0.15, 6), mat(0xf6efe0), [x, y + 0.07, z]); add(world, new THREE.SphereGeometry(0.11, 12, 6, 0, 6.29, 0, 1.6), mat(0xe8463c), [x, y + 0.14, z], [0, 0, 0], [1, 0.7, 1]); }
  }

  // ── wind-swaying meadow grass (instanced tufts, cheap; density follows quality + Grass slider) ──
  const grass = (() => {
    // Low/phone stays lean; Medium+ gets a denser Bitterroot meadow. Each instance is two crossed blades.
    const N = Math.round((mobile || lite ? 3400 : 15500 * 1.35 * (tier >= 3 ? 2.45 : tier >= 2 ? 1.65 : tier >= 1 ? 1.12 : 0.72)) * detail);
    const makeBlade = (w, h) => {
      const segs = 4; const pos = [], nor = [], uv = [];
      const pushStrip = (yaw, lean, outPos, outNor, outUv) => {
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        const pts = [];
        for (let row = 0; row <= segs; row++) {
          const yy = row / segs, y = yy * h * (1 - 0.08 * yy * yy), taper = 1 - yy * 0.92;
          const bend = yy * yy * lean; // natural arched grass blade curve
          const bx = -sn * bend, bz = cs * bend;
          pts.push([bx + (-w * 0.5 * taper) * cs, y, bz + (-w * 0.5 * taper) * sn, 0, yy], [bx + (w * 0.5 * taper) * cs, y, bz + (w * 0.5 * taper) * sn, 1, yy]);
        }
        for (let row = 0; row < segs; row++) {
          const i = row * 2; const quads = [pts[i], pts[i + 1], pts[i + 3], pts[i], pts[i + 3], pts[i + 2]];
          for (const q of quads) { outPos.push(q[0], q[1], q[2]); outNor.push(0, 1, 0); outUv.push(q[3], q[4]); }
        }
      };
      if (tier >= 2) {
        pushStrip(0, 0.09, pos, nor, uv);
        pushStrip(Math.PI / 3, 0.11, pos, nor, uv);
        pushStrip((2 * Math.PI) / 3, -0.09, pos, nor, uv);
      } else {
        pushStrip(0, 0.06, pos, nor, uv);
        pushStrip(Math.PI / 2, 0.06, pos, nor, uv);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return g;
    };
    const bg = makeBlade(0.075, 0.42);
    const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide });
    gm.onBeforeCompile = (sh) => { sh.uniforms.uTime = ENV.uTime; sh.uniforms.uWind = ENV.uWind;
      sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float hh = uv.y; vec4 ip = instanceMatrix[3];
        float gust = 0.07 + uWind * 0.42;
        float sway = sin(uTime * 1.7 + ip.x * 0.45 + ip.z * 0.33) * 0.55 + sin(uTime * 3.1 + ip.x * 1.1 + ip.z * 0.7) * 0.28 + sin(uTime * 5.2 + ip.z * 2.0) * 0.1;
        transformed.x += sway * hh * hh * gust;
        transformed.z += (cos(uTime * 1.55 + ip.z * 0.55 + ip.x * 0.2) * 0.55 + cos(uTime * 2.8 + ip.x * 0.9) * 0.2) * hh * hh * gust * 0.55;`);
      sh.vertexShader = 'varying float vGH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGH = uv.y;');
      sh.fragmentShader = 'varying float vGH;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.55, 1.14, vGH);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.08 * vGH * vGH;'); };
    const im = new THREE.InstancedMesh(bg, gm, N); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(); const c = new THREE.Color();
    const colA = new THREE.Color(0x4f7f30), colB = new THREE.Color(0x7da044), colC = new THREE.Color(0x6b8f4a), colD = new THREE.Color(0xc2b056), colE = new THREE.Color(0x3e6a28);
    if (season === 'fall') { colB.set(0x8a9a3c); colD.set(0xd2b24a); }
    else if (season === 'summer') { colA.set(0x447f2a); colB.set(0x6fa83c); colE.set(0x356a22); } // lush
    else if (season === 'spring') { colB.set(0x8cc052); colC.set(0x78a854); colD.set(0xb6c862); } // fresh, bright
    else if (season === 'winter') { colB.set(0x8a9468); colD.set(0xb8ae80); } // dormant (mostly under snow)
    const WINTER_STRAW = new THREE.Color(0x9a9468); // muted frosted straw / pale sage, not white
    let k = 0;
    for (let i = 0; i < N * 4 && k < N; i++) {
      const a = R0() * 6.28, rr = Math.sqrt(R0()) * (ISLAND_R + 1.2); const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr; if (rr > islandRadius(a) - 0.7) continue; if (blocked(cx, cz)) continue;
      const sl = Math.hypot(topH(cx + 0.2, cz) - topH(cx - 0.2, cz), topH(cx, cz + 0.2) - topH(cx, cz - 0.2)) / 0.4; if (sl > 0.75) continue;
      const clump = noise(cx * 0.32, cz * 0.32); if (R0() > 0.52 + clump * 0.55) continue;
      const deep = snowy ? smoothstep(-0.25, 0.55, noise(cx * 0.07 + 9, cz * 0.07 - 4)) : 0; // winter: where the snow is deep the grass is buried (sparser + shorter)
      if (snowy && R0() < 0.28 + deep * 0.5) continue;
      const tuft = 3 + (R0() * 5) | 0; // 3–7 blades per tuft
      const tuftCol = clump > 0.15 ? colB.clone().lerp(colC, R0()) : colA.clone().lerp(colE, R0() * 0.6);
      if (noise(cx * 0.09 + 5, cz * 0.09) > 0.35) tuftCol.lerp(colD, 0.35 + R0() * 0.35);
      for (let j = 0; j < tuft && k < N; j++) {
        const x = cx + (R0() - 0.5) * 0.28, z = cz + (R0() - 0.5) * 0.28;
        if (blocked(x, z)) continue;
        v.set(x, topH(x, z) - 0.02, z); q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, R0() * 6.28);
        const sc = (0.65 + R0() * 1.05) * (snowy ? 0.62 - deep * 0.3 : 1); s.set(sc * (0.75 + R0() * 0.45), sc * (0.75 + R0() * 0.85), sc * (0.75 + R0() * 0.45));
        m4.compose(v, q, s); im.setMatrixAt(k, m4);
        c.copy(tuftCol).lerp(colD, R0() * 0.18); if (snowy) { c.lerp(WINTER_STRAW, 0.35 + R0() * 0.3).multiplyScalar(0.8 + R0() * 0.18).lerp(snowC, 0.12 + deep * 0.3); } im.setColorAt(k, c); k++;
      }
    }
    im.count = k; im.receiveShadow = true; world.add(im); return im;
  })();
  function blocked(x, z) {
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.5) return true;
    for (const zn of ZONES) { if (zn.id === 'pond' || zn.id === 'cliff' || zn.id === 'beach' || zn.id === 'outmeadow' || zn.id === 'grove') continue; const pad = zn.id === 'shop' ? 3.2 : zn.id === 'dock' || zn.id === 'southdock' ? 3.2 : zn.id === 'meadow' ? 0.7 : zn.id === 'knoll' ? 1.2 : zn.id === 'picnic' ? 1.15 : 1.8; if (Math.hypot(x - zn.pos[0], z - zn.pos[1]) < pad) return true; }
    // skate ramp is a rotated box; the 1.8 circle misses the ends, where grass would poke through the wood
    { const zn = ZONES.find((z) => z.id === 'ramp'); if (zn) { const dx = x - zn.pos[0], dz = z - zn.pos[1], c = Math.cos(-0.55), s = Math.sin(-0.55); if (Math.abs(dx * c - dz * s) < 1.95 && Math.abs(dx * s + dz * c) < 1.7) return true; } }
    return false;
  }

  // sculpted organic boulder helper (replaces flat low-poly dodecahedrons on High/Ultra)
  function boulderGeo(rad, seed = 1) {
    const g = new THREE.IcosahedronGeometry(rad, tier >= 2 ? 2 : 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const n1 = noise(vx * 2.1 + seed * 7.3, vz * 2.1 - vy * 1.6 + seed * 3.1);
      const n2 = noise(vy * 4.3 - seed, vx * 4.3 + vz * 2.9);
      const s = 0.82 + 0.24 * n1 + 0.10 * n2;
      p.setXYZ(i, vx * s, vy * s, vz * s);
    }
    g.computeVertexNormals();
    return g;
  }
  const rockPbrMat = mat(snowy ? 0xbec6d0 : 0x8a857e, { roughness: 0.92 });
  rockPbrMat.userData.pbrRock = true;

  // ── river rocks, cobbles on the bars, driftwood, willows on the island banks ──
  for (let ri = 0; ri < RIVER_ROCKS.length; ri++) { const [rx, rz, rr] = RIVER_ROCKS[ri]; add(world, boulderGeo(rr, ri + 1), rockPbrMat, [rx, WATER_Y - 0.55 * rr + 0.3 * rr, rz], [R0(), R0(), R0()], [1.15, 0.72, 0.92]).userData.real = 'boulder'; }
  { const cob = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), 520); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(); const cc = new THREE.Color(); let k = 0;
    for (let i = 0; i < 9000 && k < 520; i++) { const a = R0() * 6.28; const R = islandRadius(a); const rr = R + R0() * islandSkirtD(a) * 0.7; const x = Math.cos(a) * rr, z = Math.sin(a) * rr; const y = groundOrShore(x, z); if (y < WATER_Y - 0.1 || y > WATER_Y + 0.6) continue;
      const s0 = 0.06 + R0() * 0.14; v.set(x, y + s0 * 0.3, z); q.setFromEuler(new THREE.Euler(R0() * 3, R0() * 3, R0() * 3)); sc.set(s0 * 1.3, s0 * 0.7, s0); m4.compose(v, q, sc); cob.setMatrixAt(k, m4); cob.setColorAt(k, cc.setHSL(0.08, 0.08 + R0() * 0.1, 0.45 + R0() * 0.3)); k++; }
    cob.count = k; cob.receiveShadow = true; cob.userData.real = 'pebble'; world.add(cob); }
  function groundOrShore(x, z) { const r = Math.hypot(x, z), th = Math.atan2(z, x), R = islandRadius(th); if (r <= R) return topH(x, z); return islandSkirtY(topH(Math.cos(th) * R, Math.sin(th) * R), Math.min(1, (r - R) / islandSkirtD(th)), th); }

  // ── High/Ultra natural ground clutter: snow-dusted evergreen juniper shrubs, sculpted rock clusters, shoreline sedge reeds ──
  if (!mobile && !lite && tier >= 2) {
    const RC = rng(707);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    // 1. Layered evergreen juniper shrubs (clear of paths, zones & skate ramp)
    const bushN = tier >= 3 ? 95 : 52;
    const bushGeo = new THREE.IcosahedronGeometry(0.42, 1);
    { const bp = bushGeo.attributes.position; for (let i = 0; i < bp.count; i++) { const bx = bp.getX(i), by = bp.getY(i), bz = bp.getZ(i);
      const bump = 0.78 + 0.34 * noise(bx * 5.2 + 2.1, bz * 5.2 + by * 3.4); bp.setXYZ(i, bx * bump, Math.max(-0.1, by * bump * 0.68 + 0.18), bz * bump); } bushGeo.computeVertexNormals(); }
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    bushMat.userData.foliage = true;
    addInstancedSway(bushMat, 0.04, 0.6);
    const bushIM = new THREE.InstancedMesh(bushGeo, bushMat, bushN * 3);
    let bk = 0;
    for (let i = 0; i < bushN * 14 && bk < bushN * 3 - 3; i++) {
      const a = RC() * 6.283, R = islandRadius(a), rr = Math.sqrt(RC()) * (R - 1.6);
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (blocked(x, z) || !clear(x, z, 2.2) || pathD(x, z) < 2.2) continue;
      const y = topH(x, z); if (y < WATER_Y + 0.45) continue;
      const baseS = 0.65 + RC() * 0.75;
      const lobes = 2 + ((RC() * 2) | 0);
      for (let j = 0; j < lobes && bk < bushN * 3; j++) {
        const ox = (RC() - 0.5) * 0.45 * baseS, oz = (RC() - 0.5) * 0.45 * baseS;
        const ls = baseS * (j === 0 ? 1.0 : 0.62 + RC() * 0.35);
        v.set(x + ox, topH(x + ox, z + oz) - 0.04, z + oz);
        q.setFromEuler(new THREE.Euler((RC() - 0.5) * 0.25, RC() * 6.28, (RC() - 0.5) * 0.25));
        sc.set(ls * (1 + RC() * 0.3), ls * (0.75 + RC() * 0.35), ls * (1 + RC() * 0.3));
        m4.compose(v, q, sc); bushIM.setMatrixAt(bk, m4);
        c.setHSL(0.30 + (RC() - 0.5) * 0.06, snowy ? 0.30 : 0.42, snowy ? 0.24 + RC() * 0.14 : 0.22 + RC() * 0.12);
        if (snowy && j === 0 && RC() < 0.55) c.lerp(snowC, 0.32);
        bushIM.setColorAt(bk, c); bk++;
      }
    }
    bushIM.count = bk; bushIM.castShadow = true; bushIM.receiveShadow = true; world.add(bushIM);

    // 2. Sculpted natural rock clusters on hillsides & edges
    const rkN = tier >= 3 ? 110 : 60;
    const rkGeo = boulderGeo(0.28, 19);
    const rkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90 });
    rkMat.userData.pbrRock = true;
    const rkIM = new THREE.InstancedMesh(rkGeo, rkMat, rkN);
    let rkk = 0;
    for (let i = 0; i < rkN * 14 && rkk < rkN; i++) {
      const a = RC() * 6.283, R = islandRadius(a), rr = (0.35 + 0.65 * Math.sqrt(RC())) * (R - 0.6);
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (blocked(x, z) || !clear(x, z, 2.0) || pathD(x, z) < 2.0) continue;
      const y = topH(x, z); if (y < WATER_Y + 0.2) continue;
      const s0 = 0.55 + RC() * 1.15;
      v.set(x, y + s0 * 0.05, z);
      q.setFromEuler(new THREE.Euler(RC() * 3, RC() * 6.28, RC() * 3));
      sc.set(s0 * (0.9 + RC() * 0.5), s0 * (0.45 + RC() * 0.35), s0 * (0.85 + RC() * 0.45));
      m4.compose(v, q, sc); rkIM.setMatrixAt(rkk, m4);
      c.setHSL(0.08 + (RC() - 0.5) * 0.04, 0.07 + RC() * 0.06, snowy ? 0.52 + RC() * 0.22 : 0.42 + RC() * 0.20);
      rkIM.setColorAt(rkk, c); rkk++;
    }
    rkIM.count = rkk; rkIM.castShadow = true; rkIM.receiveShadow = true; world.add(rkIM);

    // 3. Shoreline sedge / reed tufts hugging the riverbanks
    const rdN = tier >= 3 ? 340 : 180;
    const rdGeo = new THREE.ConeGeometry(0.035, 0.72, 4, 2); rdGeo.translate(0, 0.36, 0);
    const rdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
    addInstancedSway(rdMat, 0.09, 0.72);
    const rdIM = new THREE.InstancedMesh(rdGeo, rdMat, rdN);
    let rdk = 0;
    for (let i = 0; i < rdN * 12 && rdk < rdN; i++) {
      const a = RC() * 6.283, R = islandRadius(a), rr = R + (RC() - 0.2) * islandSkirtD(a) * 0.55;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (!clear(x, z, 1.4)) continue;
      const y = groundOrShore(x, z); if (y < WATER_Y - 0.08 || y > WATER_Y + 0.45) continue;
      const cl = 3 + ((RC() * 4) | 0);
      for (let j = 0; j < cl && rdk < rdN; j++) {
        const ox = (RC() - 0.5) * 0.35, oz = (RC() - 0.5) * 0.35;
        v.set(x + ox, y - 0.04, z + oz);
        q.setFromEuler(new THREE.Euler((RC() - 0.5) * 0.32, RC() * 6.28, (RC() - 0.5) * 0.32));
        const sh = 0.65 + RC() * 0.75; sc.set(1, sh, 1);
        m4.compose(v, q, sc); rdIM.setMatrixAt(rdk, m4);
        c.set(snowy ? 0x9c8e64 : 0x5c7c3e).offsetHSL((RC() - 0.5) * 0.04, 0, (RC() - 0.5) * 0.12);
        rdIM.setColorAt(rdk, c); rdk++;
      }
    }
    rdIM.count = rdk; rdIM.receiveShadow = true; world.add(rdIM);
  }
  { // driftwood
    const dw = [[-2.0, -18.5, 0.6], [3.5, 18.4, 2.2], [-15.5, -10, 1.2]].map(([x, z, y]) => [x * 1.45, z * 1.45, y]);
    for (const [x, z, yaw] of dw) { const y = groundOrShore(x, z); const g = new THREE.Group(); g.position.set(x, y + 0.12, z); g.rotation.y = yaw; world.add(g); add(g, new THREE.CylinderGeometry(0.13, 0.18, 2.4, 8), mat(0xb8a890), [0, 0, 0], [0, 0, Math.PI / 2 + 0.05]).userData.real = 'driftwood'; add(g, new THREE.CylinderGeometry(0.05, 0.07, 0.8, 5), mat(0xb8a890), [0.6, 0.15, 0.2], [0.6, 0, 1.0]).userData.realHide = 'driftwood'; }
  }
  function plantShore(maker, x, z, opts = {}) {
    const y = groundOrShore(x, z); const g = maker({ ...opts, season, snowy, lite: treeLite }); g.position.set(x, y - 0.05, z); world.add(g); bindSway(sways, g); TREE_SPOTS.push({ maker, g }); return g;
  }
  // willows / alders along the water
  [[-6.5, -13.2, 1.0], [-10.5, -11.5, 0.85], [12.6, 4.6, 0.9], [-2, 14.2, 0.95], [9.5, 11.6, 0.8], [-13.8, -6.8, 0.75], [4, -13.6, 0.9], [13.4, -3, 0.8], [-12, 10, 0.85]].map(([x, z, s]) => [x * K * SP, z * K * SP, s]).filter(([x, z]) => clear(x, z, 3)).forEach(([x, z, s], i) => plantShore(makeWillow, x, z, { scale: s, seed: 50 + i }));
  // island cottonwoods + a couple of aspens
  plantTree(makeCottonwood, -1.5 * K * SP, -11.8 * K * SP, { scale: 1.05, seed: 17, h: 3.4 });
  plantTree(makeAspen, 8.2 * K * SP, -8.5 * K * SP, { scale: 0.95, seed: 21 });
  [[-8.5, 3.2, 0.8], [5.5, 8.5, 0.75]].map(([x, z, s]) => [x * K * SP, z * K * SP, s]).filter(([x, z]) => clear(x, z, 2.2)).forEach(([x, z, s], i) => plantTree(makeAspen, x, z, { scale: s, seed: 30 + i }));

  // v4 outer ring: a mixed ponderosa / aspen / cottonwood grove (count follows Quality; Low stays lean)
  {
    const spots = [
      ['pine', -25.0, -26.5, 1.15], ['fir', -18.0, -32.7, 1.05], ['pine', -23.3, -32.0, 0.95],
      ['cotton', -17.3, -25.9, 1.08], ['aspen', -19.7, -23.1, 0.88], ['fir', -26.3, -23.3, 1.0],
      ['aspen', -15.1, -30.3, 0.82], ['pine', -21.3, -21.0, 0.9], ['cotton', -27.5, -28.9, 1.12],
      ['aspen', -23.7, -34.5, 0.78], ['fir', -15.9, -23.7, 0.92], ['pine', -19.1, -36.0, 1.02],
    ];
    const nG = (mobile || lite) ? 5 : tier >= 2 ? 12 : 8;
    spots.slice(0, nG).forEach(([kind, x, z, sc], i) => {
      if (!clear(x, z, 2.4)) return;
      const maker = kind === 'fir' ? makeFir : kind === 'pine' ? makePonderosa : kind === 'aspen' ? makeAspen : makeCottonwood;
      plantTree(maker, x, z, { scale: sc, seed: 80 + i, h: kind === 'cotton' ? 3.5 : undefined });
    });
  }
  // a few more willows on the new south / east banks
  [[8.5, 38.0, 0.9], [24.0, 32.0, 0.8], [-4.0, 37.5, 0.85], [26.0, 20.5, 0.78], [-24.5, -36.5, 0.82]].forEach(([x, z, sc], i) => {
    if (clear(x, z, 2.8)) plantShore(makeWillow, x, z, { scale: sc, seed: 90 + i });
  });

  // a quiet log bench in the ponderosa grove, looking out toward the river
  {
    const bx = GROVE.x + 2.2, bz = GROVE.z + 3.4, yaw = Math.atan2(GROVE.x, GROVE.z);
    const bench = new THREE.Group(); bench.position.set(bx, topH(bx, bz), bz); bench.rotation.y = yaw; world.add(bench);
    add(bench, new THREE.CylinderGeometry(0.2, 0.22, 1.7, 10), mat(0x7a5232), [0, 0.22, 0], [0, 0, Math.PI / 2]).userData.real = 'log';
    add(bench, new THREE.DodecahedronGeometry(0.16, 0), mat(0x9a9088), [-0.6, 0.08, 0], [0.4, 0.2, 0.1], [1, 0.7, 1]).userData.real = 'rock';
    add(bench, new THREE.DodecahedronGeometry(0.16, 0), mat(0x8e8a84), [0.6, 0.08, 0], [0.2, 0.5, 0.3], [1, 0.7, 1]).userData.real = 'rock';
  }

  // quiet overlook on the new knoll: log bench facing the river, a small cairn
  {
    const cx = KNOLL.x, cz = KNOLL.z;
    const yaw = Math.atan2(14, 12); // face the south-east river
    const bx = cx - 0.6, bz = cz - 0.2;
    const bench = new THREE.Group(); bench.position.set(bx, topH(bx, bz), bz); bench.rotation.y = yaw; world.add(bench);
    add(bench, new THREE.CylinderGeometry(0.2, 0.22, 1.55, 10), mat(0x7a5232), [0, 0.22, 0], [0, 0, Math.PI / 2]).userData.real = 'log';
    add(bench, new THREE.DodecahedronGeometry(0.16, 0), mat(0x9a9088), [-0.55, 0.08, 0], [0.4, 0.2, 0.1], [1, 0.7, 1]).userData.real = 'rock';
    add(bench, new THREE.DodecahedronGeometry(0.16, 0), mat(0x8e8a84), [0.55, 0.08, 0], [0.2, 0.5, 0.3], [1, 0.7, 1]).userData.real = 'rock';
    const crx = cx + 1.4, crz = cz + 1.4;
    let cy2 = 0; const cairn = new THREE.Group(); cairn.position.set(crx, topH(crx, crz), crz); world.add(cairn);
    for (const rr of [0.22, 0.18, 0.14]) { add(cairn, new THREE.DodecahedronGeometry(rr, 1), mat(0x9a948e), [0, cy2 + rr * 0.55, 0], [rr, rr * 2, 0], [1, 0.65, 1]).userData.real = 'rock'; cy2 += rr * 1.15; }
    const sx = cx + 1.1, sz = cz + 2.6; sign(world, ['THE RIVER →'], [sx, topH(sx, sz), sz], yaw + 0.15, 0.65);
  }

  buildShop(); buildCampfire(); buildMeadow(); buildDock(); buildFish2(); const music = buildMusic();

  // ── Art Shop: open-front gallery shack, his pictures inside + two outside by the door ──
  function buildShop() {
    const [x, , z] = at(SHOP.x, SHOP.z); let y = -9; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) y = Math.max(y, topH(x + i * 0.45, z + j * 0.45));
    const sh = new THREE.Group(); sh.position.set(x, y - 0.03, z); sh.rotation.y = SHOP.yaw; world.add(sh);
    const { w: W, d: D, h: H } = SHOP; const wall = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#c9a27a', 10, true), roughness: 0.9 }), 'cabin', { tint: 0xfbeee2 }); const trim = mat(0x7a4a2a);
    const plaster = mat(0xf7efe2, { roughness: 0.95 });
    add(sh, new THREE.BoxGeometry(W + 0.3, 0.16, D + 0.3), aiTex(new THREE.MeshStandardMaterial({ color: 0x9a6a42, roughness: 0.85 }), 'deck', { mpt: 1.4, tint: 0xd8c0a0 }), [0, 0.0, 0]); // floor deck
    add(sh, new THREE.BoxGeometry(W, H, 0.12), wall, [0, H / 2, -D / 2]); add(sh, new THREE.BoxGeometry(W - 0.2, H - 0.2, 0.02), plaster, [0, H / 2 + 0.05, -D / 2 + 0.07], [0, 0, 0], null, false);
    for (const sx of [-1, 1]) { add(sh, new THREE.BoxGeometry(0.12, H, D), wall, [sx * W / 2, H / 2, 0]); add(sh, new THREE.BoxGeometry(0.02, H - 0.2, D - 0.2), plaster, [sx * (W / 2 - 0.07), H / 2 + 0.05, 0], [0, 0, 0], null, false);
      add(sh, new THREE.BoxGeometry(W / 2 - 1.0, H, 0.12), wall, [sx * (W / 4 + 0.5), H / 2, D / 2]); }
    add(sh, new THREE.BoxGeometry(2.0, 0.35, 0.14), wall, [0, H - 0.17, D / 2]); // lintel
    // gable roof
    const rl = Math.hypot(W / 2 + 0.35, 1.0); const ra = Math.atan2(1.0, W / 2 + 0.35); const roofM = new THREE.MeshStandardMaterial({ map: shingleTex(snowy ? '#eef2fa' : '#c0563a', 10), roughness: 0.85 }); roofM.map = roofM.map.clone(); roofM.map.wrapS = roofM.map.wrapT = THREE.RepeatWrapping; roofM.map.repeat.set(2.5, 1.6); if (!snowy) aiTex(roofM, 'shingles', { rot: true }); roofM.map.needsUpdate = true;
    for (const sx of [-1, 1]) add(sh, new THREE.BoxGeometry(rl, 0.1, D + 0.7), roofM, [sx * (W / 4 + 0.09), H + 0.5, 0], [0, 0, -sx * ra]);
    const gab = new THREE.Shape(); gab.moveTo(-W / 2, 0); gab.lineTo(W / 2, 0); gab.lineTo(0, 1.0); gab.closePath();
    for (const sz of [-1, 1]) add(sh, new THREE.ShapeGeometry(gab), aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#c9a27a', 10, true), side: THREE.DoubleSide }), 'cabin', { tint: 0xfbeee2 }), [0, H, sz * D / 2]);
    { const pk = plank(["MOCHI'S ART SHOP", 'no refunds · yes hugs'], { width: 1.9, icon: '🖼️', tone: 'oak', seed: 7 }); pk.position.set(0, H + 0.42, D / 2 + 0.04); sh.add(pk); }
    // pictures: back wall 3, side walls 2 each, outside front 2
    const sl = (k) => hangAt('shop', k); let k = 0; const ins = 0.09;
    [-1.4, 0, 1.4].forEach((px) => { const it = sl(k++); if (it) framed(sh, it, { w: 0.82, h: 1.02, pos: [px, 1.45, -D / 2 + ins], style: k, clickables }); });
    for (const sx of [-1, 1]) [-0.75, 0.75].forEach((pz) => { const it = sl(k++); if (it) framed(sh, it, { w: 0.62, h: 0.78, pos: [sx * (W / 2 - ins), 1.45, pz], rot: [0, -sx * Math.PI / 2, 0], style: k, clickables }); });
    [-1, 1].forEach((sx) => { const it = sl(k++); if (it) framed(sh, it, { w: 0.5, h: 0.62, pos: [sx * (W / 4 + 0.5), 1.4, D / 2 + 0.075], style: k, clickables }); });
    // little price tags + a bench to sit and stare at art
    add(sh, new THREE.BoxGeometry(1.4, 0.08, 0.4), mat(0x8a5a32), [0, 0.45, 0.2]); for (const sx of [-0.55, 0.55]) add(sh, new THREE.BoxGeometry(0.08, 0.4, 0.34), mat(0x6b4325), [sx, 0.24, 0.2]);
    // lamp inside, warm at night
    const bulb = new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46b, emissiveIntensity: 0.4 }); glow.push({ m: bulb, day: 0.6, night: 5 });
    add(sh, new THREE.SphereGeometry(0.12, 12, 8), bulb, [0, H - 0.25, -0.2], [0, 0, 0], null, false); add(sh, new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), mat(0x333333), [0, H, -0.2], [0, 0, 0], null, false);
    const L = new THREE.PointLight(0xffc070, 0, 7, 1.5); L.position.set(0, H - 0.5, 0); sh.add(L); lights.push({ l: L, night: 5 });
    // potted plants by the door
    for (const sx of [-1.3, 1.3]) { add(sh, new THREE.CylinderGeometry(0.18, 0.14, 0.3, 10), mat(0xc0563a), [sx, 0.22, D / 2 + 0.45]); add(sh, new THREE.IcosahedronGeometry(0.26, 1), mat(snowy ? 0xdfe8dc : 0x4f9a3a), [sx, 0.55, D / 2 + 0.45]); }
  }

  // ── campfire with log seats (warm at night, Mochi likes it when it's cold) ──
  function buildCampfire() {
    const [x, y, z] = at(12.5 * SP, 1.5 * SP); const cf = new THREE.Group(); cf.position.set(x, y - 0.03, z); world.add(cf); cf.userData.realSpot = 'firepit';
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; add(cf, new THREE.DodecahedronGeometry(0.16, 0), mat(snowy ? 0xd8dde4 : 0x8a8580), [Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62], [i, i * 2, 0], [1.2, 0.7, 1]).userData.realHide = 'firepit'; }
    for (let i = 0; i < 4; i++) add(cf, new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6), mat(0x5a3a22), [0, 0.18, 0], [Math.PI / 2 - 0.5, i * 1.57, 0]);
    const fm = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a1a, emissiveIntensity: 2.5, transparent: true, opacity: 0.9, depthWrite: false }); fm.userData.lamp = 'fire'; cf.name = 'campfire';
    const fl = []; for (let i = 0; i < 4; i++) { const f = add(cf, new THREE.ConeGeometry(0.18 - i * 0.03, 0.6, 7), fm, [Math.cos(i * 2) * 0.08, 0.4, Math.sin(i * 2) * 0.08], [0, 0, 0], null, false); fl.push(f); }
    const L = new THREE.PointLight(0xff8a30, 2, 9, 1.6); L.position.set(0, 0.8, 0); L.name = 'campfireLight'; cf.add(L); cf.userData.flames = fl;
    anim.push((t) => { fl.forEach((f, i) => { f.scale.set(1, 0.8 + 0.35 * Math.abs(Math.sin(t * 9 + i * 1.7)), 1); f.rotation.y = t * (1 + i); }); L.intensity = (1.2 + 0.5 * Math.sin(t * 17) * Math.sin(t * 7)) * (1 + 3 * nightNow); });
    for (const a of [0.4, 2.3, 4.2]) { const lg = add(cf, new THREE.CylinderGeometry(0.2, 0.2, 1.3, 10), mat(0x7a5232), [Math.cos(a) * 1.7, 0.2, Math.sin(a) * 1.7], [0, -a, Math.PI / 2]); }
    // marshmallow on a stick
    add(cf, new THREE.CylinderGeometry(0.01, 0.01, 1.1, 4), mat(0xc9a66b), [0.9, 0.55, 0.3], [0, 0.3, 1.1], null, false); add(cf, new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), mat(0xfff6e8), [0.43, 0.75, 0.15], [0, 0, 1.1]);
  }

  // ── wildflower meadow + beehive ──
  function buildMeadow() {
    const cx = -1.5 * SP, cz = -7.5 * SP; const N = snowy ? 0 : Math.round(260 * detail);
    const fl = [0xffffff, 0xfff07a, 0xff9aa2, 0xc9b6ff, 0xffb347, 0x9ad0ff]; const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshStandardMaterial({ roughness: 0.8 }), Math.max(1, N));
    const m4 = new THREE.Matrix4(); const c = new THREE.Color(); let k = 0;
    for (let i = 0; i < N; i++) { const a = R0() * 6.28, rr = Math.sqrt(R0()) * 3.6; const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; m4.makeTranslation(x, topH(x, z) + 0.18 + R0() * 0.1, z); heads.setMatrixAt(k, m4); heads.setColorAt(k, c.set(fl[k % fl.length])); k++; }
    heads.count = k; heads.dispose(); // meadow flowers now come from wildflowers.js
    const [hx, hy, hz] = at(cx - 1.2, cz - 1.0); const hv = new THREE.Group(); hv.position.set(hx, hy, hz); hv.rotation.y = 0.6; world.add(hv);
    for (const sx of [-0.2, 0.2]) add(hv, new THREE.BoxGeometry(0.06, 0.5, 0.06), mat(0x7a5232), [sx, 0.25, 0]);
    [0, 1, 2].forEach((i) => add(hv, new THREE.BoxGeometry(0.6 - i * 0.04, 0.24, 0.5 - i * 0.04), mat(i % 2 ? 0xf6c23a : 0xf2e2b0), [0, 0.62 + i * 0.25, 0]));
    add(hv, new THREE.BoxGeometry(0.7, 0.06, 0.6), mat(0xc0563a), [0, 1.0, 0]);
    const bees = []; for (let i = 0; i < 5; i++) { const b = add(world, new THREE.SphereGeometry(0.035, 6, 4), mat(0xffcc33, { emissive: 0x332200 }), [hx, hy + 1, hz], [0, 0, 0], [1.3, 1, 1], false); bees.push(b); }
    anim.push((t) => bees.forEach((b, i) => { const a = t * (0.9 + i * 0.2) + i * 1.3; b.position.set(hx + Math.cos(a) * (0.8 + i * 0.35), hy + 0.8 + 0.3 * Math.sin(t * 3 + i), hz + Math.sin(a * 1.3) * (0.8 + i * 0.3)); }));
    if (0) sign(world, ['BEES', '(they are cool)'], [cx + 2.4, topH(cx + 2.4, cz + 1.6), cz + 1.6], 2.4, 0.55);
  }

  // ── fishing dock on the river side ──
  function buildDock() {
    const dk = new THREE.Group(); dk.name = 'dock'; dk.position.set(DOCK.x0, DOCK.y, DOCK.z0); dk.rotation.y = Math.atan2(DOCK.dx, DOCK.dz); world.add(dk);
    const pm = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#a47a50', 3, true), roughness: 0.9 }), 'fence', { rot: true, tint: 0xd0c0a8 }); const n = Math.round(DOCK.len / 0.32);
    for (let i = 0; i < n; i++) add(dk, new THREE.BoxGeometry(DOCK.w, 0.07, 0.28), pm, [0, -0.04, 0.16 + i * 0.32], [0, 0, (R0() - 0.5) * 0.03]);
    for (let i = 0; i <= 3; i++) for (const sx of [-1, 1]) add(dk, new THREE.CylinderGeometry(0.08, 0.09, 2.6, 8), mat(0x6b4a33), [sx * (DOCK.w / 2 - 0.05), -1.1 + (i === 3 ? 0.35 : 0), 0.3 + i * (DOCK.len - 0.6) / 3]);
    // lantern post at the end, bucket + rod
    add(dk, new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), mat(0x6b4a33), [0.7, 0.62, DOCK.len - 0.3]);
    const lm = new THREE.MeshStandardMaterial({ color: 0xffd486, emissive: 0xffb04a, emissiveIntensity: 0.3 }); lm.userData.dockLamp = true; glow.push({ m: lm, day: 0.25, night: 1.25 }); /* night used to be 5 and bloomed into a huge glare */
    /* a proper little lantern (it used to be a plain cream cube that read as a blank board): amber glass, dark cap + base, corner bars */
    { const lz = DOCK.len - 0.3, ly = 1.35, dm = mat(0x3a2a1a);
      add(dk, new THREE.BoxGeometry(0.15, 0.2, 0.15), lm, [0.7, ly, lz]);
      add(dk, new THREE.BoxGeometry(0.22, 0.035, 0.22), dm, [0.7, ly - 0.115, lz]);
      add(dk, new THREE.ConeGeometry(0.17, 0.12, 4), dm, [0.7, ly + 0.16, lz], [0, Math.PI / 4, 0]);
      add(dk, new THREE.SphereGeometry(0.025, 6, 5), dm, [0.7, ly + 0.23, lz]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(dk, new THREE.BoxGeometry(0.018, 0.2, 0.018), dm, [0.7 + sx * 0.078, ly, lz + sz * 0.078]); } const L = new THREE.PointLight(0xffb060, 0, 4.2, 1.8); L.name = 'dockLight'; L.position.set(0.7, 1.4, DOCK.len - 0.3); dk.add(L); lights.push({ l: L, night: 0.8 });
    add(dk, new THREE.CylinderGeometry(0.14, 0.11, 0.24, 10), mat(0x5aa0c8, { metalness: 0.5, roughness: 0.4 }), [-0.5, 0.12, DOCK.len - 0.8]);
    add(dk, new THREE.CylinderGeometry(0.012, 0.018, 2.2, 4), mat(0x3a2a1a), [-0.7, 0.95, DOCK.len - 1.8], [0, 0, -0.75], null, false).userData.decorRod = true; /* leans out over the water, clear of the walkway and the plank underside */
    // rowboat tied alongside
    const bt = new THREE.Group(); bt.position.set(DOCK.w / 2 + 0.8, WATER_Y - DOCK.y + 0.05, DOCK.len * 0.6); dk.add(bt);
    add(bt, new THREE.SphereGeometry(0.6, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0x3f7fb5, { side: THREE.DoubleSide }), [0, 0.25, 0], [0, 0, 0], [0.75, 0.55, 1.9]);
    add(bt, new THREE.BoxGeometry(1.0, 0.05, 0.22), mat(0x8a5a32), [0, 0.32, 0]); add(bt, new THREE.TorusGeometry(1, 0.04, 6, 32), mat(0x2f5f8a), [0, 0.3, 0], [Math.PI / 2, 0, 0], [0.45, 1.14, 1]);
    anim.push((t) => { bt.position.y = WATER_Y - DOCK.y + 0.05 + Math.sin(t * 1.3) * 0.03; bt.rotation.z = Math.sin(t * 0.9) * 0.04; });
    // a picture on a board at the land end
    const it = hangAt('dock', 0); if (it) { const sb = new THREE.Group(); sb.position.set(-DOCK.w / 2 - 0.05, 0, 0.6); sb.rotation.y = Math.PI / 2; /* picture faces the walkway (it used to face the water, so walkers saw its blank cream back) */ dk.add(sb); add(sb, new THREE.BoxGeometry(0.7, 0.85, 0.05), mat(0x8a5a32), [0, 1.0, -0.03]); add(sb, new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), mat(0x6b4a33), [0, 0.6, -0.08]); framed(sb, it, { w: 0.48, h: 0.6, pos: [0, 1.0, 0.0], style: 2, clickables }); }
  }

  function buildFish2() {
    const dk = new THREE.Group(); dk.position.set(FISH2.x0, FISH2.y, FISH2.z0); dk.rotation.y = Math.atan2(FISH2.dx, FISH2.dz); world.add(dk);
    const pm = aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#a47a50', 3, true), roughness: 0.9 }), 'fence', { rot: true, tint: 0xd0c0a8 });
    const n = Math.round(FISH2.len / 0.32);
    for (let i = 0; i < n; i++) add(dk, new THREE.BoxGeometry(FISH2.w, 0.07, 0.28), pm, [0, -0.04, 0.16 + i * 0.32], [0, 0, (R0() - 0.5) * 0.03]);
    for (let i = 0; i <= 2; i++) for (const sx of [-1, 1]) add(dk, new THREE.CylinderGeometry(0.07, 0.08, 2.2, 8), mat(0x6b4a33), [sx * (FISH2.w / 2 - 0.04), -0.95, 0.25 + i * (FISH2.len - 0.5) / 2]);
    add(dk, new THREE.CylinderGeometry(0.13, 0.1, 0.22, 10), mat(0x5aa0c8, { metalness: 0.5, roughness: 0.4 }), [-0.38, 0.11, FISH2.len - 0.55]);
    add(dk, new THREE.CylinderGeometry(0.012, 0.018, 1.8, 4), mat(0x3a2a1a), [-0.4, 0.55, FISH2.len - 0.2], [0.95, 0, 0.08], null, false).userData.decorRod = true;
    add(dk, new THREE.DodecahedronGeometry(0.22, 1), mat(0x9a948e), [0.55, 0.05, 0.15], [0.3, 0.5, 0.2], [1, 0.65, 1]).userData.real = 'rock';
    add(dk, new THREE.DodecahedronGeometry(0.16, 0), mat(0x8e8a84), [0.72, 0.02, 0.45], [0.2, 0.8, 0.1], [1, 0.7, 1]).userData.real = 'rock';
    const sx = FISH2.x0 - FISH2.dz * 1.1, sz = FISH2.z0 + FISH2.dx * 1.1;
    sign(world, ['FISHING'], [sx, topH(sx, sz), sz], Math.atan2(FISH2.dx, FISH2.dz) + 0.2, 0.6);
  }

  // ── music corner: stage, drum, uke, keys, mic ──
  function buildMusic() {
    const [x, y, z] = at(MUSIC.x, MUSIC.z); const mc = new THREE.Group(); mc.position.set(x, y - 0.04, z); mc.rotation.y = Math.atan2(-MUSIC.x, -MUSIC.z); world.add(mc);
    add(mc, new THREE.CylinderGeometry(1.5, 1.6, 0.2, 24), aiTex(new THREE.MeshStandardMaterial({ map: woodTex('#b98a5a', 8, false), roughness: 0.8 }), 'deck'), [0, 0.1, 0]);
    // drum
    const drum = new THREE.Group(); drum.position.set(-0.6, 0.2, -0.3); mc.add(drum);
    add(drum, new THREE.CylinderGeometry(0.38, 0.38, 0.45, 24), mat(0xd23c3c, { roughness: 0.4 }), [0, 0.42, 0]); add(drum, new THREE.CylinderGeometry(0.385, 0.385, 0.02, 24), mat(0xf6efe0), [0, 0.655, 0]);
    add(drum, new THREE.CylinderGeometry(0.3, 0.3, 0.02, 20), mat(0xc8a040, { metalness: 0.8, roughness: 0.3 }), [0.55, 0.95, 0.1], [0.2, 0, 0.1]); add(drum, new THREE.CylinderGeometry(0.015, 0.015, 0.9, 5), mat(0x777777), [0.55, 0.5, 0.1]);
    // ukulele on a stand
    const uke = new THREE.Group(); uke.position.set(0.7, 0.2, -0.5); uke.rotation.set(-0.3, -0.4, 0); mc.add(uke);
    add(uke, new THREE.SphereGeometry(0.16, 16, 12), mat(0xd9a05a), [0, 0.35, 0], [0, 0, 0], [1, 1.1, 0.35]); add(uke, new THREE.SphereGeometry(0.12, 16, 12), mat(0xd9a05a), [0, 0.55, 0], [0, 0, 0], [1, 1, 0.35]);
    add(uke, new THREE.BoxGeometry(0.05, 0.45, 0.03), mat(0x6b4325), [0, 0.85, 0]); add(uke, new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12), mat(0x2a1a10), [0, 0.45, 0.055], [Math.PI / 2, 0, 0]);
    // keys
    const keys = new THREE.Group(); keys.position.set(0.2, 0.2, 0.55); keys.rotation.y = Math.PI; mc.add(keys);
    add(keys, new THREE.BoxGeometry(0.9, 0.08, 0.3), mat(0x2b2b33), [0, 0.7, 0]); for (let i = 0; i < 10; i++) add(keys, new THREE.BoxGeometry(0.075, 0.02, 0.18), mat(0xf6f6f6), [-0.38 + i * 0.085, 0.75, 0.04], [0, 0, 0], null, false);
    for (const i of [0, 1, 3, 4, 5, 7, 8]) add(keys, new THREE.BoxGeometry(0.04, 0.03, 0.1), mat(0x111111), [-0.34 + i * 0.085, 0.77, -0.01], [0, 0, 0], null, false);
    for (const sx of [-0.35, 0.35]) add(keys, new THREE.CylinderGeometry(0.02, 0.02, 0.7, 5), mat(0x555555), [sx, 0.35, 0], [0, 0, sx * 0.5]);
    // mic + floating notes when a song plays
    add(mc, new THREE.CylinderGeometry(0.015, 0.02, 1.2, 6), mat(0x444444), [0.0, 0.8, 0.9]); add(mc, new THREE.SphereGeometry(0.06, 10, 8), mat(0x888888, { metalness: 0.7, roughness: 0.3 }), [0.0, 1.42, 0.9]);
    if (0) sign(mc, ['MUSIC CORNER', 'all songs by mochi'], [-1.4, 0.15, 1.1], 0.4, 0.55);
    const noteM = new THREE.MeshBasicMaterial({ color: 0x3b2a5a, transparent: true, opacity: 0 }); const notes = [];
    for (let i = 0; i < 6; i++) { const n = new THREE.Group(); add(n, new THREE.SphereGeometry(0.06, 8, 6), noteM, [0, 0, 0], [0, 0, 0], [1.2, 0.9, 0.6], false); add(n, new THREE.BoxGeometry(0.015, 0.22, 0.015), noteM, [0.06, 0.11, 0], [0, 0, 0], null, false); mc.add(n); notes.push(n); }
    let playing = 0; const drumHead = drum.children[1];
    anim.push((t, dt) => { noteM.opacity += ((playing ? 0.9 : 0) - noteM.opacity) * Math.min(1, dt * 2);
      notes.forEach((n, i) => { const u = (t * 0.35 + i / 6) % 1; n.position.set(Math.sin(i * 2.1 + t * 0.5) * 0.9, 1.0 + u * 2.2, Math.cos(i * 1.7) * 0.6); n.rotation.z = Math.sin(t * 2 + i) * 0.4; n.scale.setScalar(1 - u * 0.5); });
      drumHead.position.y = 0.655 + (playing ? Math.max(0, Math.sin(t * 12)) * 0.01 : 0); });
    return { setPlaying(v) { playing = v ? 1 : 0; } };
  }

  // gravel paths linking the places (used by the ground colouring above)
  function pathD(x, z) { let d = 9; for (const [a, b] of PATHS) { const abx = b[0] - a[0], abz = b[1] - a[1]; const L2 = abx * abx + abz * abz || 1; const t = clamp(((x - a[0]) * abx + (z - a[1]) * abz) / L2, 0, 1); d = Math.min(d, Math.hypot(x - a[0] - abx * t, z - a[1] - abz * t)); } return d; }
  function clear(x, z, r) { for (const zn of ZONES) { if (zn.id === 'beach' || zn.id === 'grove' || zn.id === 'outmeadow') continue; if (Math.hypot(x - zn.pos[0], z - zn.pos[1]) < r + 1.6 || Math.hypot(x - zn.spot[0], z - zn.spot[1]) < r) return false; } for (const o of OBSTACLES) if (Math.hypot(x - o.x, z - o.z) < o.r + r * 0.6) return false; if (pathD(x, z) < 1.2) return false; return true; }

  let nightNow = 0;
  function update(t, dt, night) { nightNow = night;
    for (const f of anim) f(t, dt); for (const f of sways) f(t);
    for (const gl of glow) { gl.m.emissiveIntensity = gl.day + (gl.night - gl.day) * night; gl.m.userData.lamp = true; }
    for (const L of lights) { const d = L.day || 0; L.l.intensity = d + (L.night - d) * night; }
  }
  return { world, update, grass, ground, pondMat, clickables, music, hangs, lights, pathD };
}

const SIGN_ICON = { OCEAN: '🌊', 'RIP HAT': '🎩', 'NO KIWIS': '🚫', 'TRAPPER PEAK →': '🏔️', 'THE RIVER →': '🌅', FISHING: '🎣', BEES: '🐝', 'MUSIC CORNER': '🎵' };
function sign(parent, lines, [x, y, z], yaw = 0, s = 1) {
  return signpost(parent, lines, [x, y, z], yaw, s, { icon: SIGN_ICON[lines[0]] || '', tone: lines[0] === 'RIP HAT' ? 'walnut' : 'oak' });
}

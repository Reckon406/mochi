// 📅 Mochi's week + calendar touches that live in the world: Saturday market stalls in the south meadow,
// Friday campfire-night embers, the stargazing blanket on the knoll, spring mallard ducklings on the pond,
// and a few soft moths round the campfire on summer nights. All cheap: shared materials, no extra lights.
import * as THREE from 'three';
import { MEADOW2, KNOLL, POND, POND_Y, SP, topH } from './layout.js';

export const CAMPFIRE = { x: 12.5 * SP, z: 1.5 * SP };
export const STALLS = [
  { x: 3.4, z: 35.0, label: 'HONEY', goods: [0xf2b230, 0xe8a020, 0xffcf5a] },
  { x: 6.2, z: 36.3, label: 'BERRIES', goods: [0x5a3a8a, 0xd8323a, 0x7a4ab0] },
  { x: 9.0, z: 35.2, label: 'VEGGIES', goods: [0xf07d1f, 0x6ab03a, 0xd8c040] },
  { x: 10.2, z: 32.3, label: 'BAIT + TACKLE', goods: [0x3a7ad8, 0xc8c8c8, 0xd85a3a] },
];
export const BLANKET = { x: KNOLL.x - 1.9, z: KNOLL.z + 0.9, yaw: Math.atan2(14, 12) };

function stripeTex(a, b) { const c = document.createElement('canvas'); c.width = 64; c.height = 8; const k = c.getContext('2d'); for (let i = 0; i < 8; i++) { k.fillStyle = i % 2 ? b : a; k.fillRect(i * 8, 0, 8, 8); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function labelTex(text) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const k = c.getContext('2d'); k.fillStyle = '#f6ead2'; k.fillRect(0, 0, 256, 64); k.strokeStyle = '#6b4a2b'; k.lineWidth = 6; k.strokeRect(3, 3, 250, 58);
  k.fillStyle = '#5a3a1e'; k.font = 'bold 30px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(text, 128, 34); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export function createRhythm(scene, { cal, season, snowy = false, tier = 1, sky }) {
  const group = new THREE.Group(); group.name = 'rhythm'; scene.add(group);
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const add = (p, geo, m, pos, rot = [0, 0, 0]) => { const o = new THREE.Mesh(geo, m); o.position.set(...pos); o.rotation.set(...rot); o.castShadow = tier >= 1; o.receiveShadow = true; p.add(o); return o; };

  // ── Saturday market: four little stalls facing the middle of the south meadow (daytime only) ──
  const market = new THREE.Group(); market.name = 'market-day'; market.visible = false; group.add(market);
  if (cal.saturday) {
    const wood = M(0xa8784a), dark = M(0x6b4a2b), cloth = M(0xf2ece0);
    const awnCols = [['#e85a5a', '#fff4e8'], ['#5a9ae8', '#fff4e8'], ['#6ab04a', '#fff4e8'], ['#f0b030', '#fff4e8']];
    const counter = new THREE.BoxGeometry(1.5, 0.7, 0.6), pole = new THREE.CylinderGeometry(0.04, 0.04, 1.7, 6), awn = new THREE.BoxGeometry(1.8, 0.05, 0.95), good = new THREE.SphereGeometry(0.09, 7, 5), crate = new THREE.BoxGeometry(0.32, 0.18, 0.26);
    STALLS.forEach((S, i) => {
      const g = new THREE.Group(); const y = topH(S.x, S.z); g.position.set(S.x, y, S.z); S.yaw = Math.atan2(MEADOW2.x - S.x, MEADOW2.z - 0.5 - S.z); g.rotation.y = S.yaw; market.add(g);
      S.front = new THREE.Vector3(S.x + Math.sin(S.yaw) * 1.1, 0, S.z + Math.cos(S.yaw) * 1.1);
      add(g, counter, wood, [0, 0.35, 0]); add(g, new THREE.BoxGeometry(1.56, 0.04, 0.66), cloth, [0, 0.72, 0]);
      for (const sx of [-0.72, 0.72]) for (const sz of [-0.28, 0.28]) add(g, pole, dark, [sx, 0.85, sz]);
      const at = stripeTex(...awnCols[i % 4]); const am = new THREE.MeshStandardMaterial({ map: at, roughness: 0.9, color: snowy ? 0xf0f0ff : 0xffffff });
      add(g, awn, am, [0, 1.72, 0.08], [0.18, 0, 0]);
      for (let k = 0; k < 7; k++) { const gm = M(S.goods[k % 3], { roughness: 0.5 }); add(g, good, gm, [-0.55 + k * 0.18, 0.82, 0.1 + (k % 2) * 0.1]); }
      add(g, crate, wood, [0.95, 0.09, 0.35]); add(g, crate, wood, [-0.95, 0.09, 0.3], [0, 0.4, 0]);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.28), new THREE.MeshStandardMaterial({ map: labelTex(S.label), roughness: 0.9 })); sign.position.set(0, 1.42, 0.56); sign.rotation.x = 0.15; g.add(sign);
    });
    // bunting between the stalls
    { const pts = STALLS.map((S) => new THREE.Vector3(S.x, topH(S.x, S.z) + 1.85, S.z)); const flags = []; const fg = new THREE.ConeGeometry(0.08, 0.2, 3); fg.rotateX(Math.PI);
      const cols = [0xe85a5a, 0x5a9ae8, 0xf0b030, 0x6ab04a].map((c) => M(c, { side: THREE.DoubleSide }));
      for (let i = 0; i < pts.length - 1; i++) for (let k = 1; k < 7; k++) { const u = k / 7; const p = pts[i].clone().lerp(pts[i + 1], u); p.y -= Math.sin(u * Math.PI) * 0.35; const f = new THREE.Mesh(fg, cols[(i + k) % 4]); f.position.copy(p); f.position.y -= 0.1; market.add(f); flags.push(f); } }
  }

  // ── stargazing blanket on the knoll (always there; Mochi lies on it at night) ──
  { const g = new THREE.Group(); const y = topH(BLANKET.x, BLANKET.z); g.position.set(BLANKET.x, y + 0.02, BLANKET.z); g.rotation.y = BLANKET.yaw; group.add(g);
    const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d'); k.fillStyle = '#3a5a9a'; k.fillRect(0, 0, 64, 64); k.fillStyle = '#e8d8a8'; for (let i = 0; i < 64; i += 16) { k.fillRect(i, 0, 5, 64); k.fillRect(0, i, 64, 5); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
    const geo = new THREE.PlaneGeometry(1.5, 1.9, 6, 6); geo.rotateX(-Math.PI / 2); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, topH(BLANKET.x + x, BLANKET.z + z) - y + 0.015 * Math.sin(x * 7 + z * 5)); } geo.computeVertexNormals(); }
    const bm = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 1, color: snowy ? 0xdfe6ff : 0xffffff })); bm.receiveShadow = true; g.add(bm);
    add(g, new THREE.CapsuleGeometry(0.13, 0.4, 4, 8), M(0xe8d8a8), [0, 0.12, -0.75], [0, 0, Math.PI / 2]); // pillow roll
    add(g, new THREE.CylinderGeometry(0.07, 0.06, 0.12, 8), M(0x5a8ac8), [0.55, 0.06, 0.6]); } // thermos

  // ── Friday campfire night: a column of rising embers over the fire pit (also on while Mochi gathers there) ──
  const NE = [0, 24, 40, 60][tier] ?? 40; let embers = null; const eData = [];
  if (NE) { const pos = new Float32Array(NE * 3); const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.09, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    embers.position.set(CAMPFIRE.x, topH(CAMPFIRE.x, CAMPFIRE.z), CAMPFIRE.z); embers.frustumCulled = false; embers.visible = false; group.add(embers);
    for (let i = 0; i < NE; i++) eData.push({ t: Math.random() * 2.5, a: Math.random() * 6.28, r: Math.random() * 0.25, s: 0.6 + Math.random() * 0.8 }); }
  // a soft warm glow disc on the ground (cheap fake light)
  const gc = document.createElement('canvas'); gc.width = gc.height = 64; { const k = gc.getContext('2d'); const gr = k.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); k.fillStyle = gr; k.fillRect(0, 0, 64, 64); }
  const glowM = new THREE.MeshBasicMaterial({ color: 0xff8a30, map: new THREE.CanvasTexture(gc), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowD = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24), glowM); glowD.rotation.x = -Math.PI / 2; glowD.position.set(CAMPFIRE.x, topH(CAMPFIRE.x, CAMPFIRE.z) + 0.06, CAMPFIRE.z); glowD.visible = false; group.add(glowD);

  // ── summer nights: a few soft moths fluttering round the campfire (no fireflies: not in western Montana) ──
  let moths = null; const mD = [];
  if (season === 'summer' && tier >= 1) { const N = tier >= 2 ? 8 : 5; const mg = new THREE.PlaneGeometry(0.07, 0.05); moths = new THREE.InstancedMesh(mg, new THREE.MeshBasicMaterial({ color: 0xf0e6d0, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), N); moths.frustumCulled = false; moths.visible = false; group.add(moths);
    for (let i = 0; i < N; i++) mD.push({ a: Math.random() * 6.28, r: 0.5 + Math.random() * 0.7, h: 0.9 + Math.random() * 0.8, w: 1.5 + Math.random() * 1.5, p: Math.random() * 6 }); }

  // ── spring (Apr–May): a mallard hen and her ducklings paddling laps of the pond ──
  let ducks = null;
  if (cal.ducklings && !snowy) { ducks = new THREE.Group(); ducks.name = 'ducklings'; group.add(ducks);
    const hen = new THREE.Group(); const brown = M(0x8a6a48), bill = M(0xe0a030), fluff = M(0xd8c060), eye = M(0x141414);
    add(hen, new THREE.SphereGeometry(0.2, 10, 8), brown, [0, 0.08, 0]).scale.set(0.8, 0.65, 1.2); add(hen, new THREE.SphereGeometry(0.1, 8, 6), brown, [0, 0.26, 0.2]);
    add(hen, new THREE.BoxGeometry(0.06, 0.03, 0.1), bill, [0, 0.24, 0.32]); for (const sx of [-1, 1]) add(hen, new THREE.SphereGeometry(0.016, 5, 4), eye, [sx * 0.06, 0.29, 0.26]);
    add(hen, new THREE.BoxGeometry(0.12, 0.03, 0.1), M(0x3a5ab0), [0, 0.15, -0.05]).position.x = 0.13; ducks.add(hen);
    const kids = []; const n = tier >= 1 ? 5 : 3; for (let i = 0; i < n; i++) { const d = new THREE.Group(); add(d, new THREE.SphereGeometry(0.075, 8, 6), fluff, [0, 0.04, 0]); add(d, new THREE.SphereGeometry(0.045, 7, 5), fluff, [0, 0.12, 0.06]); add(d, new THREE.BoxGeometry(0.03, 0.015, 0.04), bill, [0, 0.11, 0.11]); ducks.add(d); kids.push(d); }
    ducks.userData = { hen, kids }; }

  let gather = 0;
  function update(t, dt, night) {
    const day = 1 - night;
    market.visible = cal.saturday && day > 0.5;
    const fri = cal.friday && night > 0.25; const fire = Math.min(1, (fri ? 1 : 0) + gather);
    if (embers) { embers.visible = fire > 0.02; if (embers.visible) { const p = embers.geometry.attributes.position; for (let i = 0; i < eData.length; i++) { const e = eData[i]; e.t += dt * e.s; if (e.t > 2.5) { e.t = 0; e.a = Math.random() * 6.28; e.r = Math.random() * 0.25; } const u = e.t / 2.5;
      p.setXYZ(i, Math.cos(e.a + u * 3) * (e.r + u * 0.35), 0.5 + u * 3.2, Math.sin(e.a + u * 3) * (e.r + u * 0.35)); } p.needsUpdate = true; embers.material.opacity = fire * (0.5 + 0.5 * night); } }
    glowM.opacity = fire * night * (0.22 + 0.05 * Math.sin(t * 13) * Math.sin(t * 5)); glowD.visible = glowM.opacity > 0.01;
    if (moths) { moths.visible = night > 0.6; if (moths.visible) { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1); const by = topH(CAMPFIRE.x, CAMPFIRE.z);
      mD.forEach((m, i) => { m.a += dt * m.w * 0.6; v.set(CAMPFIRE.x + Math.cos(m.a) * m.r, by + m.h + Math.sin(t * 3 + m.p) * 0.15, CAMPFIRE.z + Math.sin(m.a) * m.r); e3.set(Math.sin(t * 40 + m.p) * 0.9, -m.a, 0); q.setFromEuler(e3); m4.compose(v, q, s); moths.setMatrixAt(i, m4); }); moths.instanceMatrix.needsUpdate = true; } }
    if (ducks) { const { hen, kids } = ducks.userData; const R = POND.r * 0.55; const path = (a) => [POND.x + Math.cos(a) * R, POND.z + Math.sin(a) * R * 0.8]; const a0 = t * 0.12;
      const put = (o, a, bob) => { const [x, z] = path(a), [x2, z2] = path(a + 0.05); o.position.set(x, POND_Y - 0.03 + Math.sin(t * 3 + bob) * 0.01, z); o.rotation.y = Math.atan2(x2 - x, z2 - z); };
      put(hen, a0, 0); kids.forEach((k, i) => put(k, a0 - 0.22 - i * 0.16 + Math.sin(t * 2 + i) * 0.02, i)); }
  }
  return { group, update, market: { get open() { return cal.saturday && (1 - (sky?.state.night || 0)) > 0.5; }, stalls: STALLS }, blanket: BLANKET, campfire: CAMPFIRE,
    get campfireNight() { return cal.friday && (sky?.state.night || 0) > 0.25; }, setGather(v) { gather = v; }, cal };
}

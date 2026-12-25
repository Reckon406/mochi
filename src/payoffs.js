import * as THREE from 'three';
// ✨ Bloom-side emissive polish + visible skill payoffs (graphics roadmap #1).
//  • every tagged lamp material (userData.lamp) glows brighter, mostly at night — stronger on Ultra
//  • Cooking  → bigger campfire flames, stronger + farther glow, more smoke (lingers longer at high levels)
//  • Fishing  → dock lantern gets brighter, and from Lv 40 a brass hood + glass panes upgrade
//  • Construction → finished cabin gains shutters (Lv 30), carved porch posts + flower boxes (Lv 55),
//    and a copper ridge cap + trim (Lv 80). Extra geometry only shows on Medium+ tiers.
// Everything here is cheap (a few meshes, no new lights) and re-applies after the owners rewrite emissives each frame.

const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

export function createPayoffs({ scene, skills, cabin, tier = 2, mobile = false }) {
  const ultra = tier >= 3;
  const lamps = []; const seen = new Set();
  let dockLamp = null, dockLight = null, fire = null, fireLight = null, fireBase = null, xmasBulbs = null;
  let scanT = 0;
  function scan() {
    scene.traverse((o) => {
      if (o.name === 'campfire' && !fire) { fire = o; fireBase = { flame: (o.userData.flames || []).map((f) => f.scale.clone()) }; }
      if (o.name === 'campfireLight') fireLight = o;
      if (o.name === 'dockLight') dockLight = o;
      if (o.name === 'xmas-lights') xmasBulbs = o;
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { if ((m.userData?.lamp || m.userData?.dockLamp) && !seen.has(m)) { seen.add(m); lamps.push(m); } if (m.userData?.dockLamp) dockLamp = m; }
    });
    if (xmasBulbs) xmasBulbs.material.color.setScalar(ultra ? 1.45 : 1.2); // treehouse string lights (instance colours are rewritten, material colour is not)
  }
  const lv = (k) => { try { return skills?.level?.(k) ?? 1; } catch { return 1; } };

  // ── smoke over the campfire ──
  const smokeN = ultra ? 14 : tier >= 1 ? 8 : 5;
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xcfd3d8, transparent: true, opacity: 0.0, depthWrite: false });
  const smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 1), smokeMat, smokeN); smoke.frustumCulled = false; smoke.visible = false; smoke.name = 'campfireSmoke'; scene.add(smoke);
  const sp = Array.from({ length: smokeN }, (_, i) => ({ u: i / smokeN, ph: i * 1.7 }));
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  const firePos = new THREE.Vector3();

  // ── dock lantern upgrade (Fishing) ──
  let dockUp = null;
  function buildDockUpgrade() {
    const dk = scene.getObjectByName('dock'); if (!dk || !dockLight) return;
    dockUp = new THREE.Group(); dockUp.name = 'dockLanternUpgrade'; dockUp.position.copy(dockLight.position); dk.add(dockUp);
    const brass = new THREE.MeshStandardMaterial({ color: 0xd4a94a, metalness: 0.8, roughness: 0.3 });
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), brass); hood.position.y = 0.2; dockUp.add(hood);
    const glass = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffc46b, emissiveIntensity: 1.2, transparent: true, opacity: 0.35, depthWrite: false });
    glass.userData.lamp = true; glass.userData.dockGlass = true;
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.19), glass); const a = i * Math.PI / 2 + Math.PI / 4; p.position.set(Math.sin(a) * 0.085, 0, Math.cos(a) * 0.085); p.rotation.y = a; dockUp.add(p); }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.04, 8), brass); base.position.y = -0.13; dockUp.add(base);
    dockUp.visible = false;
  }

  // ── cabin construction details ──
  let cabDet = null; const cabTiers = [];
  function buildCabinDetails() {
    const G = scene.getObjectByName('cabin'); if (!G) return;
    cabDet = new THREE.Group(); cabDet.name = 'cabinSkillDetails'; G.add(cabDet);
    const W = 3.6, D = 3.0, FY = 0.42, wy = FY + 0.875;
    const shutter = new THREE.MeshStandardMaterial({ color: 0x3f6b52, roughness: 0.8, flatShading: true });
    const trim = new THREE.MeshStandardMaterial({ color: 0xf2e6cc, roughness: 0.8, flatShading: true });
    const copper = new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 0.7, roughness: 0.35 });
    const logD = new THREE.MeshStandardMaterial({ color: 0x744626, roughness: 0.9, flatShading: true });
    const mk = (geo, m, p, ry = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(...p); q.rotation.y = ry; q.castShadow = true; return q; };
    // tier A (Lv 30): green shutters beside every window
    const A = new THREE.Group(); cabDet.add(A); cabTiers.push({ g: A, lvl: 30 });
    const wins = [[-1.2, D / 2 + 0.1, 0], [1.2, D / 2 + 0.1, 0], [-W / 2 - 0.1, 0, -Math.PI / 2], [W / 2 + 0.1, 0, Math.PI / 2], [0, -D / 2 - 0.1, Math.PI]];
    for (const [x, z, ry] of wins) { const f = new THREE.Group(); f.position.set(x, wy, z); f.rotation.y = ry; A.add(f);
      for (const sx of [-1, 1]) { const s = mk(new THREE.BoxGeometry(0.26, 0.7, 0.04), shutter, [sx * 0.55, 0, 0.02]); f.add(s);
        for (const yy of [-0.2, 0, 0.2]) f.add(mk(new THREE.BoxGeometry(0.22, 0.025, 0.012), logD, [sx * 0.55, yy, 0.045])); } }
    // tier B (Lv 55): carved porch posts with little caps + flower boxes under the side windows
    const B = new THREE.Group(); cabDet.add(B); cabTiers.push({ g: B, lvl: 55 });
    for (const sx of [-1, 1]) { B.add(mk(new THREE.CylinderGeometry(0.07, 0.08, 2.0, 8), trim, [sx * (W / 2 + 0.05), FY + 1.0, D / 2 + 1.5]));
      B.add(mk(new THREE.BoxGeometry(0.22, 0.08, 0.22), copper, [sx * (W / 2 + 0.05), FY + 2.02, D / 2 + 1.5]));
      const fb = mk(new THREE.BoxGeometry(0.12, 0.16, 0.8), logD, [sx * (W / 2 + 0.16), wy - 0.44, 0]); B.add(fb);
      const cols = [0xf08ab0, 0xf2c94c, 0xf6f1e6]; for (let i = 0; i < 4; i++) B.add(mk(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: cols[i % 3], flatShading: true }), [sx * (W / 2 + 0.2), wy - 0.32, -0.3 + i * 0.2])); }
    // tier C (Lv 80): copper ridge cap + copper corner caps
    const C = new THREE.Group(); cabDet.add(C); cabTiers.push({ g: C, lvl: 80 });
    const ridge = mk(new THREE.CylinderGeometry(0.11, 0.11, D + 0.95, 8), copper, [0, 1.9 + 1.15 + 0.1, 0]); ridge.rotation.x = Math.PI / 2; C.add(ridge);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) C.add(mk(new THREE.BoxGeometry(0.2, 0.12, 0.2), copper, [sx * (W / 2 + 0.05), FY + 0.02, sz * (D / 2 + 0.05)]));
    cabDet.visible = false;
  }

  const info = { lamps: 0, cook: 1, fish: 1, con: 1 };
  function update(t, dt, night = 0, liveTier = tier) {
    scanT -= dt; if (scanT <= 0) { scanT = 2; scan(); }
    const isUltra = liveTier >= 3;
    // emissive boost: remember what the owner wrote, then scale it (no compounding)
    const k = 1 + (isUltra ? 0.22 : 0.12) + night * (isUltra ? 0.5 : 0.28);
    const cook = lv('cooking'), fish = lv('fishing'), con = lv('construction');
    const cookK = smooth(10, 80, cook), fishK = smooth(10, 80, fish);
    info.lamps = lamps.length; info.cook = cook; info.fish = fish; info.con = con;
    for (const m of lamps) {
      const u = m.userData;
      if (u.lampLast === undefined || Math.abs(m.emissiveIntensity - u.lampLast) > 1e-6) u.lampBase = m.emissiveIntensity;
      let kk = k;
      if (u.lamp === 'fire') kk *= 1 + 0.55 * cookK;
      if (u.dockLamp || u.dockGlass) kk *= 1 + 0.7 * fishK;
      m.emissiveIntensity = u.lampBase * kk; u.lampLast = m.emissiveIntensity;
    }
    // campfire: flames + light grow with Cooking; the glow reaches farther
    if (fire) {
      const fl = fire.userData.flames || []; const grow = 1 + 0.35 * cookK;
      fl.forEach((f) => { f.scale.x = grow; f.scale.z = grow; f.scale.y *= 1 + 0.45 * cookK; });
      if (fireLight) { if (fireLight.userData.baseDist === undefined) { fireLight.userData.baseDist = fireLight.distance; }
        fireLight.distance = fireLight.userData.baseDist * (1 + 0.6 * cookK);
        fireLight.intensity *= 1 + (0.35 + 0.35 * night) * cookK; }
      // smoke: always a little wisp, thicker and taller with Cooking ("lingers longer" = rises higher before fading)
      fire.getWorldPosition(firePos);
      const amount = 0.35 + 0.65 * cookK; smoke.visible = true; smokeMat.opacity = 0.16 + 0.16 * cookK + 0.06 * night;
      const rise = 1.6 + 1.8 * cookK;
      sp.forEach((p, i) => { p.u = (p.u + dt * (0.16 + 0.05 * cookK)) % 1; const u = p.u;
        v3.set(firePos.x + Math.sin(t * 0.7 + p.ph) * 0.18 * u + u * 0.35, firePos.y + 0.7 + u * rise, firePos.z + Math.cos(t * 0.6 + p.ph) * 0.18 * u);
        const sc = (0.45 + u * 1.5) * amount * (u > 0.8 ? (1 - u) / 0.2 : 1); s3.setScalar(Math.max(0.001, sc));
        m4.compose(v3, q0, s3); smoke.setMatrixAt(i, m4); });
      smoke.instanceMatrix.needsUpdate = true;
    }
    // dock lantern: brighter reach + brass/glass upgrade from Fishing Lv 40
    if (!dockUp && dockLight) buildDockUpgrade();
    if (dockLight) { if (dockLight.userData.baseDist === undefined) dockLight.userData.baseDist = dockLight.distance;
      dockLight.distance = dockLight.userData.baseDist * (1 + 0.8 * fishK); dockLight.intensity *= 1 + 0.9 * fishK; }
    if (dockUp) dockUp.visible = fish >= 40;
    if (dockLamp && fish >= 40) dockLamp.emissive.setHex(0xffc978);
    // cabin details by Construction level (only once the cabin is finished; geometry hidden on Low)
    if (!cabDet) buildCabinDetails();
    if (cabDet) { const done = (cabin?.state?.stage ?? 0) >= 3; cabDet.visible = done && liveTier >= 1;
      for (const c of cabTiers) c.g.visible = con >= c.lvl; }
  }
  return { update, info: () => ({ ...info, lamps: lamps.length, fire: !!fire, dock: !!dockLight, cabDet: !!cabDet, smokeN, ultra, mobile }) };
}

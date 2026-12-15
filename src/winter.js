// ❄️ Winter extras (season === 'winter'): a patch of river ice by the dock with an auger hole + bucket for ice fishing (a fishing-game station, real Montana
// species only: whitefish, rainbow, brook, brown, sucker), snowmen you can build (rolled up in stages, they melt away after a while), and breath-fog puffs on cold mornings.
import * as THREE from 'three';
import { DOCK, WATER_Y } from './layout.js';
import { meta, saveMeta, act, toast, menuButton, nowDate } from './meta.js';

const R_ICE = 2.6; const LAT = 3.0, OUT = 1.0;
const cx = DOCK.x1 + DOCK.dx * OUT - DOCK.dz * LAT, cz = DOCK.z1 + DOCK.dz * OUT + DOCK.dx * LAT;
export const ICE = { on: false, cx, cz, r: R_ICE, top: WATER_Y + 0.22, ox: DOCK.dx, oz: DOCK.dz, mx: cx - DOCK.dx * 0.9, mz: cz - DOCK.dz * 0.9, hx: cx + DOCK.dx * 0.9, hz: cz + DOCK.dz * 0.9, hr: 0.42 };
export const iceH = (x, z) => (ICE.on && Math.hypot(x - ICE.cx, z - ICE.cz) < ICE.r - 0.05 ? ICE.top : null);
export const ICE_FISH = ['whitefish', 'rainbow', 'brook', 'brown', 'sucker'];
const LIFE = 25 * 60, FADE = 20;

export function createWinter({ scene, camera, dom, walk, mochi, season, groundY, walkH, hourNow = () => 12, isBusy = () => false, say = () => {}, sfx = () => {}, force = {} }) {
  const winter = season === 'winter'; ICE.on = winter;
  const flat = (c, r = 0.9, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true, ...o });
  const soft = (a, b) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); };
  const puffTex = soft('rgba(255,255,255,.9)', 'rgba(255,255,255,0)'); const snowTex = soft('rgba(255,255,255,1)', 'rgba(235,245,255,0)');
  const ice = new THREE.Group(); ice.name = 'iceFishing';
  if (winter) {
    scene.add(ice);
    const shape = new THREE.Shape(); shape.absarc(0, 0, ICE.r, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(ICE.hx - cx, ICE.hz - cz, ICE.hr, 0, Math.PI * 2, true); shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 28 }); geo.rotateX(-Math.PI / 2); /* shape y -> world -z; top face at +y */
    const slab = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcfe7f2, roughness: 0.22, metalness: 0.0, flatShading: false })); slab.position.set(cx, ICE.top - 0.55, cz); slab.receiveShadow = true; slab.castShadow = false; ice.add(slab);
    /* thick uneven edge: a few ice chunks + snow drifts round the rim and on top */
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + (i % 3) * 0.12; const ch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + (i % 4) * 0.05, 0), flat(0xe3f2f9, 0.4)); ch.position.set(cx + Math.cos(a) * (ICE.r - 0.05), ICE.top - 0.02, cz + Math.sin(a) * (ICE.r - 0.05)); ch.scale.y = 0.55; ch.rotation.set(i, i * 2, 0); ice.add(ch); }
    for (let i = 0; i < 7; i++) { const a = i * 2.4 + 0.5, d = 0.6 + (i % 4) * 0.45; const dr = new THREE.Mesh(new THREE.SphereGeometry(0.3 + (i % 3) * 0.12, 10, 6), flat(0xffffff, 1)); dr.scale.set(1.3, 0.16, 1); const px = cx + Math.cos(a) * d, pz = cz + Math.sin(a) * d; if (Math.hypot(px - ICE.hx, pz - ICE.hz) < 0.9 || Math.hypot(px - ICE.mx, pz - ICE.mz) < 0.6) continue; dr.position.set(px, ICE.top + 0.005, pz); ice.add(dr); }
    const crackM = new THREE.LineBasicMaterial({ color: 0x9cc4d8, transparent: true, opacity: 0.7 });
    for (let i = 0; i < 6; i++) { const a = i * 1.1 + 0.3; const pts = []; let x = cx + Math.cos(a) * 0.5, z = cz + Math.sin(a) * 0.5, h = a; for (let k = 0; k < 5; k++) { pts.push(new THREE.Vector3(x, ICE.top + 0.012, z)); h += ((i * 7 + k * 3) % 5 - 2) * 0.22; x += Math.cos(h) * 0.38; z += Math.sin(h) * 0.38; } ice.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackM)); }
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ICE.hr + 0.04, 0.05, 6, 22).rotateX(Math.PI / 2), flat(0xf4fbff, 0.7)); rim.position.set(ICE.hx, ICE.top + 0.01, ICE.hz); ice.add(rim);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.3, 12), flat(0x3b6fb0, 0.6)); bucket.position.set(ICE.mx, ICE.top + 0.15, ICE.mz); bucket.castShadow = true; ice.add(bucket);
    const bt = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.018, 5, 16).rotateX(Math.PI / 2), flat(0xd8d8e0, 0.4, { metalness: 0.5 })); bt.position.set(ICE.mx, ICE.top + 0.3, ICE.mz); ice.add(bt);
    { /* auger leaning on a little pile + a sign */ const g = new THREE.Group(); g.position.set(cx + 0.4, ICE.top, cz - 1.5); g.rotation.z = 0.25; const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), flat(0x777c84, 0.4, { metalness: 0.6 })); shaft.position.y = 0.55; g.add(shaft); const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 5), flat(0xc0392b)); hd.rotation.z = Math.PI / 2; hd.position.y = 1.1; g.add(hd); const bit = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 7), flat(0x9aa0a8, 0.4, { metalness: 0.6 })); bit.rotation.x = Math.PI; bit.position.y = 0.0; g.add(bit); ice.add(g); }
    { const g = new THREE.Group(); g.position.set(cx - 1.55, ICE.top, cz + 1.2); g.rotation.y = -0.5; const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.07), flat(0x7a5232)); p.position.y = 0.5; g.add(p);
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const x = cv.getContext('2d'); x.fillStyle = '#5a3a20'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#f3e7cc'; x.fillRect(5, 5, 246, 86); x.fillStyle = '#244a6a'; x.font = '800 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🧊 ice fishing', 128, 50);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.36), new THREE.MeshStandardMaterial({ map: t })); pl.position.y = 0.95; pl.position.z = 0.012; g.add(pl); const pb = pl.clone(); pb.rotation.y = Math.PI; pb.position.z = -0.012; g.add(pb) /* readable from both sides */; ice.add(g); }
  }

  /* ── snowmen ── */
  const ease = (u) => u * u * (3 - 2 * u); const over = (u) => 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2);
  const men = []; const snowMat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: false, transparent: true });
  function makeMan() { const g = new THREE.Group(); const sm = snowMat(); const dark = new THREE.MeshStandardMaterial({ color: 0x23201f, roughness: 0.6, transparent: true }), orange = new THREE.MeshStandardMaterial({ color: 0xf08a24, roughness: 0.6, transparent: true }), red = new THREE.MeshStandardMaterial({ color: 0xc8322a, roughness: 0.8, transparent: true }), twig = new THREE.MeshStandardMaterial({ color: 0x5a3c22, roughness: 0.9, transparent: true });
    const mk = (r, y) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), sm); m.position.y = y; m.castShadow = true; g.add(m); return m; };
    const b1 = mk(0.42, 0.38), b2 = mk(0.31, 0.98), b3 = mk(0.22, 1.42); const acc = new THREE.Group(); g.add(acc);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 6), orange); nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.42, 0.27); acc.add(nose);
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), dark); e.position.set(0.08 * sx, 1.5, 0.2); acc.add(e); const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.62, 5), twig); arm.position.set(0.5 * sx, 1.05, 0); arm.rotation.z = -sx * 1.05; acc.add(arm); }
    for (let k = 0; k < 3; k++) { const bt = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), dark); bt.position.set(0, 1.06 - k * 0.14, 0.3 - k * 0.012); acc.add(bt); }
    for (let k = 0; k < 5; k++) { const a = -0.7 + k * 0.35; const m = new THREE.Mesh(new THREE.SphereGeometry(0.014, 4, 3), dark); m.position.set(Math.sin(a) * 0.1, 1.35 + Math.abs(a) * 0.04, 0.2 + Math.cos(a) * 0.02); acc.add(m); }
    const sc = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 6, 16).rotateX(Math.PI / 2), red); sc.position.y = 1.2; acc.add(sc); const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.04), red); tail.position.set(0.14, 1.04, 0.2); tail.rotation.z = 0.15; acc.add(tail);
    g.userData = { b1, b2, b3, acc, mats: [sm, dark, orange, red, twig] }; return g; }
  function addMan(x, z, born = Date.now(), animate = true) { const g = makeMan(); const y = (walkH?.(x, z) ?? groundY(x, z)); g.position.set(x, y, z); g.rotation.y = Math.random() * 6.28; scene.add(g); const m = { g, x, z, born, a: animate ? 0 : 99 }; men.push(m); return m; }
  function buildNear() {
    if (!winter) { say('no snow to roll right now', 2); return false; } let x, z, fwd;
    if (walk?.on) { fwd = [-Math.sin(walk.yaw), -Math.cos(walk.yaw)]; x = walk.pos.x + fwd[0] * 1.9; z = walk.pos.z + fwd[1] * 1.9; } else { const p = mochi.root.position; const ry = mochi.root.rotation.y; x = p.x + Math.sin(ry) * 1.9; z = p.z + Math.cos(ry) * 1.9; }
    const gh = walkH ? walkH(x, z) : groundY(x, z); if (gh == null || gh < WATER_Y + 0.35 || Math.hypot(x - ICE.cx, z - ICE.cz) < ICE.r + 0.4) { say('too wet/icy to roll a snowman here. try the snowy bank', 2.4); return false; }
    for (const m of men) if (Math.hypot(m.x - x, m.z - z) < 1.0) { say('a snowman is already standing there', 2); return false; }
    if (men.length >= 6) { const o = men.shift(); o.dead = true; scene.remove(o.g); }
    addMan(x, z); sfx('pluck'); persist(); return true; }
  function persist() { meta.snow = men.filter((m) => !m.dead).map((m) => ({ x: +m.x.toFixed(2), z: +m.z.toFixed(2), t: m.born })); saveMeta(); }
  if (winter) { const now = Date.now(); for (const s of meta.snow) if (now - s.t < (LIFE - 5) * 1000) addMan(s.x, s.z, s.t, false); persist(); }
  const snowBtn = document.createElement('button'); snowBtn.id = 'snowBtn'; snowBtn.type = 'button'; snowBtn.textContent = '☃️'; snowBtn.title = 'roll a snowman'; snowBtn.setAttribute('aria-label', 'build a snowman'); snowBtn.hidden = true;
  { const st = document.createElement('style'); st.textContent = '#snowBtn{position:fixed;right:20px;bottom:calc(206px + env(safe-area-inset-bottom));z-index:22;width:58px;height:58px;border-radius:50%;border:3px solid #fff8ec;background:linear-gradient(#cfe9ff,#88b8e8);font-size:28px;box-shadow:0 6px 16px rgba(0,0,0,.3);cursor:pointer;touch-action:manipulation}#snowBtn[hidden]{display:none!important}body.fishing #snowBtn,body.mining #snowBtn,body.cooking #snowBtn,body.chopping #snowBtn,body.boating #snowBtn,body.skating #snowBtn{display:none!important}'; document.head.appendChild(st); (document.getElementById('app') || document.body).appendChild(snowBtn); }
  const doBuild = () => { if (isBusy()) return; if (buildNear()) { /* act fires when the build animation finishes */ } };
  snowBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); snowBtn.blur(); doBuild(); });
  if (winter) { menuButton('snowmanBtn', '☃️ snowman', 'roll a snowman', doBuild); addEventListener('keydown', (e) => { if ((e.key === 'b' || e.key === 'B') && walk?.on && !isBusy() && !/INPUT|TEXTAREA/.test(e.target.tagName)) doBuild(); }); }

  /* ── breath fog ── */
  const puffs = []; let puffT = 1.2; const _v = new THREE.Vector3(), _bb = new THREE.Box3();
  const cold = () => winter && (force.fog || (hourNow() >= 4.5 && hourNow() < 11.5));
  function breathe() { const r = mochi.root; r.updateWorldMatrix(true, false); const y0 = r.rotation.y; const bb = _bb.setFromObject(r); const H = bb.max.y - bb.min.y; const yaw = r.rotation.y; /* beak: in front of his face, around 60% up the body */
    _v.set(r.position.x + Math.sin(yaw) * H * 0.38, r.position.y + H * 0.46, r.position.z + Math.cos(yaw) * H * 0.38); void y0;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0.0 })); sp.position.copy(_v); sp.scale.setScalar(0.12); scene.add(sp);
    puffs.push({ sp, t: 0, vx: Math.sin(yaw) * 0.32 + (Math.random() - 0.5) * 0.08, vz: Math.cos(yaw) * 0.32 + (Math.random() - 0.5) * 0.08, base: H }); }
  function update(dt, t) {
    if (!winter) return; const now = Date.now();
    for (let i = men.length - 1; i >= 0; i--) { const m = men[i]; const age = (now - m.born) / 1000; const g = m.g, U = g.userData;
      if (m.a < 5) { m.a += dt; const a = m.a; const s1 = Math.min(1, a / 0.7), s2 = Math.min(1, Math.max(0, (a - 0.8) / 0.55)), s3 = Math.min(1, Math.max(0, (a - 1.5) / 0.45)), s4 = Math.min(1, Math.max(0, (a - 2.0) / 0.45));
        U.b1.scale.setScalar(Math.max(0.001, ease(s1))); U.b1.position.y = 0.38 * ease(s1); U.b2.scale.setScalar(Math.max(0.001, over(s2) * (s2 > 0 ? 1 : 0))); U.b2.position.y = 0.38 + (0.98 - 0.38) * Math.min(1, s2 * 1.1); U.b3.scale.setScalar(Math.max(0.001, over(s3) * (s3 > 0 ? 1 : 0))); U.b3.position.y = 0.98 + (1.42 - 0.98) * Math.min(1, s3 * 1.1);
        U.acc.scale.setScalar(Math.max(0.001, over(s4) * (s4 > 0 ? 1 : 0))); U.acc.visible = s4 > 0; U.b1.rotation.x = (1 - s1) * -5; U.b2.rotation.x = (1 - s2) * -4;
        if (m.a >= 2.5 && !m.done) { m.done = true; act('snowman', { n: 1 }); toast('☃️ snowman built!<small>it will melt away in a while</small>'); sfx('ping'); } }
      const left = LIFE - age; if (left < FADE) { const o = Math.max(0, left / FADE); for (const mt of U.mats) mt.opacity = o; g.scale.y = 0.75 + 0.25 * o; if (left <= 0) { scene.remove(g); men.splice(i, 1); persist(); } } }
    puffT -= dt; if (puffT <= 0) { puffT = 2.1 + Math.random() * 1.1; if (cold() && !isBusy()) breathe(); }
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; const u = p.t / 1.7; p.sp.position.x += p.vx * dt; p.sp.position.z += p.vz * dt; p.sp.position.y += 0.18 * dt; p.sp.scale.setScalar(0.14 + u * 0.5); p.sp.material.opacity = Math.sin(Math.min(1, u) * Math.PI) * 0.55; if (u >= 1) { scene.remove(p.sp); p.sp.material.dispose(); puffs.splice(i, 1); } }
    const showBtn = winter && walk?.on && !isBusy(); snowBtn.hidden = !showBtn;
  }
  if (winter && force.snowman) setTimeout(() => { buildNear(); }, 900);
  return { update, build: buildNear, ICE, men, get breathing() { return puffs.length; }, persist, debug: { addMan, forceFog() { force.fog = true; puffT = 0; } } };
}

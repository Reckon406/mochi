// 🐱 Biscuit (the gray tabby) tags along while Mochi mines or forages: he trots to a spot beside the work, and every so often "finds" a bonus item
// (a little ore nugget at the rocks, a few wild picks in the bushes) with a hop, a popping item and a toast.
import * as THREE from 'three';
import { meta, act, toast, esc } from './meta.js';
import { SPECIES as WILD, inSeason, loadPantry, savePantry } from './forage.js';

const NUGGETS = [['stone', 0, '🪨 a stone chunk', 0x9a948c], ['copper', 8, '🟠 a copper nugget', 0xd07a3a], ['iron', 18, '🔩 an iron nugget', 0xa0583a], ['silver', 30, '🥈 a silver nugget', 0xe4ecf2]];

export function createBiscuit({ scene, pet, mochi, mine, forage, walk, skills, season = 'summer', isMining = () => false, say = () => {}, sfx = () => {}, quick = false }) {
  if (!pet) return null;
  const nm = pet.name || 'Biscuit'; let worked = 0, nextFind = quick ? 3 : 24 + Math.random() * 20, items = [], bellOn = false; const esc0 = new THREE.Vector3();
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.2, flatShading: true });
  function active() { if (mine?.on) return 'mine'; if (forage && (forage.near || Date.now() - (forage.lastPick || 0) < 45000)) return 'forage'; return null; }
  function escort(kind) { const mp = mochi.root.position;
    if (kind === 'mine') { const G = mine.state; const dx = G.dir3?.x ?? 0, dz = G.dir3?.z ?? 1, s = G.side || 1; return esc0.set(mp.x + dz * s * 1.7 - dx * 0.9, 0, mp.z - dx * s * 1.7 - dz * 0.9); }
    if (walk?.on) { const f = [-Math.sin(walk.yaw), -Math.cos(walk.yaw)], r = [Math.cos(walk.yaw), -Math.sin(walk.yaw)]; return esc0.set(walk.pos.x + f[0] * 1.6 - r[0] * 1.1, 0, walk.pos.z + f[1] * 1.6 - r[1] * 1.1); }
    return esc0.set(mp.x + 1.4, 0, mp.z + 1.0); }
  function popItem(color, sprite) { const g = new THREE.Group(); if (sprite) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), mat(color)); g.add(m); g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 1), mat(color))).position.set(0.07, -0.03, 0.02); } else { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), mat(color)); m.scale.y = 1.2; g.add(m); }
    g.position.copy(pet.root.position); g.position.y += 0.35; scene.add(g); items.push({ g, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 0.8, 3.2, (Math.random() - 0.5) * 0.8) }); }
  function find(kind) {
    pet.jump?.(); sfx('pluck'); let msg;
    if (kind === 'mine') { const lv = skills?.level?.('mining') ?? 1; const ok = NUGGETS.filter((n) => lv >= n[1]); const pick = ok[Math.min(ok.length - 1, Math.floor(Math.random() * ok.length * 0.99 + (Math.random() < 0.35 ? 1 : 0)))]; mine?.addOre?.(pick[0], 1); popItem(pick[3], false); msg = '🐱 ' + nm + ' found ' + pick[2] + '!<small>added to the rock shelf</small>'; }
    else { const sp = inSeason(season); const lv = skills?.level?.('foraging') ?? 1; const okl = sp.filter((k) => WILD[k].lv <= lv); const pool = okl.length ? okl : sp; const k = pool[Math.floor(Math.random() * pool.length)]; if (!k) return; const n = 1 + (Math.random() < 0.4 ? 1 : 0); const pan = loadPantry(); pan[k] = (pan[k] || 0) + n; savePantry(pan); popItem(WILD[k].fruit, true); msg = '🐱 ' + nm + ' dug up ' + n + ' ' + WILD[k].emoji + ' ' + esc(WILD[k].name) + '!<small>into the pantry</small>'; }
    toast(msg, { cls: 'gold', ms: 3400 }); act('biscuit', { n: 1, kind }); }
  function update(dt) {
    /* silver bell for the collar once it's forged */
    if (!bellOn && meta.smith?.trinkets?.silverbell) { bellOn = true; const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), mat(0xe4ecf2)); b.position.set(0, 0.27, 0.17); pet.root.add(b); }
    const kind = active(); if (!kind) { pet.escort = null; worked = Math.max(0, worked - dt); } else {
      const e = escort(kind); const p = pet.root.position; if (Math.hypot(p.x - e.x, p.z - e.z) > 14) { p.x = e.x + 1.5; p.z = e.z + 1.5; } pet.escort = e; worked += dt; nextFind -= dt;
      if (nextFind <= 0 && !items.length) { nextFind = quick ? 6 : 28 + Math.random() * 26; find(kind); } }
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; it.t += dt; it.v.y -= 8 * dt; it.g.position.addScaledVector(it.v, dt); it.g.rotation.y += dt * 6; const gy = pet.root.position.y + 0.04; if (it.g.position.y < gy && it.t > 0.2) { it.g.position.y = gy; it.v.set(0, 0, 0); if (it.t > 1.6) { it.g.scale.multiplyScalar(0.9); if (it.g.scale.x < 0.15) { scene.remove(it.g); items.splice(i, 1); } } } }
  }
  return { update, find, get active() { return !!pet.escort; }, debug: { forceFind: (k = 'mine') => find(k) } };
}

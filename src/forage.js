// 🫐 Foraging — Montana wild picks scattered round the island. Seasonal, level-gated, they regrow after a few minutes.
// Walk up (or tap the plant) → "🫐 pick huckleberries?" → bush shakes, berries pop, they go in the pantry (mochi.pantry.v1) for the cook game.
import * as THREE from 'three';
import { act } from './meta.js';

export const SPECIES = {
  rosehips:   { name: 'rose hips', emoji: '🌹', lv: 1,  xp: 22, seasons: ['fall', 'winter'], kind: 'bush', fruit: 0xc8321e, leaf: 0x6a5a3a, verb: 'pick' },
  strawberry: { name: 'wild strawberries', emoji: '🍓', lv: 1, xp: 20, seasons: ['spring', 'summer'], kind: 'low', fruit: 0xe02a3a, leaf: 0x4f8f3a, verb: 'pick' },
  juniper:    { name: 'juniper berries', emoji: '🫐', lv: 5, xp: 30, seasons: ['fall', 'winter'], kind: 'cone', fruit: 0x6f86b8, leaf: 0x3d5e48, verb: 'pick' },
  asparagus:  { name: 'wild asparagus', emoji: '🌱', lv: 10, xp: 38, seasons: ['spring'], kind: 'spears', fruit: 0x7fae4a, leaf: 0x6a9a40, verb: 'snap' },
  huckleberry:{ name: 'huckleberries', emoji: '🫐', lv: 15, xp: 48, seasons: ['summer', 'fall'], kind: 'bush', fruit: 0x3b2a6e, leaf: 0x4c7d36, verb: 'pick' },
  pinenuts:   { name: 'whitebark pine nuts', emoji: '🌰', lv: 20, xp: 55, seasons: ['fall', 'winter'], kind: 'cones', fruit: 0x8a5a32, leaf: 0x55704a, verb: 'gather' },
  morel:      { name: 'morels', emoji: '🍄', lv: 25, xp: 70, seasons: ['spring'], kind: 'shroom', fruit: 0xa78a5e, leaf: 0x5a4a32, verb: 'gather' },
  chokecherry:{ name: 'chokecherries', emoji: '🍒', lv: 30, xp: 80, seasons: ['summer', 'fall'], kind: 'bush', fruit: 0x5a0f1e, leaf: 0x3f6e30, verb: 'pick' },
  chanterelle:{ name: 'chanterelles', emoji: '🍄', lv: 40, xp: 100, seasons: ['summer', 'fall'], kind: 'shroom', fruit: 0xf0a830, leaf: 0x5a4a32, verb: 'gather' },
};
export const inSeason = (season) => Object.keys(SPECIES).filter((k) => SPECIES[k].seasons.includes(season));
const PK = 'mochi.pantry.v1', RK = 'mochi.forage.v1';
export const loadPantry = () => { try { return JSON.parse(localStorage.getItem(PK)) || {}; } catch { return {}; } };
export const savePantry = (p) => { try { localStorage.setItem(PK, JSON.stringify(p)); } catch {} };
const loadRegrow = () => { try { return JSON.parse(localStorage.getItem(RK)) || {}; } catch { return {}; } };
const ZONE_IDS = ['meadow', 'grove', 'garden', 'outmeadow', 'knoll', 'tree', 'pumpkins', 'burrow', 'picnic', 'squirrel'];

export function createForage({ scene, camera, dom, walk, walkH, zones, skills, music, season, isBusy = () => false, say = () => {}, coarse = false }) {
  const species = inSeason(season); if (!species.length) return null;
  // order so low-level picks show up first and there's always something a new player can do
  const order = [...species].sort((a, b) => SPECIES[a].lv - SPECIES[b].lv);
  const css = document.createElement('style'); css.textContent = `
  #forageWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#8fc35a, #4e8a32); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 6px 18px rgba(0,0,0,.25); cursor: pointer; touch-action: manipulation; }
  #forageWalkup.locked { background: linear-gradient(#a7a39a, #7a766e); } #forageWalkup.wait { background: linear-gradient(#b9c79a, #8a9a6a); }
  #forageWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; white-space: nowrap; } #forageWalkup[hidden] { display: none !important; }
  @media (max-width: 640px) { #forageWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); font-size: 22px; min-height: 64px; } } body.touchwalk #forageWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); }
  body.fishing #forageWalkup, body.cooking #forageWalkup, body.skating #forageWalkup, body.boating #forageWalkup, body.chopping #forageWalkup, body.mining #forageWalkup { display: none !important; }
  #forageToast { position: fixed; left: 50%; top: calc(118px + env(safe-area-inset-top)); transform: translateX(-50%); z-index: 22; background: rgba(40,60,30,.9); color: #fff; border: 2px solid #d9f0b8; border-radius: 16px; padding: 8px 16px; font: 800 16px var(--font, system-ui), system-ui, sans-serif; pointer-events: none; transition: opacity .4s; white-space: nowrap; }
  #forageToast[hidden] { display: none; } @media (max-width: 640px) { #forageToast { top: calc(150px + env(safe-area-inset-top)); font-size: 14px; } }`; document.head.appendChild(css);
  const btn = document.createElement('button'); btn.id = 'forageWalkup'; btn.type = 'button'; btn.hidden = true; document.body.appendChild(btn);
  const toast = document.createElement('div'); toast.id = 'forageToast'; toast.hidden = true; document.body.appendChild(toast); let toastT = 0;

  // ---- pick spots: a ring round each zone, on walkable ground, not on top of each other
  const spots = []; const taken = (x, z, d) => spots.some((s) => Math.hypot(s.x - x, s.z - z) < d) || zones.some((q) => Math.hypot(q.pos[0] - x, q.pos[1] - z) < 2.2);
  let si = 0;
  for (const id of ZONE_IDS) { const zn = zones.find((q) => q.id === id); if (!zn) continue;
    for (let k = 0; k < 10; k++) { const a = (si * 2.39 + k * 0.63), r = 3.0 + (k % 3) * 0.7; const x = zn.pos[0] + Math.cos(a) * r, z = zn.pos[1] + Math.sin(a) * r; const y = walkH(x, z);
      if (y == null || taken(x, z, 3)) continue; spots.push({ i: spots.length, x, z, y, sp: order[spots.length % order.length], zone: id }); break; }
    si++; }
  const regrow = loadRegrow();

  // ---- plant meshes
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
  const S = { root: new THREE.Group() }; S.root.name = 'forage'; scene.add(S.root);
  function plant(sp) { const d = SPECIES[sp], g = new THREE.Group(), fruit = new THREE.Group(); g.add(fruit); const lm = mat(d.leaf), fm = mat(d.fruit, { roughness: 0.4 });
    const ball = (r, x, y, z, m) => { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); s.position.set(x, y, z); return s; };
    if (d.kind === 'bush') { /* low twiggy shrub: thin canes with small leaf clumps, berries studded on the outside */ const wood = mat(0x5a4028);
      for (let k = 0; k < 7; k++) { const a = k * 0.9, lean = 0.35 + (k % 3) * 0.12, h = 0.5 + (k % 2) * 0.1; const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, h, 5), wood); cane.position.set(Math.cos(a) * 0.09, h / 2, Math.sin(a) * 0.09); cane.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean); g.add(cane); }
      for (let k = 0; k < 9; k++) { const a = k * 2.2, r = 0.14 + (k % 3) * 0.06; const b = ball(0.085 + (k % 2) * 0.025, Math.cos(a) * r, 0.2 + (k % 4) * 0.08, Math.sin(a) * r, lm); b.scale.y = 0.75; g.add(b); }
      for (let k = 0; k < 14; k++) { const a = k * 2.4, h = 0.16 + (k % 5) * 0.07, r = 0.24 + (k % 3) * 0.04; fruit.add(ball(0.028, Math.cos(a) * r, h, Math.sin(a) * r, fm)); } }
    else if (d.kind === 'low') { for (let k = 0; k < 7; k++) { const a = k * 0.9; const l = ball(0.16, Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3, lm); l.scale.y = 0.35; g.add(l); }
      for (let k = 0; k < 8; k++) { const a = k * 0.8 + 0.4; const b = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.09, 8), fm); b.rotation.x = Math.PI; b.position.set(Math.cos(a) * 0.26, 0.12, Math.sin(a) * 0.26); fruit.add(b); } }
    else if (d.kind === 'cone') { const c = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 9), lm); c.position.y = 0.55; g.add(c); for (let k = 0; k < 14; k++) { const a = k * 2.3, h = 0.2 + (k % 7) * 0.11, r = 0.42 * (1 - h / 1.1) + 0.03; fruit.add(ball(0.045, Math.cos(a) * r, h, Math.sin(a) * r, fm)); } }
    else if (d.kind === 'spears') { for (let k = 0; k < 7; k++) { const a = k * 0.9, r = 0.08 + (k % 3) * 0.06; const s = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.42 + (k % 3) * 0.1, 6), fm); s.position.set(Math.cos(a) * r, 0.22, Math.sin(a) * r); s.rotation.z = Math.cos(a) * 0.12; fruit.add(s); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 6), mat(0x6a5a8a)); tip.position.set(s.position.x, 0.45 + (k % 3) * 0.05, s.position.z); fruit.add(tip); }
      const t = ball(0.3, 0, 0.02, 0, lm); t.scale.y = 0.2; g.add(t); }
    else if (d.kind === 'cones') { const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.0, 8), mat(0x7a5a3a)); log.rotation.z = Math.PI / 2; log.position.y = 0.12; g.add(log); const n = ball(0.25, -0.3, 0.3, 0.1, lm); n.scale.set(1, 0.6, 1); g.add(n);
      for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 8), fm); c.rotation.x = Math.PI / 2 + k; c.position.set(Math.cos(k * 1.4) * 0.35, 0.07, 0.2 + Math.sin(k * 1.4) * 0.18); fruit.add(c); } }
    else { /* shroom */ const lit = ball(0.32, 0, 0, 0, lm); lit.scale.y = 0.15; g.add(lit); for (let k = 0; k < 6; k++) { const a = k * 1.1, r = 0.08 + (k % 3) * 0.1, h = 0.12 + (k % 2) * 0.05; const st = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, h, 6), mat(0xeadfc8)); st.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); fruit.add(st);
      const cap = sp === 'morel' ? new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 7), fm) : new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.06, 9, 1, true), fm); if (sp !== 'morel') cap.rotation.x = Math.PI; cap.position.set(st.position.x, h + (sp === 'morel' ? 0.06 : 0.02), st.position.z); fruit.add(cap); } }
    g.scale.setScalar(d.kind === 'bush' ? 1.0 : 1.25); g.userData.fruit = fruit; return g; }
  for (const s of spots) { s.g = plant(s.sp); s.g.position.set(s.x, s.y, s.z); s.g.rotation.y = s.i * 1.7; s.g.userData.forage = s.i; S.root.add(s.g); }
  const ready = (s) => !(regrow[s.i] > Date.now());
  const refresh = () => { for (const s of spots) s.g.userData.fruit.visible = ready(s); }; refresh();

  // ---- pop sprites
  const pops = []; const popTex = {};
  function popTexFor(sp) { if (popTex[sp]) return popTex[sp]; const d = SPECIES[sp], c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const hex = (n) => '#' + n.toString(16).padStart(6, '0');
    const dot = (cx, cy, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); x.fillStyle = 'rgba(255,255,255,.4)'; x.beginPath(); x.arc(cx - r * 0.35, cy - r * 0.35, r * 0.28, 0, Math.PI * 2); x.fill(); };
    const leaf = (cx, cy, rot, col) => { x.save(); x.translate(cx, cy); x.rotate(rot); x.fillStyle = col; x.beginPath(); x.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2); x.fill(); x.restore(); };
    const fc = hex(d.fruit), lc = hex(d.leaf === 0x6a5a3a ? 0x5f8a3a : d.leaf);
    if (d.kind === 'bush' || d.kind === 'low' || d.kind === 'cone') { leaf(26, 14, -0.5, lc); leaf(38, 14, 0.5, lc); dot(21, 42, 10, fc); dot(42, 41, 10, fc); dot(32, 28, 10, fc); }
    else if (d.kind === 'spears') { x.strokeStyle = fc; x.lineWidth = 7; x.lineCap = 'round'; for (const [ax, tilt] of [[22, -4], [32, 0], [42, 4]]) { x.beginPath(); x.moveTo(ax, 54); x.lineTo(ax + tilt, 20); x.stroke(); } x.fillStyle = '#6a5a8a'; for (const ax of [18, 32, 46]) { x.beginPath(); x.arc(ax, 18, 4, 0, Math.PI * 2); x.fill(); } }
    else if (d.kind === 'cones') { for (const [cx, cy, rt] of [[22, 40, 0.5], [42, 38, -0.4], [32, 24, 0.1]]) { x.save(); x.translate(cx, cy); x.rotate(rt); x.fillStyle = fc; x.beginPath(); x.ellipse(0, 0, 8, 12, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(-1, -9, 2, 18); x.restore(); } }
    else { for (const [cx, cy, r] of [[22, 42, 11], [43, 40, 10], [32, 24, 9]]) { x.fillStyle = '#eadfc8'; x.fillRect(cx - 2.5, cy, 5, 12); x.fillStyle = fc; x.beginPath(); x.ellipse(cx, cy, r, r * 0.7, 0, Math.PI, 0); x.fill(); } }
    return (popTex[sp] = new THREE.CanvasTexture(c)); }
  let sparkTex = null; const sparkle = () => { if (sparkTex) return sparkTex; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 15); gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.35, 'rgba(255,236,150,.8)'); gr.addColorStop(1, 'rgba(255,220,100,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return (sparkTex = new THREE.CanvasTexture(c)); };
  function burst(s, n) { const mk = (map, sc, v, life, spin = 0) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); m.scale.setScalar(sc); m.position.set(s.x, s.y + 0.45, s.z); m.userData.v = v; m.userData.life = m.userData.max = life; m.userData.sc = sc; m.userData.spin = spin; scene.add(m); pops.push(m); };
    for (let k = 0; k < Math.min(5, n + 1); k++) { const a = k * 2.1 + 0.4; mk(popTexFor(s.sp), 0.17, new THREE.Vector3(Math.cos(a) * 0.7, 1.7 + (k % 3) * 0.4, Math.sin(a) * 0.7), 0.9); }
    for (let k = 0; k < 6; k++) { const a = k * 1.05; mk(sparkle(), 0.1 + (k % 2) * 0.05, new THREE.Vector3(Math.cos(a) * 1.0, 1.0 + (k % 3) * 0.5, Math.sin(a) * 1.0), 0.55); } }

  // ---- perks
  const perk = (k) => (skills?.perk ? skills.perk(k) || 0 : 0);
  const level = () => (skills ? skills.level('foraging') : 1);
  const regrowMs = (s) => (60000 + ((s.i * 7919) % 5) * 15000) /* 60-120 s (was 4-8 min) */ * Math.max(0.4, 1 - perk('regrow'));

  // ---- picking
  let near = null, picking = null, lastPick = 0;
  function info(s) { const d = SPECIES[s.sp]; if (!ready(s)) return { state: 'wait', label: `${d.emoji} ${d.name} regrowing`, sub: `back in ~${Math.max(1, Math.ceil((regrow[s.i] - Date.now()) / 60000))} min` };
    if (level() < d.lv) return { state: 'locked', label: `${d.emoji} ${d.name}`, sub: `needs 🧺 Foraging ${d.lv} (you're ${level()})` };
    return { state: 'ok', label: `${d.emoji} ${d.verb} ${d.name}?`, sub: `${coarse ? 'tap' : 'click or press G'} · +${d.xp} Foraging XP` }; }
  function pick(s) { if (!s || picking || isBusy()) return false; const i = info(s); if (i.state !== 'ok') { music?.sfx?.('click'); say(i.state === 'locked' ? `not yet... ${i.sub}` : `already picked, ${i.sub}`, 2.4); return false; }
    const d = SPECIES[s.sp], y = perk('pickyield'); const n = 1 + Math.floor(y) + (Math.random() < y % 1 ? 1 : 0) + (Math.random() < 0.35 ? 1 : 0);
    picking = { s, t: 0 }; lastPick = Date.now(); const pan = loadPantry(); pan[s.sp] = (pan[s.sp] || 0) + n; savePantry(pan);
    regrow[s.i] = Date.now() + regrowMs(s); try { localStorage.setItem(RK, JSON.stringify(regrow)); } catch {}
    const res = skills ? skills.grant('foraging', d.xp * n * 0.6 + d.xp * 0.4, { src: 'forage' }) : null; void res; try { act('forage', { sp: s.sp, n, item: s.sp }); } catch { /* extras are optional */ }
    burst(s, n); music?.sfx?.('pluck'); setTimeout(() => music?.sfx?.('pluck'), 140);
    toast.textContent = `+${n} ${d.emoji} ${d.name} → pantry · +${Math.round(d.xp * n * 0.6 + d.xp * 0.4)} 🧺 XP`; toast.hidden = false; toast.style.opacity = 1; toastT = 2.6;
    say(`ooh ${n} ${d.name}! these go in the pantry for cooking`, 2.6); return n; }
  btn.addEventListener('click', (e) => { e.stopPropagation(); pick(near); });
  addEventListener('keydown', (e) => { if ((e.key === 'g' || e.key === 'G') && !e.repeat && near && !btn.hidden && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) { e.preventDefault(); pick(near); } });
  // tap a plant directly
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  dom.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  dom.addEventListener('pointerup', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8 || isBusy()) return; const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(S.root, true)[0]; if (!hit) return; let o = hit.object; while (o && o.userData.forage == null) o = o.parent; if (!o) return; const s = spots[o.userData.forage];
    const p = walk?.on ? walk.pos : null; if (p && Math.hypot(p.x - s.x, p.z - s.z) > 4) { say(`walk closer to the ${SPECIES[s.sp].name}`, 2); return; } pick(s); });

  let refreshT = 0;
  function update(dt, t) {
    refreshT -= dt; if (refreshT < 0) { refreshT = 2; refresh(); }
    const p = walk?.on ? walk.pos : null; let best = null, bd = 2.6;
    if (p && !isBusy()) for (const s of spots) { const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd) { bd = d; best = s; } }
    near = best;
    if (best) { const i = info(best); btn.className = i.state === 'ok' ? '' : i.state; btn.innerHTML = `${i.label}<small>${i.sub}</small>`; btn.hidden = false; } else btn.hidden = true;
    if (picking) { picking.t += dt; const g = picking.s.g; g.rotation.z = Math.sin(picking.t * 38) * 0.08 * Math.max(0, 1 - picking.t / 0.7); if (picking.t > 0.7) { g.rotation.z = 0; picking = null; refresh(); } }
    for (let k = pops.length - 1; k >= 0; k--) { const m = pops[k]; m.userData.life -= dt; m.userData.v.y -= 7 * dt; m.position.addScaledVector(m.userData.v, dt); m.material.opacity = Math.min(1, m.userData.life * 3); { const u = Math.max(0.4, m.userData.life / m.userData.max); m.scale.setScalar(m.userData.sc * (0.6 + 0.4 * u)); } if (m.userData.life <= 0) { scene.remove(m); m.material.dispose(); pops.splice(k, 1); } }
    if (toastT > 0) { toastT -= dt; if (toastT < 0.4) toast.style.opacity = Math.max(0, toastT / 0.4); if (toastT <= 0) toast.hidden = true; }
  }
  return { update, pick, spots, species, get lastPick() { return lastPick; }, get near() { return near; }, get walkupOn() { return !btn.hidden; }, pantry: loadPantry, info,
    debug: { regrowAll() { for (const k in regrow) delete regrow[k]; try { localStorage.setItem(RK, '{}'); } catch {} refresh(); } } };
}

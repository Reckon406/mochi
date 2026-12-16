// 🔨 Smithing: a little forge + anvil by the rocky outcrop. Smelt the ore you mined into bars, then hammer out pickaxe upgrades (better mining),
// spinner lures (a small fishing bonus) and trinkets (a Yogo sapphire ring…) that sit on Mochi's rock shelf. Smithing is a skill like the others.
// Walk up ("🔨 forge?"), tap the forge, use ⋯ → 🔨 forge, or ?smith=1. State: meta.smith in the browser save (mochi.meta.v1); ore comes from the mine store.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { meta, saveMeta, act, bonus, toast, makePanel, menuButton, walkupButton, esc } from './meta.js';

export const BARS = {
  copper: { name: 'copper bar', icon: '🟠', ore: 'copper', need: 2, lvl: 1, xp: 18, color: 0xd07a3a },
  iron:   { name: 'iron bar',   icon: '🔩', ore: 'iron',   need: 2, lvl: 8, xp: 30, color: 0x8d9299 },
  silver: { name: 'silver bar', icon: '🥈', ore: 'silver', need: 2, lvl: 20, xp: 48, color: 0xe4ecf2 },
  gold:   { name: 'gold bar',   icon: '🥇', ore: 'gold',   need: 2, lvl: 35, xp: 70, color: 0xffc93a },
};
export const PICKS = [
  { id: 'copperpick', name: 'copper-edged pickaxe', icon: '⛏️', lvl: 3,  xp: 55,  cost: { bar: { copper: 3 } }, pick: 0.06, vein: 0.04, color: 0xd9803f, desc: 'quicker swings + a 4% wider sweet spot' },
  { id: 'ironpick',   name: 'iron-shod pickaxe',    icon: '⛏️', lvl: 15, xp: 110, cost: { bar: { iron: 3, copper: 1 } }, pick: 0.10, vein: 0.06, color: 0xa7b0b8, desc: 'quicker swings + a 6% wider sweet spot' },
  { id: 'silverpick', name: 'silver-tipped pickaxe', icon: '⛏️', lvl: 30, xp: 190, cost: { bar: { silver: 3, iron: 1 } }, pick: 0.14, vein: 0.09, color: 0xeaf2f8, desc: 'quicker swings + a 9% wider sweet spot' },
  { id: 'goldpick',   name: 'gold-crowned pickaxe', icon: '⛏️', lvl: 45, xp: 300, cost: { bar: { gold: 3, silver: 1 } }, pick: 0.18, vein: 0.12, color: 0xffd34a, desc: 'quicker swings + a 12% wider sweet spot' },
];
export const LURES = [
  { id: 'spinner', name: 'copper spinner lures (x3)', icon: '✨', lvl: 5, xp: 30, n: 3, cost: { bar: { copper: 1 } }, desc: 'each one gives your next catch a bigger, rarer-fish nudge' },
  { id: 'spoon', name: 'silver spoon lures (x5)', icon: '🥄', lvl: 22, xp: 70, n: 5, cost: { bar: { silver: 1 } }, desc: 'same nudge, more of them' },
];
export const TRINKETS = [
  { id: 'copperband', name: 'copper bracelet', icon: '📿', lvl: 10, xp: 60, cost: { bar: { copper: 2 } }, color: 0xd07a3a, gem: 0 },
  { id: 'silverbell', name: 'silver bell (for Biscuit)', icon: '🔔', lvl: 18, xp: 90, cost: { bar: { silver: 1 } }, color: 0xe4ecf2, gem: 0 },
  { id: 'garnetpendant', name: 'garnet pendant', icon: '🔴', lvl: 28, xp: 160, cost: { bar: { silver: 1 }, ore: { garnet: 1 } }, color: 0xe4ecf2, gem: 0xb3203e },
  { id: 'sapphirering', name: 'Yogo sapphire ring', icon: '💍', lvl: 42, xp: 320, cost: { bar: { gold: 1 }, ore: { sapphire: 1 } }, color: 0xffc93a, gem: 0x3a6cff },
];
export const pickById = (id) => PICKS.find((p) => p.id === id) || null;

export function createSmith({ scene, camera, dom, walk, skills, mine, site, groundY, isBusy = () => false, say = () => {}, sfx = () => {}, coarse = false, open: openFlag = false }) {
  const S = meta.smith; const lv = () => skills?.level?.('smithing') ?? 1;
  const bestPick = () => { let b = null; for (const p of PICKS) if (S.picks[p.id]) b = p; return b; };
  bonus.pick = () => bestPick()?.pick || 0; bonus.vein = () => bestPick()?.vein || 0; bonus.pickColor = () => bestPick()?.color || 0;
  bonus.lure = () => (S.lures > 0 ? 1 : 0); bonus.useLure = () => { if (S.lures > 0) { S.lures--; saveMeta(); return true; } return false; };

  /* ── the forge: stone hearth + chimney, anvil on a stump, water barrel, coal bucket, little sign. low-poly flat shading like the outcrop ── */
  const G = new THREE.Group(); G.name = 'smithy'; scene.add(G);
  const c = Math.cos(site.yaw), s = Math.sin(site.yaw); const LX = -5.6, LZ = 5.4; const wx = site.x + LX * c + LZ * s, wz = site.z - LX * s + LZ * c;
  G.position.set(wx, groundY(wx, wz), wz); G.rotation.y = site.yaw + 0.55; const X = wx, Z = wz;
  const procF = new THREE.Group(); procF.name = 'forgeProc'; G.add(procF);
  const flat = (col, r = 0.92, extra = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: r, flatShading: true, ...extra });
  const box = (w, h, d, x, y, z, m, parent = procF) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = true; q.receiveShadow = true; parent.add(q); return q; };
  const stone = flat(0x84807a), stoneD = flat(0x5f5b57), iron = flat(0x3a3f46, 0.45, { metalness: 0.6 }), wood = flat(0x8a5a36, 0.9), ember = new THREE.MeshStandardMaterial({ color: 0x3a1208, emissive: 0xff5a14, emissiveIntensity: 1.3, roughness: 0.6 });
  box(1.7, 0.2, 1.3, 0, 0.1, 0, stoneD); box(1.5, 0.75, 1.1, 0, 0.55, 0, stone);                  /* hearth block */
  box(1.6, 0.1, 1.2, 0, 0.97, 0, stoneD);                                                             /* top slab */
  box(0.9, 0.42, 0.06, 0, 0.62, 0.55, flat(0x1b1412));                                                /* fire mouth */
  const coals = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.4), ember); coals.position.set(0, 0.5, 0.42); procF.add(coals);
  box(0.52, 1.5, 0.52, 0, 1.7, -0.25, stone); box(0.64, 0.1, 0.64, 0, 2.5, -0.25, stoneD);            /* chimney + cap */
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.55, 4), stoneD); hood.position.set(0, 1.36, -0.12); hood.rotation.y = Math.PI / 4; hood.scale.set(1.1, 1, 0.85); hood.castShadow = true; procF.add(hood);
  { const a = new THREE.Group(); a.position.set(1.6, 0, 0.5); a.rotation.y = -0.35; G.add(a);                                           /* anvil on a stump */
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.38, 0.55, 9), wood); stump.position.y = 0.27; stump.castShadow = true; a.add(stump);
    box(0.5, 0.12, 0.3, 0, 0.61, 0, iron, a); box(0.26, 0.16, 0.2, 0, 0.75, 0, iron, a); box(0.62, 0.14, 0.34, 0, 0.9, 0, iron, a);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.38, 6), iron); horn.rotation.z = Math.PI / 2; horn.position.set(0.5, 0.9, 0); a.add(horn);
    var hammer = new THREE.Group(); hammer.position.set(-0.08, 1.0, 0.02); a.add(hammer); const hh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.5, 6), wood); hh.position.y = 0.2; hammer.add(hh); const hd = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.12), iron); hd.position.y = 0.46; hammer.add(hd); hammer.rotation.z = -1.1; hammer.position.y = 1.04; var anvilTop = a; }
  const procA = anvilTop.children.slice();
  { const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.7, 10), wood); barrel.position.set(-1.45, 0.35, 0.35); barrel.castShadow = true; G.add(barrel);
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.31, 10).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a8ac8, roughness: 0.1, metalness: 0.2 })); w.position.set(-1.45, 0.69, 0.35); G.add(w);
    for (const y of [0.18, 0.5]) { const band = new THREE.Mesh(new THREE.TorusGeometry(0.33 - (y < 0.3 ? 0.02 : 0), 0.02, 5, 14).rotateX(Math.PI / 2), iron); band.position.set(-1.45, y, 0.35); G.add(band); }
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 8), flat(0x2f2f34)); bucket.position.set(-1.0, 0.15, 0.95); G.add(bucket); for (let k = 0; k < 6; k++) { const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.06, 0), flat(0x15151a)); lump.position.set(-1.0 + Math.cos(k * 1.1) * 0.1, 0.32, 0.95 + Math.sin(k * 1.1) * 0.1); G.add(lump); } }
  { const sg = new THREE.Group(); sg.position.set(-2.25, 0, 1.35); sg.rotation.y = 0.25; G.add(sg); const pole = box(0.08, 1.1, 0.08, 0, 0.55, 0, wood, sg); void pole;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const x = cv.getContext('2d'); x.fillStyle = '#6b4526'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#f3e3c0'; x.fillRect(6, 6, 244, 84); x.fillStyle = '#3a2412'; x.font = '800 40px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🔨 forge', 128, 52);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.34), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide })); pl.position.y = 1.0; sg.add(pl); }
  let glbGlow = false; const FORGE_YAW = 0, ANVIL_YAW = 0, FORGE_CHIM = [0.87, 0.01]; /* chimney top of the GLB forge (measured from its vertices) */ const fireBits = new THREE.Group(); fireBits.visible = false; G.add(fireBits);
  /* AI reskin (TRELLIS): stone forge + anvil-on-stump GLBs replace the procedural meshes; procedural stays as the fallback if loading fails */
  const models = { forge: false, anvil: false };
  { const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); const base = (import.meta.env?.BASE_URL || '/') + 'models/props/';
    const fit = (sc, size, axis) => { sc.updateMatrixWorld(true); let bb = new THREE.Box3().setFromObject(sc); const d = bb.getSize(new THREE.Vector3()); const k = size / (axis === 'y' ? d.y : Math.max(d.x, d.z)); sc.scale.setScalar(k); sc.updateMatrixWorld(true); bb = new THREE.Box3().setFromObject(sc);
      sc.position.x -= (bb.min.x + bb.max.x) / 2; sc.position.z -= (bb.min.z + bb.max.z) / 2; sc.position.y -= bb.min.y; sc.traverse((o) => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); if (o.material?.map) o.material.map.colorSpace = THREE.SRGBColorSpace; o.material = new THREE.MeshStandardMaterial({ map: o.material.map, color: new THREE.Color(1.9, 1.85, 1.75), roughness: 0.9, metalness: 0, emissive: 0xffffff, emissiveMap: o.material.map, emissiveIntensity: 0.32 }); o.castShadow = true; o.receiveShadow = true; } }); return sc; };
    if (!new URLSearchParams(location.search).has('smithproc')) {
      L.load(base + 'stone_forge.glb', (g) => { try { const sc = fit(g.scene, 1.7, 'y'); sc.rotation.y = FORGE_YAW; sc.position.y -= 0.03; sc.name = 'forgeGLB'; sc.traverse((o) => { if (o.isMesh) { o.material.color.setRGB(3.3, 3.2, 3.05); o.material.emissiveIntensity = 0.85; } }); G.add(sc); procF.visible = false; models.forge = true;
          glbGlow = true; } catch (e) { console.warn('[smith] forge model failed', e.message); } }, undefined, (e) => console.warn('[smith] forge model load failed', e?.message || e));
      L.load(base + 'anvil_stump.glb', (g) => { try { const sc = fit(g.scene, 0.95, 'y'); sc.rotation.y = ANVIL_YAW; sc.position.y -= 0.02; sc.name = 'anvilGLB'; anvilTop.add(sc); for (const o of procA) o.visible = false; models.anvil = true; } catch (e) { console.warn('[smith] anvil model failed', e.message); } }, undefined, (e) => console.warn('[smith] anvil model load failed', e?.message || e));
    } }
  /* fire glow + smoke + sparks */
  const softTex = (a, b) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); };
  const glowTex = softTex('rgba(255,170,60,.95)', 'rgba(255,90,20,0)'), smokeTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, 'rgba(104,100,98,.97)'); g.addColorStop(0.45, 'rgba(118,114,112,.8)'); g.addColorStop(0.8, 'rgba(150,146,144,.22)'); g.addColorStop(1, 'rgba(160,156,154,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })(), sparkTex = softTex('rgba(255,240,170,1)', 'rgba(255,150,40,0)');
  /* small flames + rising embers over the GLB coal bed (only shown once the GLB is in) */
  const flames = [], embers = [];
  { const fm = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.07 + (i % 2) * 0.03, 0.26 + (i % 3) * 0.06, 6), fm.clone()); f.position.set((i - 2) * 0.11, 0.12, ((i * 7) % 3 - 1) * 0.09); fireBits.add(f); flames.push(f); }
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.36, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); core.position.y = 0.01; fireBits.add(core);
    for (let i = 0; i < 10; i++) { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: 0xffb050, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); e.scale.setScalar(0.05); fireBits.add(e); e.userData.k = i; embers.push({ e, t: i / 10 }); } }

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); glow.position.set(0, 0.62, 0.7); glow.scale.set(1.3, 1.0, 1); G.add(glow);
  const smokes = []; for (let i = 0; i < 7; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); sp.userData.k = i; sp.position.set(0, 2.6, -0.25); G.add(sp); smokes.push({ sp, t: i / 7 * 4.2 }); }
  const sparks = []; for (let i = 0; i < 18; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); sp.visible = false; anvilTop.add(sp); sparks.push({ sp, life: 0, v: new THREE.Vector3() }); }
  let hamT = -1, hamLeft = 0; const burst = (n) => { let k = 0; for (const q of sparks) { if (q.life > 0) continue; if (k++ >= n) break; q.life = 0.5 + Math.random() * 0.3; q.sp.position.set((Math.random() - 0.5) * 0.3, 1.0, (Math.random() - 0.5) * 0.2); q.v.set((Math.random() - 0.5) * 2.4, 1.6 + Math.random() * 1.8, (Math.random() - 0.5) * 2.4); q.sp.scale.setScalar(0.13); q.sp.visible = true; } };

  /* ── trinkets on the rock shelf (top plank), built from what you own ── */
  const trinketMeshes = {}; const shelf = mine?.shelf || null;
  function trinketMesh(T) { const g = new THREE.Group(); const m = flat(T.color, 0.3, { metalness: 0.7 });
    if (T.id === 'copperband') { const b = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 16), m); b.rotation.x = Math.PI / 2 - 0.5; b.position.y = 0.09; g.add(b); }
    else if (T.id === 'silverbell') { const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8, 0, 6.29, 0, 2.2), m); b.position.y = 0.08; g.add(b); const k = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), flat(0x555555)); k.position.y = 0.01; g.add(k); }
    else if (T.id === 'garnetpendant') { const ch = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.01, 5, 18), m); ch.position.y = 0.12; g.add(ch); const j = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), new THREE.MeshStandardMaterial({ color: T.gem, emissive: T.gem, emissiveIntensity: 0.4, flatShading: true, roughness: 0.2 })); j.position.y = 0.04; j.scale.y = 1.4; g.add(j); }
    else { const r = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.017, 6, 16), m); r.position.y = 0.075; g.add(r); const j = new THREE.Mesh(new THREE.OctahedronGeometry(0.04, 0), new THREE.MeshStandardMaterial({ color: T.gem, emissive: T.gem, emissiveIntensity: 0.7, flatShading: true, roughness: 0.15 })); j.position.y = 0.14; j.scale.y = 1.35; g.add(j); g.userData.gem = j; }
    return g; }
  function placeTrinkets() { if (!shelf) return; TRINKETS.forEach((T, i) => { if (S.trinkets[T.id] && !trinketMeshes[T.id]) { const g = trinketMesh(T); g.position.set(-0.66 + i * 0.44, 1.09, 0.1); g.rotation.y = 0.4; shelf.add(g); trinketMeshes[T.id] = g; } }); }
  placeTrinkets();

  /* ── panel ── */
  const P = makePanel('smithPanel', '🔨 The forge'); let tab = 'smelt';
  const oreN = (id) => mine?.oreCount?.(id) | 0; const barN = (id) => S.bars[id] | 0;
  const costTxt = (cost) => [...Object.entries(cost.bar || {}).map(([k, n]) => BARS[k].icon + ' ' + n + ' ' + k + ' bar' + (n > 1 ? 's' : '')), ...Object.entries(cost.ore || {}).map(([k, n]) => '🪨 ' + n + ' ' + k)].join(' + ');
  const canPay = (cost) => Object.entries(cost.bar || {}).every(([k, n]) => barN(k) >= n) && Object.entries(cost.ore || {}).every(([k, n]) => oreN(k) >= n);
  function pay(cost) { for (const [k, n] of Object.entries(cost.bar || {})) S.bars[k] -= n; for (const [k, n] of Object.entries(cost.ore || {})) mine?.spendOre?.(k, n); }
  const xpLine = () => { const p = skills?.progress?.('smithing'); return p ? 'Smithing Lv ' + p.L + (p.next ? ' · ' + Math.round(p.toNext) + ' xp to next' : ' · max') : ''; };
  function render() {
    const tabs = [['smelt', '🔥 Smelt'], ['picks', '⛏️ Pickaxes'], ['lures', '🎣 Lures'], ['trinkets', '💍 Trinkets']];
    const chips = Object.entries(BARS).map(([k, b]) => '<span title="' + b.name + '">' + b.icon + ' ' + barN(k) + '</span>').join(' · ');
    let h = '<div style="opacity:.8;margin:-2px 0 6px">' + xpLine() + '</div><div style="margin-bottom:6px">bars: ' + chips + ' · lures: ✨ ' + (S.lures | 0) + '</div><div class="tabs">' + tabs.map(([k, n]) => '<button data-tab="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>';
    if (tab === 'smelt') h += Object.entries(BARS).map(([k, b]) => { const lock = lv() < b.lvl, ok = !lock && oreN(b.ore) >= b.need; return '<div class="row ' + (lock ? 'lock' : '') + '"><div class="ic">' + b.icon + '</div><div class="tx"><b>' + b.name + '</b><small>' + b.need + ' ' + b.ore + ' ore → 1 bar · ' + (lock ? 'Smithing ' + b.lvl : 'you have ' + oreN(b.ore) + ' ore') + '</small></div><button class="go" data-smelt="' + k + '" ' + (ok ? '' : 'disabled') + '>smelt</button></div>'; }).join('') + '<div style="opacity:.7;font-size:12px;margin-top:6px">ore comes from the ⛏️ mine game on the hill. gems (garnet, Yogo sapphire) go into trinkets.</div>';
    const craftRows = (list, kind) => list.map((r) => { const lock = lv() < r.lvl, owned = kind !== 'lures' && (kind === 'picks' ? S.picks[r.id] : S.trinkets[r.id]), ok = !lock && !owned && canPay(r.cost);
      return '<div class="row ' + (lock ? 'lock' : owned ? 'done' : '') + '"><div class="ic">' + r.icon + '</div><div class="tx"><b>' + esc(r.name) + '</b><small>' + (r.desc ? esc(r.desc) + ' · ' : '') + costTxt(r.cost) + (lock ? ' · Smithing ' + r.lvl : '') + '</small></div><button class="go" data-craft="' + kind + ':' + r.id + '" ' + (ok ? '' : 'disabled') + '>' + (owned ? 'made ✓' : 'craft') + '</button></div>'; }).join('');
    if (tab === 'picks') h += craftRows(PICKS, 'picks') + '<div style="opacity:.7;font-size:12px;margin-top:6px">your best pickaxe is used automatically in the mine game.</div>';
    if (tab === 'lures') h += craftRows(LURES, 'lures');
    if (tab === 'trinkets') h += craftRows(TRINKETS, 'trinkets') + '<div style="opacity:.7;font-size:12px;margin-top:6px">finished trinkets sit on the 🗄️ rock shelf by the outcrop.</div>';
    P.body.innerHTML = h;
  }
  const grant = (xp, src) => { const r = skills?.grant?.('smithing', xp, { src }); return r; };
  function work(done) { hamT = 0; hamLeft = 3; sfx('thunk'); pending = done; }
  let pending = null;
  P.body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; render(); return; }
    if (hamT >= 0) return; const sm = e.target.closest('[data-smelt]'); const cr = e.target.closest('[data-craft]');
    if (sm) { const k = sm.dataset.smelt, b = BARS[k]; if (lv() < b.lvl || !mine?.spendOre?.(b.ore, b.need)) return; work(() => { S.bars[k] = (S.bars[k] | 0) + 1; const r = grant(b.xp, 'smelt'); saveMeta(); act('smith', { kind: 'smelt', item: k, n: 1 }); toast(b.icon + ' +1 ' + b.name + '<small>+' + (r?.gain ?? b.xp) + ' Smithing XP</small>'); render(); }); }
    if (cr) { const [kind, id] = cr.dataset.craft.split(':'); const r = (kind === 'picks' ? PICKS : kind === 'lures' ? LURES : TRINKETS).find((q) => q.id === id); if (!r || lv() < r.lvl || !canPay(r.cost)) return; pay(r.cost);
      work(() => { if (kind === 'picks') S.picks[id] = 1; else if (kind === 'lures') S.lures = (S.lures | 0) + r.n; else { S.trinkets[id] = 1; placeTrinkets(); }
        const g = grant(r.xp, 'craft'); saveMeta(); act('smith', { kind: 'craft', item: id, n: 1, tier: kind }); if (kind === 'picks') act('smithpick', { n: 1, item: id }); if (kind === 'trinkets') act('trinket', { n: 1, item: id });
        toast(r.icon + ' ' + esc(r.name) + (kind === 'lures' ? ' ×' + r.n : '') + '<small>+' + (g?.gain ?? r.xp) + ' Smithing XP' + (kind === 'trinkets' ? ' · on the rock shelf' : kind === 'picks' ? ' · equipped' : '') + '</small>', { cls: 'gold' }); render(); }); }
  });
  const open = () => { render(); P.open(); }; menuButton('smithBtn', '🔨 forge', 'smelt ore and craft at the forge', open);
  skills?.on?.('change', () => { if (P.isOpen) render(); });

  /* ── walk-up + tap ── */
  const btn = walkupButton('smithWalkup', '#e0873a,#a4501a'); btn.innerHTML = '<span class="wt">🔨 forge?</span><small>' + (coarse ? 'tap to smelt + craft' : 'click or press F') + '</small>';
  let near = false; btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); btn.blur(); open(); });
  addEventListener('keydown', (e) => { if (near && !P.isOpen && (e.key === 'f' || e.key === 'F') && !/INPUT|TEXTAREA/.test(e.target.tagName) && !isBusy()) { open(); } });
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2();
  dom.addEventListener('click', (e) => { if (isBusy() || P.isOpen) return; const r = dom.getBoundingClientRect(); nd.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(nd, camera); const h = ray.intersectObject(G, true)[0]; if (!h) return;
    const p = walk?.on ? walk.pos : null; if (p && Math.hypot(p.x - X, p.z - Z) > 5) { say('walk closer to the forge', 2); return; } open(); });
  let t0 = 0;
  const smokeAt = [0, 2.6, -0.25];
  function update(dt, t) {
  if (glbGlow) { glow.position.set(0.0, 1.02, 0.02); glow.scale.set(0.85, 0.6, 1); smokeAt[0] = FORGE_CHIM[0]; smokeAt[1] = 1.75; smokeAt[2] = FORGE_CHIM[1]; fireBits.position.set(0.0, 0.86, 0.02); fireBits.visible = true; glbGlow = 'done'; }
    if (fireBits.visible) { flames.forEach((f, i) => { const k = 0.8 + 0.25 * Math.sin(t * 11 + i * 1.7) + 0.1 * Math.sin(t * 23 + i); f.scale.set(1, k, 1); f.material.opacity = 0.55 + 0.25 * Math.sin(t * 9 + i); });
      for (const q of embers) { q.t = (q.t + dt * 0.45) % 1; const u = q.t; q.e.position.set(Math.sin(u * 9 + q.e.userData.k) * 0.12 + (u - 0.5) * 0.2, 0.05 + u * 0.9, Math.cos(u * 7 + q.e.userData.k) * 0.1); q.e.material.opacity = 0.9 * Math.sin(Math.PI * u); } }
    t0 += dt; const flick = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.07; glow.material.opacity = flick; glow.scale.set((glbGlow === 'done' ? 0.8 : 1.2) * flick + 0.1, (glbGlow === 'done' ? 0.55 : 0.9) * flick + 0.1, 1); ember.emissiveIntensity = 1.0 + flick * 0.5;
    for (const q of smokes) { q.t += dt; const u = (q.t % 4.2) / 4.2, k = q.sp.userData.k; q.sp.position.set(smokeAt[0] + Math.sin(q.t * 0.7 + k) * 0.22 * u + u * 0.25, smokeAt[1] + u * 2.4, smokeAt[2] + u * 0.15); q.sp.scale.setScalar(0.5 + u * 1.5); q.sp.material.opacity = 0.95 * Math.min(1, u * 6) * Math.pow(1 - u, 0.8); q.sp.material.rotation = k * 0.9 + q.t * 0.15; }
    if (hamT >= 0) { hamT += dt; const per = 0.28; const ph = (hamT / per) % 1; hammer.rotation.z = -1.1 + Math.sin(Math.min(1, ph / 0.5) * Math.PI) * -0.0 - Math.sin(Math.min(1, ph) * Math.PI) * 0.9; hammer.position.y = 1.04 + Math.sin(Math.min(1, ph) * Math.PI) * 0.35;
      if (Math.floor(hamT / per) !== Math.floor((hamT - dt) / per) && hamT > per * 0.5) { burst(7); sfx('thunk'); hamLeft--; }
      if (hamT > per * 3.2) { hamT = -1; hammer.rotation.z = -1.1; hammer.position.y = 1.04; const f = pending; pending = null; f?.(); } }
    for (const q of sparks) { if (q.life <= 0) continue; q.life -= dt; q.v.y -= 6 * dt; q.sp.position.addScaledVector(q.v, dt); q.sp.material.opacity = Math.max(0, q.life * 2); if (q.life <= 0) q.sp.visible = false; }
    for (const k in trinketMeshes) { const g = trinketMeshes[k].userData.gem; if (g) g.rotation.y += dt * 1.4; }
    const p = walk?.on ? walk.pos : null; near = !!p && !isBusy() && Math.hypot(p.x - X, p.z - Z) < 3.4 && !P.isOpen; if (near) { btn.hidden = false; } else btn.hidden = true;
  }
  if (openFlag) setTimeout(open, 600);
  return { update, open, close: P.close, group: G, get walkupOn() { return !btn.hidden; }, get isOpen() { return P.isOpen; }, state: S, pos: { x: X, z: Z }, best: bestPick,
    debug: { give(bars = {}, lures = 0) { for (const k in bars) S.bars[k] = (S.bars[k] | 0) + bars[k]; S.lures += lures; saveMeta(); if (P.isOpen) render(); }, setTab(k) { tab = k; render(); } } };
}

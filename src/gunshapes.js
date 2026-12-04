// Real-looking (but stylized) firearm models, shared by the 3D range guns (range.js) and the Gun-O-Matic pictures (vending.js).
// Side-profile data: z = forward along the barrel, y = up. Guns point +z, origin at the trigger. Parts are painted in list order in 2D.
// Part kinds: poly {pts,w} extruded profile · line {pts,t,w} thick polyline (guards, levers) · box {z0,z1,y0,y1,w,x} · cyl {z0,z1,y,r,r1,x,seg}
//             cylx {x0,x1,z,y,r} (sticks out sideways, 3D only) · sph {z,y,x,r}.  Materials: wood steel brass black dark glass case.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const P = (m, pts, w = 0.04, o = {}) => ({ k: 'poly', m, pts, w, ...o });
const L = (m, pts, t = 0.009, w = 0.01) => ({ k: 'line', m, pts, t, w });
const Bx = (m, z0, z1, y0, y1, w, x = 0) => ({ k: 'box', m, z0, z1, y0, y1, w, x });
const Cy = (m, z0, z1, y, r, o = {}) => ({ k: 'cyl', m, z0, z1, y, r, ...o });
const Cx = (m, x0, x1, z, y, r) => ({ k: 'cylx', m, x0, x1, z, y, r });
const Sp = (m, z, y, r, x = 0) => ({ k: 'sph', m, z, y, r, x });

export const GUN_DATA = {
  // ── .22 rifle: slim sporter, bolt handle, pistol-grip walnut stock, open sights ──
  rifle22: { bore: 0.02, tip: 0.62, parts: [
    P('wood', [[-0.405, -0.005], [-0.3, 0.014], [-0.19, 0.032], [-0.1, 0.03], [-0.05, 0.02], [0, 0.012], [0.15, 0.012], [0.37, 0.008], [0.385, -0.018], [0.37, -0.038], [0.16, -0.042], [0.08, -0.03], [-0.045, -0.03], [-0.047, -0.098], [-0.06, -0.114], [-0.096, -0.114], [-0.115, -0.092], [-0.16, -0.062], [-0.26, -0.068], [-0.385, -0.098], [-0.41, -0.08]], 0.042),
    L('black', [[-0.407, -0.005], [-0.39, -0.094]], 0.012, 0.044),
    L('brass', [[-0.113, -0.088], [-0.095, -0.112], [-0.062, -0.113]], 0.006, 0.044),
    Bx('steel', -0.1, 0.1, -0.002, 0.052, 0.034),
    Cy('steel', -0.17, -0.09, 0.034, 0.0125),
    Cx('steel', 0.012, 0.058, -0.075, 0.03, 0.005), Sp('steel', -0.075, 0.03, 0.0125, 0.065),
    Cy('steel', 0.1, 0.62, 0.02, 0.0125, { seg: 10 }), Cy('steel', 0.6, 0.62, 0.02, 0.0148, { seg: 10 }),
    Bx('steel', 0.165, 0.185, 0.03, 0.043, 0.016), Bx('steel', 0.595, 0.605, 0.03, 0.044, 0.004), Sp('brass', 0.6, 0.044, 0.004),
    L('steel', [[-0.05, -0.03], [-0.046, -0.06], [-0.025, -0.072], [0.035, -0.072], [0.062, -0.058], [0.075, -0.03]], 0.009, 0.01),
    L('steel', [[0.0, -0.03], [-0.008, -0.058]], 0.008, 0.008),
  ] },
  // ── revolver: single-action Army, fluted cylinder, octagonal barrel, ejector rod, hammer, wood grip, brass guard ──
  revolver: { bore: 0.062, tip: 0.3, parts: [
    P('wood', [[0.004, 0.02], [-0.04, -0.118], [-0.058, -0.132], [-0.1, -0.13], [-0.116, -0.11], [-0.092, -0.02], [-0.075, 0.03]], 0.034),
    P('case', [[-0.088, 0.04], [-0.072, 0.07], [-0.04, 0.09], [0.02, 0.092], [0.02, -0.012], [-0.02, -0.012], [-0.05, 0.0], [-0.088, 0.02]], 0.05, { smooth: 2 }),
    L('brass', [[-0.062, -0.131], [-0.104, -0.128]], 0.007, 0.036),
    P('case', [[-0.05, 0.08], [-0.085, 0.1], [-0.122, 0.106], [-0.124, 0.094], [-0.095, 0.088], [-0.072, 0.066]], 0.012, { smooth: 1 }),
    Bx('case', 0.0, 0.1, 0.082, 0.092, 0.024), Bx('case', 0.09, 0.128, 0.024, 0.05, 0.034),
    Cy('steel', 0.012, 0.092, 0.05, 0.034, { seg: 12 }), Cy('dark', 0.026, 0.031, 0.05, 0.0352, { seg: 12 }), Cy('dark', 0.072, 0.077, 0.05, 0.0352, { seg: 12 }),
    Cy('steel', 0.095, 0.3, 0.064, 0.0145, { seg: 8 }), Cy('steel', 0.1, 0.275, 0.034, 0.0075), Cy('steel', 0.275, 0.289, 0.034, 0.0105),
    Bx('steel', 0.282, 0.296, 0.076, 0.094, 0.006),
    L('brass', [[-0.02, -0.052], [0.0, -0.058], [0.03, -0.045], [0.045, -0.015], [0.035, 0.0]], 0.008, 0.012),
    L('steel', [[0.012, 0.0], [0.007, -0.032]], 0.007, 0.008),
  ] },
  // ── lever-action: brass receiver, octagon barrel, tube magazine, big finger-lever loop, hammer, straight-grip stock ──
  lever: { bore: 0.03, tip: 0.62, parts: [
    P('wood', [[-0.405, -0.002], [-0.3, 0.02], [-0.17, 0.032], [-0.07, 0.028], [0, 0.015], [0, -0.03], [-0.09, -0.042], [-0.14, -0.048], [-0.26, -0.072], [-0.39, -0.108], [-0.41, -0.088]], 0.042),
    P('wood', [[0.1, 0.0], [0.34, 0.0], [0.352, -0.02], [0.34, -0.04], [0.1, -0.04]], 0.04),
    L('brass', [[-0.407, -0.002], [-0.393, -0.1]], 0.012, 0.044),
    P('brass', [[-0.095, 0.04], [-0.075, 0.066], [0.14, 0.066], [0.14, -0.04], [-0.03, -0.04], [-0.095, 0.0]], 0.035, { smooth: 1 }), Bx('steel', -0.04, 0.09, 0.063, 0.068, 0.014),
    P('steel', [[-0.065, 0.06], [-0.1, 0.082], [-0.108, 0.072], [-0.085, 0.05]], 0.012),
    Cy('steel', 0.12, 0.62, 0.03, 0.0125, { seg: 8 }), Cy('steel', 0.1, 0.56, 0.003, 0.0095), Cy('brass', 0.56, 0.575, 0.003, 0.0115), Cy('steel', 0.35, 0.37, 0.016, 0.019),
    Bx('steel', 0.165, 0.19, 0.042, 0.052, 0.018), Bx('steel', 0.595, 0.607, 0.042, 0.056, 0.004), Sp('brass', 0.6, 0.056, 0.004),
    L('steel', [[-0.09, -0.04], [-0.1, -0.075], [-0.08, -0.098], [0.02, -0.1], [0.09, -0.09], [0.115, -0.065], [0.1, -0.04]], 0.009, 0.011),
    L('steel', [[0.0, -0.04], [-0.006, -0.066]], 0.008, 0.008),
  ] },
  // ── pump shotgun: wide barrel + vent rib + magazine tube, grooved pump fore-end, tall receiver with ejection port, bead sight ──
  shotgun: { bore: 0.035, tip: 0.64, parts: [
    P('wood', [[-0.43, 0.0], [-0.3, 0.026], [-0.18, 0.038], [-0.09, 0.034], [-0.04, 0.03], [-0.035, -0.04], [-0.05, -0.06], [-0.06, -0.1], [-0.1, -0.104], [-0.125, -0.085], [-0.17, -0.058], [-0.28, -0.072], [-0.4, -0.112], [-0.435, -0.09]], 0.044),
    L('black', [[-0.432, 0.0], [-0.417, -0.1]], 0.014, 0.046),
    P('steel', [[-0.068, 0.056], [0.13, 0.06], [0.136, -0.045], [-0.045, -0.045], [-0.072, -0.01]], 0.034, { smooth: 1 }),
    Bx('black', 0.0, 0.075, 0.008, 0.042, 0.0358),
    L('steel', [[-0.035, -0.045], [-0.03, -0.07], [-0.01, -0.082], [0.05, -0.082], [0.075, -0.065], [0.085, -0.045]], 0.009, 0.01),
    Cy('steel', 0.12, 0.64, 0.035, 0.016, { seg: 10 }), Bx('steel', 0.12, 0.64, 0.05, 0.057, 0.007), Sp('brass', 0.63, 0.06, 0.0055),
    Cy('steel', 0.12, 0.55, -0.001, 0.0145, { seg: 10 }), Cy('steel', 0.55, 0.575, -0.001, 0.0175, { seg: 10 }),
    Cy('steel', 0.13, 0.21, -0.012, 0.005, { x: 0.017 }), Cy('steel', 0.13, 0.21, -0.012, 0.005, { x: -0.017 }),
    P('wood', [[0.2, 0.017], [0.39, 0.017], [0.408, -0.02], [0.39, -0.055], [0.21, -0.06], [0.19, -0.02]], 0.05),
    Bx('dark', 0.235, 0.241, -0.05, 0.012, 0.0512), Bx('dark', 0.26, 0.266, -0.05, 0.012, 0.0512), Bx('dark', 0.285, 0.291, -0.05, 0.012, 0.0512), Bx('dark', 0.31, 0.316, -0.05, 0.012, 0.0512), Bx('dark', 0.335, 0.341, -0.05, 0.012, 0.0512),
    L('steel', [[0.0, -0.045], [-0.006, -0.068]], 0.008, 0.008),
  ] },
  // ── scoped hunting rifle: round receiver + bolt with knob, tapered barrel, Monte-Carlo walnut stock, scope on rings ──
  scoped: { bore: 0.03, tip: 0.68, parts: [
    P('wood', [[-0.41, 0.0], [-0.3, 0.03], [-0.2, 0.05], [-0.11, 0.04], [-0.05, 0.024], [0, 0.016], [0.14, 0.014], [0.34, 0.01], [0.362, -0.012], [0.35, -0.032], [0.16, -0.038], [0.08, -0.03], [-0.045, -0.03], [-0.047, -0.1], [-0.06, -0.118], [-0.1, -0.118], [-0.125, -0.095], [-0.165, -0.065], [-0.26, -0.07], [-0.39, -0.105], [-0.415, -0.085]], 0.042),
    L('black', [[-0.412, 0.0], [-0.395, -0.102]], 0.013, 0.044),
    L('dark', [[-0.12, -0.092], [-0.097, -0.116], [-0.062, -0.117]], 0.007, 0.044),
    Cy('steel', -0.09, 0.11, 0.033, 0.019, { seg: 12 }), Cy('steel', -0.17, -0.09, 0.034, 0.0135, { seg: 10 }),
    Cx('steel', 0.012, 0.056, -0.078, 0.026, 0.0055), Sp('steel', -0.078, 0.02, 0.0135, 0.066),
    Cy('steel', 0.11, 0.3, 0.03, 0.0155, { seg: 10 }), Cy('steel', 0.3, 0.68, 0.03, 0.0125, { seg: 10 }), Cy('steel', 0.665, 0.68, 0.03, 0.0148, { seg: 10 }),
    Bx('steel', 0.005, 0.02, 0.05, 0.072, 0.02), Bx('steel', 0.12, 0.135, 0.05, 0.072, 0.02),
    Cy('black', -0.06, 0.16, 0.088, 0.0145, { seg: 12 }), Cy('black', 0.16, 0.26, 0.088, 0.0145, { r1: 0.0245, seg: 12 }), Cy('black', -0.115, -0.06, 0.088, 0.0215, { r1: 0.0145, seg: 12 }),
    Cy('black', 0.002, 0.023, 0.088, 0.0185, { seg: 12 }), Cy('black', 0.117, 0.138, 0.088, 0.0185, { seg: 12 }),
    Bx('black', 0.036, 0.056, 0.098, 0.112, 0.016), Cx('black', 0.012, 0.03, 0.046, 0.088, 0.008),
    Cy('glass', 0.258, 0.262, 0.088, 0.0225, { seg: 12 }), Cy('glass', -0.117, -0.113, 0.088, 0.0175, { seg: 12 }),
    L('steel', [[-0.045, -0.03], [-0.04, -0.06], [-0.02, -0.072], [0.045, -0.072], [0.07, -0.058], [0.08, -0.03]], 0.009, 0.01),
    L('steel', [[0.005, -0.03], [-0.003, -0.058]], 0.008, 0.008),
  ] },
};

// ───────────────────────── 3D ─────────────────────────
export const GUN_MATS = ['wood', 'steel', 'brass', 'black', 'dark', 'glass', 'case'];
const MI = Object.fromEntries(GUN_MATS.map((m, i) => [m, i]));
const clean = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; };
// z=forward profile polygon → extrude across x (thickness w), centred
function chaikin(pts, n = 2) { // round off a polygon's corners (stocks and grips are curvy)
  for (let k = 0; k < n; k++) { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } pts = o; } return pts;
}
function chaikinOpen(pts, n = 2) { for (let k = 0; k < n && pts.length > 2; k++) { const o = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(pts[pts.length - 1]); pts = o; } return pts; }
const polySmooth = (p) => p.smooth ?? (p.m === 'wood' ? 2 : 0);
function extrude(pts, w, bev) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const bt = Math.min(bev, w * 0.25), bs = bev * 0.75, depth = Math.max(0.001, w - 2 * bt);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelOffset: -bs * 0.5, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2); return g;
}
function band(pts, t) { // open polyline → polygon outline of width t
  const n = pts.length, left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    left.push([pts[i][0] - dy * t / 2, pts[i][1] + dx * t / 2]); right.push([pts[i][0] + dy * t / 2, pts[i][1] - dx * t / 2]);
  }
  return left.concat(right.reverse());
}
export function gunGeometry(id) {
  const D = GUN_DATA[id], by = GUN_MATS.map(() => []);
  for (const p of D.parts) {
    let g;
    if (p.k === 'poly') g = extrude(chaikin(p.pts, polySmooth(p)), p.w, p.bevel ?? 0.0035);
    else if (p.k === 'line') g = extrude(band(chaikinOpen(p.pts), p.t), p.w, Math.min(0.0025, p.t * 0.25));
    else if (p.k === 'box') g = new THREE.BoxGeometry(p.w, p.y1 - p.y0, p.z1 - p.z0).translate(p.x, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2);
    else if (p.k === 'cyl') g = new THREE.CylinderGeometry(p.r1 ?? p.r, p.r, p.z1 - p.z0, p.seg ?? 8).rotateX(Math.PI / 2).translate(p.x ?? 0, p.y, (p.z0 + p.z1) / 2);
    else if (p.k === 'cylx') g = new THREE.CylinderGeometry(p.r, p.r, p.x1 - p.x0, 8).rotateZ(-Math.PI / 2).translate((p.x0 + p.x1) / 2, p.y, p.z);
    else if (p.k === 'sph') g = new THREE.SphereGeometry(p.r, 10, 8).translate(p.x, p.y, p.z);
    by[MI[p.m]].push(clean(g));
  }
  // every material slot must exist so one material array fits every gun: pad empties with an invisible speck
  const slots = by.map((arr) => (arr.length ? mergeGeometries(arr) : clean(new THREE.BoxGeometry(0.0005, 0.0005, 0.0005).translate(0, 0, -0.3))));
  return mergeGeometries(slots, true);
}
function woodTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#85502a'); gr.addColorStop(0.5, '#6f4122'); gr.addColorStop(1, '#5a3319'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { const y = rnd() * 256, a = rnd() * 6 + 1, f = 0.004 + rnd() * 0.012, ph = rnd() * 6; g.strokeStyle = rnd() < 0.65 ? `rgba(40,20,8,${0.08 + rnd() * 0.16})` : `rgba(210,150,90,${0.06 + rnd() * 0.1})`; g.lineWidth = 0.6 + rnd() * 2.2; g.beginPath(); for (let x = 0; x <= 512; x += 8) { const yy = y + Math.sin(x * f + ph) * a; x ? g.lineTo(x, yy) : g.moveTo(x, yy); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2.4, 3.2); t.anisotropy = 4; return t;
}
export function gunMaterials() {
  return [
    (() => { const m = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.55, metalness: 0.02, emissive: 0xffffff, emissiveIntensity: 0.2 }); m.emissiveMap = m.map; return m; })(),               // walnut
    new THREE.MeshStandardMaterial({ color: 0x3f4a5c, roughness: 0.42, metalness: 0.55, emissive: 0x222c40 }),                     // blued steel
    new THREE.MeshStandardMaterial({ color: 0xd2a93c, roughness: 0.38, metalness: 0.55, emissive: 0x4a3808 }),                      // brass
    new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.45, metalness: 0.3 }),                      // black (scope, butt pad)
    new THREE.MeshStandardMaterial({ color: 0x24150b, roughness: 0.7, metalness: 0 }),                         // dark wood grooves
    new THREE.MeshStandardMaterial({ color: 0x3d7fb0, roughness: 0.08, metalness: 0.9, emissive: 0x0a2a44 }),  // lens
    new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.4, metalness: 0.55, emissive: 0x2a2520 }),                      // case-hardened frame
  ];
}

// ───────────────────────── 2D (vending-machine pictures) ─────────────────────────
const C2 = {
  wood: ['#a26a3a', '#7a4824', '#4e2d15'], steel: ['#6c7684', '#2f3640', '#14181e'], brass: ['#f2d474', '#c39a30', '#7d5f18'],
  black: ['#4a4e57', '#23262c', '#0b0c0e'], dark: ['#3a2414', '#24150b', '#140a04'], glass: ['#bfe6ff', '#4a98d0', '#1d4f7a'], case: ['#b4a89a', '#6e655c', '#2d2825'],
};
function bounds(D) {
  let z0 = 9, z1 = -9, y0 = 9, y1 = -9; const e = (z, y) => { z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const p of D.parts) {
    if (p.k === 'poly' || p.k === 'line') p.pts.forEach(([z, y]) => e(z, y)); else if (p.k === 'box') { e(p.z0, p.y0); e(p.z1, p.y1); }
    else if (p.k === 'cyl') { const r = Math.max(p.r, p.r1 ?? 0); e(p.z0, p.y - r); e(p.z1, p.y + r); } else if (p.k === 'sph') e(p.z, p.y + p.r);
  } return { z0, z1, y0, y1 };
}
// draw gun `id` side-on, butt left / muzzle right, fitted into (maxW x maxH) around (cx, cy)
export function drawGunSide(g, id, cx, cy, maxW, maxH) {
  const D = GUN_DATA[id]; if (!D) return; const b = bounds(D), k = Math.min(maxW / (b.z1 - b.z0), maxH / (b.y1 - b.y0));
  const mx = (b.z0 + b.z1) / 2, my = (b.y0 + b.y1) / 2, X = (z) => cx + (z - mx) * k, Y = (y) => cy - (y - my) * k;
  const grad = (m, y0, y1) => { const q = g.createLinearGradient(0, Y(y1), 0, Y(y0)), c = C2[m]; q.addColorStop(0, c[0]); q.addColorStop(0.45, c[1]); q.addColorStop(1, c[2]); return q; };
  g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
  g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(cx, Y(b.y0) + k * 0.03, (b.z1 - b.z0) * k * 0.46, k * 0.022, 0, 0, 7); g.fill(); // soft contact shadow
  const outline = () => { g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = Math.max(1, k * 0.0035); g.stroke(); };
  for (const p of D.parts) {
    if (p.k === 'cylx') continue;
    if (p.k === 'poly') {
      const pp = chaikin(p.pts, polySmooth(p)), ys = pp.map((q) => q[1]); g.beginPath(); pp.forEach(([z, y], i) => (i ? g.lineTo(X(z), Y(y)) : g.moveTo(X(z), Y(y)))); g.closePath(); g.fillStyle = grad(p.m, Math.min(...ys), Math.max(...ys)); g.fill(); outline();
      if (p.m === 'wood') { g.save(); g.clip(); const zs = pp.map((q) => q[0]); for (let i = 0; i < 16; i++) { const yy = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * (i / 15); g.strokeStyle = i % 3 ? 'rgba(45,22,8,0.22)' : 'rgba(235,170,105,0.2)'; g.lineWidth = Math.max(0.6, k * 0.0022); g.beginPath(); for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.03) { const y2 = yy + Math.sin(z * 14 + i) * 0.006; z === Math.min(...zs) ? g.moveTo(X(z), Y(y2)) : g.lineTo(X(z), Y(y2)); } g.stroke(); }
        g.strokeStyle = 'rgba(255,225,170,0.35)'; g.lineWidth = Math.max(1, k * 0.004); g.beginPath(); pp.slice(0, Math.round(pp.length * 0.2)).forEach(([z, y], i) => (i ? g.lineTo(X(z), Y(y) + 1.5) : g.moveTo(X(z), Y(y) + 1.5))); g.stroke(); g.restore(); }
    } else if (p.k === 'line') {
      const lp = chaikinOpen(p.pts); g.beginPath(); lp.forEach(([z, y], i) => (i ? g.lineTo(X(z), Y(y)) : g.moveTo(X(z), Y(y)))); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = p.t * k + Math.max(1.5, k * 0.005); g.stroke();
      g.strokeStyle = C2[p.m][1]; g.lineWidth = p.t * k; g.stroke(); g.strokeStyle = C2[p.m][0]; g.lineWidth = Math.max(1, p.t * k * 0.3); g.stroke();
    } else if (p.k === 'box' || p.k === 'cyl') {
      const r = p.k === 'cyl' ? Math.max(p.r, p.r1 ?? 0) : 0, y0 = p.k === 'box' ? p.y0 : p.y - r, y1 = p.k === 'box' ? p.y1 : p.y + r;
      g.beginPath();
      if (p.k === 'cyl' && p.r1 && p.r1 !== p.r) { g.moveTo(X(p.z0), Y(p.y + p.r)); g.lineTo(X(p.z1), Y(p.y + p.r1)); g.lineTo(X(p.z1), Y(p.y - p.r1)); g.lineTo(X(p.z0), Y(p.y - p.r)); g.closePath(); }
      else g.rect(X(p.z0), Y(y1), (p.z1 - p.z0) * k, (y1 - y0) * k);
      const q = g.createLinearGradient(0, Y(y1), 0, Y(y0)), c = C2[p.m]; if (p.k === 'cyl') { q.addColorStop(0, c[1]); q.addColorStop(0.28, c[0]); q.addColorStop(0.62, c[1]); q.addColorStop(1, c[2]); } else { q.addColorStop(0, c[0]); q.addColorStop(0.5, c[1]); q.addColorStop(1, c[2]); }
      g.fillStyle = q; g.fill(); outline();
    } else if (p.k === 'sph') {
      const rr2 = p.r * k, q = g.createRadialGradient(X(p.z) - rr2 * 0.3, Y(p.y) - rr2 * 0.3, rr2 * 0.1, X(p.z), Y(p.y), rr2); q.addColorStop(0, C2[p.m][0]); q.addColorStop(1, C2[p.m][2]); g.fillStyle = q; g.beginPath(); g.arc(X(p.z), Y(p.y), Math.max(1.2, rr2), 0, 7); g.fill(); outline();
    }
  }
  g.restore();
}

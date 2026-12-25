// 🎨 Procedural tileable PBR texture generator (normal, roughness, detail albedo)
// Pure typed-array math (fast, deterministic, zero external fetches, cached per session).
import * as THREE from 'three';

const CACHE = {};

// Tileable integer hash -> [0, 1]
function hash2(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Smooth tileable value noise at frequency `freq` (must be integer >= 1)
function tileNoise(u, v, freq, seed) {
  const x = u * freq, y = v * freq;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, freq, seed);
  const b = hash2(ix + 1, iy, freq, seed);
  const c = hash2(ix, iy + 1, freq, seed);
  const d = hash2(ix + 1, iy + 1, freq, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbmTile(u, v, baseFreq, octaves, seed, lac = 2, gain = 0.5) {
  let sum = 0, amp = 0.5, norm = 0, f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u, v, f, seed + o * 31);
    norm += amp;
    f = Math.round(f * lac);
    amp *= gain;
  }
  return sum / norm;
}

// Ridged tileable noise (great for fractured granite & bark)
function ridgedTile(u, v, baseFreq, octaves, seed) {
  let sum = 0, amp = 0.55, norm = 0, f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    const n = tileNoise(u, v, f, seed + o * 47);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += amp * r * r;
    norm += amp;
    f *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function makeDataTex(data, size, { srgb = false, aniso = 4 } = {}) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// Convert tileable height Float32Array [size*size] to tangent-space normal RGBA DataTexture
function heightToNormal(H, size, strength, aniso) {
  const out = new Uint8Array(size * size * 4);
  const at = (x, y) => H[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 3x3 Sobel filter for crisp, artifact-free normals
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const k = (y * size + x) * 4;
      out[k] = Math.round((nx * 0.5 + 0.5) * 255);
      out[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[k + 3] = 255;
    }
  }
  return makeDataTex(out, size, { srgb: false, aniso });
}

function heightToRough(H, size, minR, maxR, aniso, invert = false) {
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const h = invert ? 1 - H[i] : H[i];
    const v = Math.round(THREE.MathUtils.clamp(minR + h * (maxR - minR), 0, 1) * 255);
    const k = i * 4;
    out[k] = out[k + 1] = out[k + 2] = v;
    out[k + 3] = 255;
  }
  return makeDataTex(out, size, { srgb: false, aniso });
}

// 1. Snow PBR set: wind-sculpted sastrugi drifts + fine snow grain + sparkle mask in alpha
export function getSnowMaps(aniso = 4) {
  if (CACHE.snow) return CACHE.snow;
  const S = 256;
  const H = new Float32Array(S * S);
  const sparkle = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      // Anisotropic wind-sculpted snow ripples (sastrugi) + soft drifts + fine granular crust
      const drift = fbmTile(u, v, 4, 3, 11);
      const ripple = tileNoise(u + drift * 0.14, v * 2.0, 6, 29) * 0.55 + tileNoise(u * 2.0, v + drift * 0.1, 10, 53) * 0.45;
      const grain = fbmTile(u, v, 24, 3, 97);
      const h = drift * 0.45 + ripple * 0.35 + grain * 0.2;
      H[y * S + x] = h;
      // Micro-crystal facet random normal perturbation for view-dependent snow sparkle
      const k = (y * S + x) * 4;
      const rx = hash2(x, y, S, 313);
      const ry = hash2(x, y, S, 577);
      const sp = hash2(x, y, S, 811) > 0.91 ? 255 : 0; // sparse bright ice crystals
      sparkle[k] = Math.round(rx * 255);
      sparkle[k + 1] = Math.round(ry * 255);
      sparkle[k + 2] = Math.round(h * 255); // height/AO in B channel
      sparkle[k + 3] = sp;
    }
  }
  const normalMap = heightToNormal(H, S, 2.2, aniso);
  const roughnessMap = heightToRough(H, S, 0.58, 0.92, aniso, true);
  const sparkleMap = makeDataTex(sparkle, S, { srgb: false, aniso: 1 });
  sparkleMap.minFilter = THREE.LinearFilter;
  sparkleMap.generateMipmaps = false;
  return (CACHE.snow = { normalMap, roughnessMap, sparkleMap });
}

// 2. Fractured granite/slate rock PBR set (crisp crags + crevice roughness)
export function getRockMaps(aniso = 4) {
  if (CACHE.rock) return CACHE.rock;
  const S = 256;
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const crag = ridgedTile(u, v, 5, 4, 131);
      const strata = fbmTile(u, v, 8, 3, 211);
      const grit = tileNoise(u, v, 32, 307);
      H[y * S + x] = crag * 0.58 + strata * 0.30 + grit * 0.12;
    }
  }
  return (CACHE.rock = {
    normalMap: heightToNormal(H, S, 3.6, aniso),
    roughnessMap: heightToRough(H, S, 0.68, 0.98, aniso, true),
  });
}

// 3. Weathered wood-grain PBR set (planks / cabin logs / dock)
export function getWoodMaps(aniso = 4) {
  if (CACHE.wood) return CACHE.wood;
  const S = 256;
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const warp = fbmTile(u, v, 4, 3, 401) * 0.18;
      const ring = 0.5 + 0.5 * Math.sin((v * 14 + warp * 12) * Math.PI * 2);
      const fiber = fbmTile(u, v * 4, 12, 3, 433);
      // Plank seam every 1/4 height
      const seam = Math.abs(((v * 4) % 1) - 0.5) > 0.47 ? 0.15 : 1.0;
      H[y * S + x] = (ring * 0.42 + fiber * 0.58) * seam;
    }
  }
  return (CACHE.wood = {
    normalMap: heightToNormal(H, S, 2.4, aniso),
    roughnessMap: heightToRough(H, S, 0.62, 0.94, aniso, true),
  });
}

// 4. Deep vertical bark PBR set (pines, cottonwoods, fallen logs)
export function getBarkMaps(aniso = 4) {
  if (CACHE.bark) return CACHE.bark;
  const S = 256;
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const furrow = ridgedTile(u * 2, v, 6, 4, 509);
      const plate = fbmTile(u, v, 10, 3, 541);
      H[y * S + x] = furrow * 0.68 + plate * 0.32;
    }
  }
  return (CACHE.bark = {
    normalMap: heightToNormal(H, S, 3.8, aniso),
    roughnessMap: heightToRough(H, S, 0.76, 0.99, aniso, true),
  });
}

// 5. Brushed/patinated metal PBR set (brass lanterns, copper trim, ironwork)
export function getMetalMaps(aniso = 4) {
  if (CACHE.metal) return CACHE.metal;
  const S = 128;
  const H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const brush = fbmTile(u, v * 4, 8, 3, 613);
      const patina = fbmTile(u, v, 5, 3, 647);
      H[y * S + x] = brush * 0.5 + patina * 0.5;
    }
  }
  return (CACHE.metal = {
    normalMap: heightToNormal(H, S, 0.9, aniso),
    roughnessMap: heightToRough(H, S, 0.24, 0.58, aniso, false),
  });
}

// 🎨 gfx pass 2 + Ultra PC PBR overhaul: CC0 photo detail textures + procedural snow/rock/wood/bark/metal PBR maps
// Tiered: Low = snow/wet blend only, Medium = 512, High = 1024 + procedural snow/rock normals, Ultra = 1024->2048 + full snow sparkle & micro-detail.
import * as THREE from 'three';
import { WATER_Y, POND } from './layout.js';
import { ENV } from './water.js';
import { getSnowMaps, getRockMaps, getWoodMaps, getBarkMaps, getMetalMaps } from './pbrTextures.js';

const BASE = (import.meta.env?.BASE_URL || './') + 'tex/';
const loader = new THREE.TextureLoader();
const U = {
  uPbrReady: { value: 0 },
  uSunW: { value: new THREE.Vector3(0.3, 0.8, 0.2) },
  uSunC: { value: new THREE.Color(1, 0.95, 0.85) },
  uWet: ENV.uWet, uSnowCover: ENV.uSnowCover, uSkyColor: ENV.uSkyColor, uHorizon: ENV.uHorizon,
  uNight: ENV.uNight,
};
for (const n of ['grass', 'dirt', 'sand', 'rock']) {
  U[`u_${n}C`] = { value: null }; U[`u_${n}N`] = { value: null };
  U[`u_${n}Avg`] = { value: new THREE.Vector3(0.5, 0.5, 0.5) };
}
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); blank.needsUpdate = true;
const blankC = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blankC.needsUpdate = true;
for (const n of ['grass', 'dirt', 'sand', 'rock']) { U[`u_${n}C`].value = blankC; U[`u_${n}N`].value = blank; }
U.u_bankC = { value: blankC }; U.u_bankAvg = { value: new THREE.Vector3(0.5, 0.5, 0.5) }; U.uBankReady = { value: 0 };
U.u_snowN = { value: blank }; U.u_snowR = { value: blankC }; U.u_snowS = { value: blankC }; U.u_procRockN = { value: blank };
U.uProcReady = { value: 0 };

const TEX = {};
function avgColor(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 8;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const s = (v) => Math.pow(v / 64 / 255, 2.2);
    return new THREE.Vector3(s(r), s(gg), s(b));
  } catch (e) { return new THREE.Vector3(0.3, 0.3, 0.3); }
}
function load(name, kind, size, aniso) {
  return new Promise((res) => loader.load(`${BASE}${name}_${kind}_${size}.webp`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    t.colorSpace = kind === 'c' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.userData.pbr = true; res(t);
  }, undefined, () => res(null)));
}

const VERT_DECL = 'varying vec3 vPWP; varying vec3 vPWN;\n';
const VERT_BODY = '\n  vPWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vPWN = normalize(mat3(modelMatrix) * objectNormal);';
const FRAG_DECL = `varying vec3 vPWP; varying vec3 vPWN; uniform float uPbrReady; uniform float uProcReady;
uniform sampler2D u_bankC; uniform vec3 u_bankAvg; uniform float uBankReady;
uniform sampler2D u_grassC, u_grassN, u_dirtC, u_dirtN, u_sandC, u_sandN, u_rockC, u_rockN;
uniform vec3 u_grassAvg, u_dirtAvg, u_sandAvg, u_rockAvg;
uniform sampler2D u_snowN, u_snowR, u_snowS, u_procRockN;
uniform float uWet; uniform float uSnowCover; uniform float uNight;
uniform vec3 uSkyColor; uniform vec3 uHorizon; uniform vec3 uSunW; uniform vec3 uSunC;
vec3 pbrDetail(vec3 d, vec3 avg) { return clamp(d / max(avg, vec3(0.02)), vec3(0.45), vec3(1.7)); }
vec3 topN(sampler2D t, vec2 uv, vec3 wn) { vec3 n = texture2D(t, uv).xyz * 2.0 - 1.0; n = vec3(n.xy + wn.xz, abs(n.z) * wn.y); return n.xzy; }
`;

const FRAG_COLOR = (mode, hq, ultra) => `
  vec3 pwn = normalize(vPWN); float pDist = length(vPWP - cameraPosition);
  float pFade = uPbrReady * (1.0 - smoothstep(26.0, 95.0, pDist));
  float procFade = uProcReady * (1.0 - smoothstep(32.0, 120.0, pDist));
  vec3 pbrNW = pwn; vec3 vc = diffuseColor.rgb;
  float pbrWet = 0.0; float pbrSnow = 0.0; float pbrSnowR = 0.85; float pbrSparkle = 0.0;
  float slope = 1.0 - pwn.y;
  if (pFade > 0.001) {
    ${mode === 'rock' ? 'float wG = 0.0, wS = 0.0, wR = 1.0;' : `float mxc = max(vc.r, max(vc.g, vc.b)), mnc = min(vc.r, min(vc.g, vc.b)); float sat = (mxc - mnc) / max(mxc, 0.001);
    float wG = smoothstep(-0.02, 0.05, vc.g - vc.r * 0.84);
    float wR = max(smoothstep(0.5, 0.85, slope), (1.0 - smoothstep(0.12, 0.3, sat)) * (1.0 - wG) * 0.7);
    float wS = smoothstep(0.5, 0.15, vPWP.y - ${WATER_Y.toFixed(2)}) * (1.0 - wR) * 0.85;
    float wD = max(0.0, 1.0 - wG - wR - wS);`}
    ${mode === 'rock' ? 'float wD = 0.0;' : ''}
    vec2 uvT = vPWP.xz * 0.38; vec2 uvT2 = vPWP.xz * 0.095 + 0.31;
    vec3 det = vec3(0.0); vec3 nW = vec3(0.0);
    if (wG > 0.01) { vec3 gA = pbrDetail(texture2D(u_grassC, uvT).rgb, u_grassAvg); vec3 gB = pbrDetail(texture2D(u_grassC, uvT * 0.28 + 0.17).rgb, u_grassAvg); det += wG * mix(gA, gB, 0.4); ${hq || mode !== 'rock' ? 'nW += wG * mix(topN(u_grassN, uvT, pwn), topN(u_grassN, uvT * 0.28 + 0.17, pwn), 0.4);' : ''} }
    if (wD > 0.01) { det += wD * pbrDetail(texture2D(u_dirtC, uvT).rgb, u_dirtAvg); nW += wD * topN(u_dirtN, uvT, pwn); }
    if (wS > 0.01) { det += wS * pbrDetail(texture2D(u_sandC, uvT * 1.3).rgb, u_sandAvg); nW += wS * topN(u_sandN, uvT * 1.3, pwn); }
    if (wR > 0.01) {
      ${hq ? `vec3 bw = pow(abs(pwn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z); vec3 p = vPWP * 0.32;
      vec3 rc = texture2D(u_rockC, p.zy).rgb * bw.x + texture2D(u_rockC, p.xz).rgb * bw.y + texture2D(u_rockC, p.xy).rgb * bw.z;
      vec3 tx = texture2D(u_rockN, p.zy).xyz * 2.0 - 1.0, ty = texture2D(u_rockN, p.xz).xyz * 2.0 - 1.0, tz = texture2D(u_rockN, p.xy).xyz * 2.0 - 1.0;
      if (procFade > 0.01) {
        vec3 p2 = vPWP * 0.72 + 0.17;
        vec3 px = texture2D(u_procRockN, p2.zy).xyz * 2.0 - 1.0, py = texture2D(u_procRockN, p2.xz).xyz * 2.0 - 1.0, pz = texture2D(u_procRockN, p2.xy).xyz * 2.0 - 1.0;
        tx.xy += px.xy * 0.65 * procFade; ty.xy += py.xy * 0.65 * procFade; tz.xy += pz.xy * 0.65 * procFade;
      }
      tx = vec3(tx.xy + pwn.zy, abs(tx.z) * pwn.x); ty = vec3(ty.xy + pwn.xz, abs(ty.z) * pwn.y); tz = vec3(tz.xy + pwn.xy, abs(tz.z) * pwn.z);
      nW += wR * normalize(tx.zyx * bw.x + ty.xzy * bw.y + tz.xyz * bw.z);` : 'vec3 rc = texture2D(u_rockC, vPWP.xz * 0.3 + vPWP.y * 0.21).rgb; nW += wR * pwn;'}
      det += wR * pbrDetail(rc, u_rockAvg); }
    float macro = dot(texture2D(u_dirtC, uvT2).rgb / max(u_dirtAvg, vec3(0.02)), vec3(0.333));
    det *= mix(1.0, clamp(macro, 0.72, 1.28), 0.52);
    diffuseColor.rgb *= mix(vec3(1.0), det, pFade * ${mode === 'rock' ? '0.92' : '0.82'});
    pbrNW = normalize(nW + vec3(0.0, 0.0001, 0.0));
  }
  ${mode === 'ground' ? `
  { float d1 = smoothstep(32.0, 95.0, pDist); float bF = uBankReady * smoothstep(26.0, 48.0, length(vPWP.xz)) * (1.0 - smoothstep(160.0, 620.0, pDist));
    if (bF > 0.001) {
      vec3 cA = texture2D(u_bankC, vPWP.xz * 0.16).rgb, cB = texture2D(u_bankC, mat2(0.6, -0.8, 0.8, 0.6) * vPWP.xz * 0.035).rgb, cC = texture2D(u_bankC, mat2(0.8, 0.6, -0.6, 0.8) * vPWP.xz * 0.0095 + 0.21).rgb;
      vec3 bd = mix(mix(pbrDetail(cA, u_bankAvg), pbrDetail(cB, u_bankAvg), 0.35 + 0.4 * d1), pbrDetail(cC, u_bankAvg), 0.45 * d1);
      bd = mix(vec3(1.0), bd, 1.0 + 0.6 * d1);
      float wander = dot(texture2D(u_bankC, vPWP.xz * 0.0045 + 0.37).rgb / max(u_bankAvg, vec3(0.02)), vec3(0.333));
      float m2 = dot(texture2D(u_bankC, vPWP.xz * 0.0017 + 0.71).rgb / max(u_bankAvg, vec3(0.02)), vec3(0.333));
      vec3 dry = vec3(1.1, 0.98, 0.78), lush = vec3(0.84, 1.04, 0.84), sage = vec3(0.9, 0.98, 0.92);
      vec3 tint = mix(lush, dry, smoothstep(0.8, 1.2, wander)); tint = mix(tint, sage, smoothstep(0.95, 1.2, m2) * 0.6); tint *= 0.86 + 0.28 * smoothstep(0.7, 1.3, m2);
      diffuseColor.rgb *= mix(vec3(1.0), bd * tint, 0.85 * bF); } }
  { float hy = vPWP.y - ${WATER_Y.toFixed(2)}; float wob = 0.07 * sin(vPWP.x * 0.9 + vPWP.z * 0.6) + 0.05 * sin(vPWP.z * 2.3 - vPWP.x * 1.1);
    float notPond = smoothstep(${(POND.r + 0.8).toFixed(2)}, ${(POND.r + 2.5).toFixed(2)}, length(vPWP.xz - vec2(${POND.x.toFixed(3)}, ${POND.z.toFixed(3)})));
    float farB = smoothstep(48.0, 64.0, length(vPWP.xz));
    float wv = smoothstep(0.8, 1.2, dot(texture2D(u_bankC, vPWP.zx * 0.006 + 0.37).rgb / max(u_bankAvg, vec3(0.02)), vec3(0.333)));
    float sB = smoothstep(mix(0.85, mix(0.5, 2.1, wv), farB), 0.3, hy + wob * 1.5) * smoothstep(-1.0, -0.35, hy) * smoothstep(0.35, 0.7, pwn.y) * notPond;
    if (sB > 0.001) { vec3 g1 = texture2D(u_bankC, vPWP.xz * 0.6).rgb; vec3 g2 = texture2D(u_bankC, vPWP.zx * 0.23 + 0.5).rgb;
      float lum = dot((g1 * 0.65 + g2 * 0.35) / max(u_bankAvg, vec3(0.02)), vec3(0.333));
      float pv = dot(texture2D(u_bankC, vPWP.xz * 0.021 + 0.13).rgb / max(u_bankAvg, vec3(0.02)), vec3(0.333));
      float pv2 = dot(texture2D(u_bankC, vPWP.zx * 0.047 + 0.61).rgb / max(u_bankAvg, vec3(0.02)), vec3(0.333));
      vec3 cob = mix(vec3(0.15, 0.15, 0.14), vec3(0.24, 0.20, 0.15), smoothstep(0.85, 1.15, pv)) * clamp(lum, 0.5, 1.6);
      cob = mix(cob, vec3(0.11, 0.115, 0.12) * clamp(lum, 0.6, 1.4), smoothstep(1.05, 1.25, pv2) * 0.7);
      cob = mix(cob, vec3(0.34, 0.29, 0.20) * clamp(lum, 0.8, 1.2), farB * smoothstep(0.88, 0.72, pv2) * 0.8);
      float keep = farB * smoothstep(0.98, 1.15, pv) * 0.85;
      diffuseColor.rgb = mix(diffuseColor.rgb, cob, sB * 0.85 * uBankReady * (1.0 - keep)); }
    pbrWet = smoothstep(min(mix(0.72, 0.8, farB) + pDist * 0.006, 1.3), 0.04, hy + wob) * smoothstep(-0.6, -0.05, hy) * notPond;
    diffuseColor.rgb *= mix(1.0, 0.48, pbrWet * pbrWet * (3.0 - 2.0 * pbrWet));
    {
      float wSlope = slope;
      float wMacro = texture2D(u_snowS, vPWP.xz * 0.045).b * 0.65 + texture2D(u_snowS, vPWP.xz * 0.13 + 0.37).b * 0.35;
      if (uWet > 0.01) {
        float puddle = (1.0 - smoothstep(0.0, 0.22, wSlope)) * (1.0 - smoothstep(0.45, 0.8, wMacro)) * smoothstep(0.2, 0.7, uWet);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58), uWet * 0.72 * (1.0 - puddle * 0.4));
        vec3 pv = normalize(cameraPosition - vPWP); vec3 prd = reflect(-pv, pwn);
        vec3 skyR = mix(uHorizon, uSkyColor, clamp(prd.y * 1.1, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, skyR * 0.5 + diffuseColor.rgb * 0.2, puddle * 0.8);
        pbrWet = max(pbrWet, puddle * 0.85);
      }
      // Snow cover: wind-sculpted sastrugi normals, cool-blue hollow micro-AO, roughness variation, and sunlit crystal sparkle
      float vSnow = smoothstep(0.58, 0.82, min(vc.r, min(vc.g, vc.b))) * (1.0 - smoothstep(0.32, 0.70, wSlope)) * smoothstep(-0.15, 0.35, hy);
      float dynSnow = uSnowCover * (1.0 - smoothstep(0.28, 0.70, wSlope)) * mix(0.75, 1.0, smoothstep(0.3, 0.7, wMacro));
      pbrSnow = clamp(max(vSnow, dynSnow), 0.0, 1.0);
      if (dynSnow > 0.01) {
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), clamp(dynSnow, 0.0, 1.0));
      }
      if (pbrSnow > 0.01 && procFade > 0.001) {
        vec2 suv1 = vPWP.xz * 0.14;
        vec2 suv2 = mat2(0.76, -0.65, 0.65, 0.76) * vPWP.xz * 0.42 + 0.37;
        vec3 sn1 = topN(u_snowN, suv1, pwn);
        vec3 sn2 = topN(u_snowN, suv2, pwn);
        vec3 snowNW = normalize(mix(sn1, sn2, 0.45));
        float sH = texture2D(u_snowS, suv1).b * 0.6 + texture2D(u_snowS, suv2).b * 0.4;
        // Cool alpine blue-slate in wind-carved snow hollows, crisp luminous white on drift crests
        vec3 snowTint = mix(vec3(0.80, 0.87, 0.98), vec3(1.04, 1.03, 1.01), smoothstep(0.22, 0.78, sH));
        diffuseColor.rgb *= mix(vec3(1.0), snowTint, pbrSnow * procFade * 0.88);
        pbrNW = normalize(mix(pbrNW, snowNW, pbrSnow * procFade * ${ultra ? '0.92' : '0.78'}));
        pbrSnowR = mix(0.60, 0.94, texture2D(u_snowR, suv2).r);
        ${hq ? `
        // Delicate sunlit/moonlit crystalline snow sparkle (fades smoothly with distance so no far-field aliasing)
        float spDist = 1.0 - smoothstep(10.0, 42.0, pDist);
        if (spDist > 0.01) {
          vec4 spT = texture2D(u_snowS, vPWP.xz * 2.35);
          vec3 vdir = normalize(cameraPosition - vPWP);
          vec3 mN = normalize(snowNW + vec3((spT.r - 0.5) * 0.9, 0.0, (spT.g - 0.5) * 0.9));
          vec3 hV = normalize(normalize(uSunW) + vdir);
          float gl = pow(max(dot(mN, hV), 0.0), ${ultra ? '96.0' : '120.0'}) * spT.a;
          pbrSparkle = gl * pbrSnow * spDist * mix(0.85, 0.35, uNight);
        }` : ''}
      }
    }
  }` : ''}`;

const FRAG_NORMAL = `
  float nMix = max(pFade, pbrSnow * procFade);
  if (nMix > 0.001) normal = normalize(mix(normal, normalize((viewMatrix * vec4(pbrNW, 0.0)).xyz), nMix));`;

function patchDetail(material, mode, hq, ultra) {
  if (material.userData.pbrPatched) return; material.userData.pbrPatched = true;
  const prev = material.onBeforeCompile; const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r); Object.assign(sh.uniforms, U);
    sh.vertexShader = VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + VERT_BODY);
    sh.fragmentShader = FRAG_DECL + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>' + FRAG_COLOR(mode, hq, ultra))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + FRAG_NORMAL)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, pbrSnowR, pbrSnow * procFade * 0.75);
        roughnessFactor = mix(roughnessFactor, 0.38, pbrWet * 0.85);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (pbrSparkle > 0.001) totalEmissiveRadiance += mix(uSunC, vec3(0.75, 0.88, 1.0), uNight) * pbrSparkle * 0.75;`);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + `pbr2_${mode}_${hq ? 1 : 0}_${ultra ? 1 : 0}`;
  material.needsUpdate = true;
}

// apply to the world: ground/terrain (userData.pbrGround), rocks (bumpMap kind rock or userData.pbrRock), bark + wood + metal
export function applyPBR(scene, { tier = 2, renderer, onLoaded } = {}) {
  if (tier <= 0) {
    const mats = new Set();
    scene.traverse((o) => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) if (m?.userData?.pbrGround) mats.add(m); });
    for (const m of mats) patchDetail(m, 'ground', false, false);
    return Promise.resolve({ mats: { ground: mats.size }, size: 0 });
  }
  const size = tier >= 2 ? 1024 : 512;
  const hq = tier >= 2;
  const ultra = tier >= 3;
  const aniso = Math.min(tier >= 2 ? 8 : 4, renderer?.capabilities?.getMaxAnisotropy?.() || 4);

  // Generate & bind fast procedural snow/rock/wood/bark/metal PBR maps immediately (zero network latency!)
  const snowMaps = getSnowMaps(aniso);
  const rockMaps = getRockMaps(aniso);
  const woodMaps = getWoodMaps(aniso);
  const barkMaps = getBarkMaps(aniso);
  const metalMaps = getMetalMaps(aniso);
  U.u_snowN.value = snowMaps.normalMap;
  U.u_snowR.value = snowMaps.roughnessMap;
  U.u_snowS.value = snowMaps.sparkleMap;
  U.u_procRockN.value = rockMaps.normalMap;
  U.uProcReady.value = 1;

  const mats = { ground: new Set(), rock: new Set(), bark: new Set(), wood: new Set(), metal: new Set() };
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (!m || !m.isMeshStandardMaterial || m.userData.aiTex) continue;
      if (m.userData.pbrGround) mats.ground.add(m);
      if (m.userData.pbrRock) mats.rock.add(m);
      const k = m.map?.userData?.kind || m.bumpMap?.userData?.kind;
      if (k && mats[k]) mats[k].add(m);
      else if (m.metalness >= 0.35 && !m.roughnessMap && !m.normalMap) mats.metal.add(m);
    }
  });

  for (const m of mats.ground) patchDetail(m, 'ground', hq, ultra);
  for (const m of mats.rock) {
    patchDetail(m, 'rock', hq, ultra);
    m.bumpMap = null;
    if (!m.roughnessMap) m.roughnessMap = rockMaps.roughnessMap;
    m.needsUpdate = true;
  }
  for (const m of mats.metal) {
    m.normalMap = metalMaps.normalMap;
    m.normalScale = new THREE.Vector2(0.45, 0.45);
    m.roughnessMap = metalMaps.roughnessMap;
    m.needsUpdate = true;
  }

  const jobs = [];
  for (const n of ['grass', 'dirt', 'sand', 'rock']) {
    jobs.push(Promise.all([load(n, 'c', size, aniso), load(n, 'n', size, aniso)]).then(([c, nn]) => {
      if (c) { TEX[n + 'C'] = c; U[`u_${n}C`].value = c; U[`u_${n}Avg`].value = avgColor(c.image); }
      if (nn) { TEX[n + 'N'] = nn; U[`u_${n}N`].value = nn; }
    }));
  }
  // Fixed path: riverbank_ground_c_<size>.webp lives directly in public/tex/
  jobs.push(load('riverbank_ground', 'c', size, aniso).then((c) => {
    if (!c) return;
    U.u_bankC.value = c; U.u_bankAvg.value = avgColor(c.image); U.uBankReady.value = 1;
  }));

  // bark + wood: photo normal maps + procedural roughness variation for rich grain contrast
  for (const k of ['bark', 'wood']) {
    if (!mats[k].size) continue;
    const proc = k === 'bark' ? barkMaps : woodMaps;
    jobs.push(load(k, 'n', size >= 1024 ? 1024 : 512, aniso).then((nt) => {
      const nSrc = nt || proc.normalMap;
      TEX[k + 'N'] = nSrc;
      for (const m of mats[k]) {
        const t = m.map || m.bumpMap;
        const rep = k === 'bark' ? [1, 2] : [1, 1];
        const rx = rep[0] * (t?.repeat.x || 1), ry = rep[1] * (t?.repeat.y || 1);
        const n2 = nSrc.clone(); n2.repeat.set(rx, ry); n2.needsUpdate = true;
        m.normalMap = n2;
        m.normalScale = new THREE.Vector2(k === 'bark' ? 1.25 : 0.85, k === 'bark' ? 1.25 : 0.85);
        if (!m.roughnessMap) {
          const r2 = proc.roughnessMap.clone(); r2.repeat.set(rx, ry); r2.needsUpdate = true;
          m.roughnessMap = r2;
        }
        if (m.bumpMap?.userData?.kind === k) m.bumpMap = null;
        m.needsUpdate = true;
      }
    }));
  }

  return Promise.all(jobs).then(() => {
    U.uPbrReady.value = 1; onLoaded?.();
    if (tier >= 3) setTimeout(() => {
      for (const n of ['grass', 'dirt', 'rock']) {
        Promise.all([load(n, 'c', 2048, aniso), load(n, 'n', 2048, aniso)]).then(([c, nn]) => {
          if (c) { U[`u_${n}C`].value.dispose?.(); U[`u_${n}C`].value = c; }
          if (nn) { U[`u_${n}N`].value.dispose?.(); U[`u_${n}N`].value = nn; }
        });
      }
    }, 4000);
    return { mats: Object.fromEntries(Object.entries(mats).map(([k, v]) => [k, v.size])), size };
  });
}

export const PBR_UNIFORMS = U;

// High/Ultra: leaves glow a little when the sun is behind them (cheap translucency) + a soft rim
export function patchFoliage(scene, tier) {
  if (tier < 2) return 0;
  let n = 0; const seen = new Set();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (!m || Array.isArray(m) || !m.userData?.foliage || seen.has(m)) return;
    seen.add(m); n++;
    const prev = m.onBeforeCompile; const prevKey = m.customProgramCacheKey?.bind(m);
    m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r); sh.uniforms.uSunW = U.uSunW; sh.uniforms.uSunC = U.uSunC;
      sh.fragmentShader = 'uniform vec3 uSunW; uniform vec3 uSunC;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 sv = normalize((viewMatrix * vec4(uSunW, 0.0)).xyz); vec3 vdir = -normalize(vViewPosition);
          float back = pow(clamp(dot(vdir, sv), 0.0, 1.0), 3.0);
          float rimL = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
          totalEmissiveRadiance += diffuseColor.rgb * (uSunC * back * 0.55 + vec3(0.08) * rimL); }`);
    };
    m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + 'foliage2';
    m.needsUpdate = true;
  });
  return n;
}

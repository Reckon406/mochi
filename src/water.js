import * as THREE from 'three';

// Shared environment uniforms (updated by the lighting system each frame)
export const ENV = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSkyColor: { value: new THREE.Color(0.6, 0.75, 0.9) },
  uHorizon: { value: new THREE.Color(0.8, 0.85, 0.9) },
  uMoonDir: { value: new THREE.Vector3(-0.3, 0.5, 0.2) },
  uNight: { value: 0 },
  uWind: { value: 0.3 },
  uWet: { value: 0 },
  uSnowCover: { value: 0 },
  uDawnFog: { value: 0 },
};

// Shared ripple rings (fish jumps, animals wading/swimming). All water materials read the same array.
const RIPPLE_N = 8;
const rippleData = Array.from({ length: RIPPLE_N }, () => new THREE.Vector4(0, 0, -99, 0));
let rippleI = 0;
export function addRipple(x, z, amp = 1) {
  rippleData[rippleI++ % RIPPLE_N].set(x, z, ENV.uTime.value, Math.max(0.15, amp));
}
function rippleUniforms() { return { uRipples: { value: rippleData }, uMoonDir: ENV.uMoonDir }; }

// Cheap procedural sky reflection (matches the sky dome: gradient, sun disc, sunset glow, moon, drifting clouds).
const SKYREFL_GLSL = /* glsl */`
vec3 skyRefl(vec3 rd){
  vec3 d = normalize(rd);
  float y = d.y;
  vec3 col = mix(uHorizon, uSkyColor, clamp(y * 1.15 + 0.15, 0.0, 1.0));
  col = mix(col, uHorizon * 0.32, smoothstep(0.02, -0.28, y));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);
  float lowSun = (1.0 - smoothstep(0.12, 0.55, uSunDir.y)) * sunUp;
  col += uSunColor * (pow(sd, 8.0) * 0.22 + pow(sd, 48.0) * 0.35 + pow(sd, 360.0) * 1.0) * sunUp;
  col += uSunColor * smoothstep(0.99925, 0.9997, sd) * 5.0 * sunUp;
  col += vec3(1.0, 0.68, 0.38) * lowSun * pow(sd, 5.0) * 0.28;
  float md = max(dot(d, normalize(uMoonDir)), 0.0);
  col += vec3(0.92, 0.94, 1.0) * smoothstep(0.9994, 0.9997, md) * 2.2 * uNight;
  col += vec3(0.4, 0.5, 0.8) * pow(md, 40.0) * 0.2 * uNight;
  if (y > 0.03) {
    vec2 uv = d.xz / (y + 0.14) * 0.6 + vec2(uTime * 0.004, uTime * 0.0015);
    float ncl = vnoise(uv * 1.5) * 0.65 + vnoise(uv * 3.1 + 4.0) * 0.35;
    float c = smoothstep(0.58, 0.78, ncl) * smoothstep(0.03, 0.16, y);
    vec3 cc = mix(uHorizon * 0.92, vec3(1.0, 0.99, 0.96), 0.45);
    cc = mix(cc, vec3(0.12, 0.14, 0.22), uNight * 0.8);
    col = mix(col, cc, c * 0.5);
  }
  return col;
}
void applyRipples(vec2 p, inout vec3 n){
  for (int i = 0; i < 8; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.001) continue;
    float age = uTime - r.z;
    if (age < 0.0 || age > 2.4) continue;
    vec2 dp = p - r.xy; float dist = length(dp);
    float wave = dist - age * 2.6;
    float ring = exp(-age * 1.35) * exp(-wave * wave * 22.0) * r.w;
    n.xz += (dp / max(dist, 0.001)) * ring * 1.7;
  }
  n = normalize(n);
}
`;

const vert = /* glsl */`
uniform float uTime; uniform float uAmp; uniform float uFreq;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float w = sin(wp.x * uFreq * 1.0 + uTime * 1.7) * uAmp + sin(wp.z * uFreq * 1.4 - uTime * 1.2 + wp.x * 0.3) * uAmp * 0.5;
  wp.y += w;
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */`
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyColor; uniform vec3 uHorizon; uniform vec3 uMoonDir; uniform float uNight;
uniform vec4 uRipples[8];
uniform vec3 uDeep; uniform vec3 uShallow; uniform float uOpacity; uniform float uSparkle; uniform float uScale;
uniform float uFoam; uniform vec2 uShoreC; uniform float uShoreX; uniform float uRimR;
varying vec3 vWorld;
#include <fog_pars_fragment>
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
${SKYREFL_GLSL}
void main(){
  vec2 p = vWorld.xz * uScale;
  float t = uTime;
  // layered ripple gradients -> normal
  float e = 0.05;
  #define H(q) (vnoise((q)*2.0 + vec2(t*0.35, t*0.22)) * 0.6 + vnoise((q)*4.3 - vec2(t*0.5, -t*0.31)) * 0.3 + vnoise((q)*9.1 + vec2(-t*0.9, t*0.7)) * 0.12)
  float h0 = H(p); float hx = H(p + vec2(e, 0.)); float hz = H(p + vec2(0., e));
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.18, 1.0, -(hz - h0) / e * 0.18));
  applyRipples(vWorld.xz, n);
  vec3 v = normalize(cameraPosition - vWorld);
  #ifdef HQ
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  #else
  float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  #endif
  vec3 col = mix(uDeep, uShallow, 0.35 + 0.3 * h0);
  vec3 refl = skyRefl(reflect(-v, n));
  col = mix(col, refl, 0.25 + 0.6 * fres);
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);
  vec3 hv = normalize(uSunDir + v);
  float nh = max(dot(n, hv), 0.0);
  float spec = (pow(nh, 900.0) * 1.6 + pow(nh, 80.0) * 0.12) * uSparkle; // tight glints + a soft sheen (no blown-out haze)
  col += uSunColor * min(spec, 0.9) * sunUp;
  col *= mix(1.0, 0.45, uNight);
  // moon / night glints
  col += vec3(0.6,0.7,1.0) * pow(max(dot(n, normalize(vec3(-0.3,0.5,0.2) + v)), 0.0), 400.0) * 2.0 * uNight * uSparkle;
  // shore foam (lagoon only)
  if (uFoam > 0.0) {
    float lx = vWorld.x - uShoreC.x;
    float d = lx - uShoreX; // distance from the shoreline (water side > 0)
    float band = sin(d * 5.0 + t * 2.4) * 0.5 + 0.5;
    float f = smoothstep(0.9, 0.0, d) * smoothstep(0.55, 0.95, band + vnoise(vWorld.xz*3.0+t)*0.35);
    f += smoothstep(0.18, 0.0, abs(d - 0.05 - 0.08*sin(t*1.3 + vWorld.z*2.0))) * 0.9;
    float rr = length(vWorld.xz - uShoreC);
    f += smoothstep(uRimR - 0.5, uRimR - 0.1, rr) * 0.8;
    col = mix(col, vec3(1.0) * mix(1.0, 0.4, uNight), clamp(f, 0.0, 1.0) * uFoam);
  }
  gl_FragColor = vec4(min(col, vec3(1.15)), uOpacity);
  #include <fog_fragment>
}`;

export function makeWaterMaterial({ deep = 0x1f6d8f, shallow = 0x66c9d6, amp = 0.03, freq = 2.0, opacity = 0.9, sparkle = 1, scale = 1, foam = 0, shoreC = [0, 0], shoreX = 0, rimR = 99 } = {}) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uAmp: { value: amp }, uFreq: { value: freq }, uDeep: { value: new THREE.Color(deep) }, uShallow: { value: new THREE.Color(shallow) },
    uOpacity: { value: opacity }, uSparkle: { value: sparkle }, uScale: { value: scale }, uFoam: { value: foam },
    uShoreC: { value: new THREE.Vector2(...shoreC) }, uShoreX: { value: shoreX }, uRimR: { value: rimR },
  }]);
  Object.assign(uniforms, ENV, rippleUniforms()); // shared time / sun / sky / ripples
  return new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: opacity < 1, fog: true });
}

// ── Bitterroot River: flowing current, depth-tinted shallows, foam on banks/rocks/bars + wakes ──
const riverVert = /* glsl */`
varying vec3 vWorld;
#include <fog_pars_vertex>
void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const riverFrag = /* glsl */`
uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyColor; uniform vec3 uHorizon; uniform vec3 uMoonDir; uniform float uNight; uniform float uWind;
uniform vec4 uRipples[8];
#ifdef HQ
uniform sampler2D uNrm; uniform sampler2D uRing; uniform float uRingOn; uniform vec3 uRLight; uniform vec3 uRFog; uniform float uRHaze;
#endif
uniform sampler2D uDepth; uniform vec3 uRect; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uBed; uniform float uWaterY; uniform float uFloorY; uniform float uBedY; uniform float uIce;
varying vec3 vWorld;
#include <fog_pars_fragment>
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
${SKYREFL_GLSL}
float riverX(float z){ return 30.0*sin(z/240.0) + 12.0*sin(z/83.0); }
float riverXd(float z){ return 30.0/240.0*cos(z/240.0) + 12.0/83.0*cos(z/83.0); }
float riverW(float z){ return 8.0 + 58.0*exp(-pow(z/118.0, 2.0)); }
float riverWidenE(float z){ return 9.0*exp(-pow((z - 3.0)/30.0, 2.0)); } // matches layout.js riverWidenE
float bedH(vec2 p){
  float w = riverW(p.y) + (p.x > riverX(p.y) ? riverWidenE(p.y) : 0.0); float adx = abs(p.x - riverX(p.y));
  float h = mix(uFloorY, uBedY, smoothstep(w + 5.0, w - 3.0, adx));
  vec2 uv = (p - uRect.xy) / uRect.z;
  if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) h = max(h, texture2D(uDepth, uv).r * 8.0 - 4.0);
  return h;
}
void main(){
  vec2 p = vWorld.xz; float t = uTime;
  vec2 fd = normalize(vec2(-riverXd(p.y), -1.0)); // the Bitterroot flows north (-z)
  vec2 pr = vec2(-fd.y, fd.x);
  vec2 q = vec2(dot(p, pr), dot(p, fd)); // across, along
  float depth = uWaterY - bedH(p);
  float spd = 1.3 * (0.6 + 0.4 * smoothstep(0.2, 2.0, depth));
  vec2 qa = q - vec2(0.0, t * spd);
  // ripples (stretched along the flow) -> normal
  float e = 0.06;
  #define H(z) (vnoise((z)*vec2(1.2,0.55))*0.55 + vnoise((z)*vec2(2.6,1.1) + 7.0)*0.3 + vnoise((z)*vec2(6.0,3.0) - vec2(0.0, t*0.6))*0.15)
  float h0 = H(qa); float hx = H(qa + vec2(e,0.0)); float hz = H(qa + vec2(0.0,e));
  float camDist = length(cameraPosition - vWorld);
  float procAmp = mix(0.15, 0.032, smoothstep(22.0, 110.0, camDist));
  vec2 g = vec2(hx - h0, hz - h0) / e * procAmp;
  vec2 gw = pr * g.x + fd * g.y;
  vec3 n = normalize(vec3(-gw.x, 1.0, -gw.y));
  vec3 v = normalize(cameraPosition - vWorld);
  #ifdef HQ
  // dual-layer rotated normal-map ripples (crisp capillary chop + broad cross-swell, zero tiling)
  { float dist = length(cameraPosition - vWorld); float nf = 1.0 - smoothstep(28.0, 175.0, dist);
    vec2 qa2 = q - vec2(0.0, t * spd * 1.15);
    vec2 qaRot = mat2(0.82, -0.57, 0.57, 0.82) * (q - vec2(t * 0.18, t * spd * 0.68));
    vec3 n1 = texture2D(uNrm, qa2 * vec2(0.24, 0.14)).xyz * 2.0 - 1.0;
    vec3 n2 = texture2D(uNrm, qaRot * vec2(0.095, 0.065) + vec2(0.37, t * 0.04)).xyz * 2.0 - 1.0;
    vec2 tg = (n1.xy * 0.58 * nf + n2.xy * 0.52) * (0.62 + uWind * 0.65) * smoothstep(0.04, 0.55, depth + 0.18);
    #ifdef ULTRA
    vec2 qaFine = mat2(0.6, 0.8, -0.8, 0.6) * (q - vec2(0.0, t * spd * 1.55));
    vec3 n3 = texture2D(uNrm, qaFine * 0.52).xyz * 2.0 - 1.0;
    tg += n3.xy * 0.24 * (1.0 - smoothstep(14.0, 75.0, dist)) * (0.5 + uWind * 0.5);
    #endif
    float waveAmp = mix(0.32, 0.06, smoothstep(18.0, 95.0, dist));
    vec2 tw = pr * tg.x + fd * tg.y; n = normalize(n + vec3(tw.x, 0.0, tw.y) * waveAmp); }
  #endif
  applyRipples(p, n);
  float ndv = max(dot(n, v), 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
  float dk = smoothstep(0.0, 1.9, depth);
  vec3 col = mix(mix(uBed, uShallow, 0.58), uShallow, smoothstep(0.0, 0.55, depth));
  col = mix(col, uDeep, dk);
  col *= 0.88 + 0.24 * h0;
  float sunUp = smoothstep(-0.05, 0.12, uSunDir.y);
  #ifdef HQ
  // sunlit shallow riverbed caustic dappling
  { float cFade = (1.0 - smoothstep(0.12, 1.35, depth)) * smoothstep(0.04, 0.22, depth) * sunUp * (1.0 - uNight);
    if (cFade > 0.005) {
      float ca1 = vnoise(qa * 2.8 + vec2(t * 0.4, -t * 0.3));
      float ca2 = vnoise(qa * 4.2 - vec2(t * 0.35, t * 0.5) + 4.1);
      float caust = pow(clamp(1.0 - abs(ca1 - ca2) * 2.6, 0.0, 1.0), 3.0);
      col += uSunColor * caust * cFade * 0.24;
    } }
  #endif
  // reflections: procedural sky (sun, clouds, moon) + Bitterroot mountain ring mirror
  vec3 rd = reflect(-v, n);
  vec3 refl = skyRefl(rd);
  float shoreRefl = smoothstep(1.5, 0.22, depth) * (1.0 - uNight);
  refl = mix(refl, mix(vec3(0.14, 0.20, 0.15), uHorizon * 0.55, uIce), shoreRefl * 0.55);
  #ifdef HQ
  if (uRingOn > 0.5) { vec3 r2 = normalize(vec3(rd.x, abs(rd.y), rd.z)); float br = atan(r2.x, -r2.z) / 6.2831853; float lv = (r2.y / max(0.05, length(r2.xz)) * 1850.0 + 40.0) / 560.0;
    vec4 rc = texture2D(uRing, vec2(fract(br), 1.0 - lv)); rc.a *= smoothstep(0.015, 0.12, lv) * step(lv, 1.0);
    vec3 rcol = mix(rc.rgb * uRLight * 1.08, uRFog, clamp(uRHaze + 0.12, 0.0, 1.0));
    refl = mix(refl, rcol, rc.a * (1.0 - shoreRefl * 0.38)); }
  float shallowK = mix(0.24, 1.0, smoothstep(0.08, 1.35, depth));
  // Keep reflected sky/mountains rich and glassy (prevent bright white horizon washout at grazing angles)
  refl = mix(refl, uDeep * 1.15 + uSkyColor * 0.28, 0.20 * (1.0 - uNight));
  float reflMix = clamp(0.12 + 0.66 * fres, 0.0, 0.72) * (1.0 - 0.30 * shoreRefl) * shallowK;
  #ifdef ULTRA
  reflMix = clamp(0.16 + 0.66 * fres, 0.0, 0.76) * (1.0 - 0.24 * shoreRefl) * shallowK;
  #endif
  col = mix(col, refl, reflMix);
  #else
  col = mix(col, refl, (0.1 + 0.42 * fres) * mix(0.35, 1.0, smoothstep(0.05, 0.9, depth)));
  #endif
  // deep glacial channel absorption
  col = mix(col, col * vec3(0.72, 0.90, 0.98), smoothstep(1.0, 2.3, depth) * 0.55);
  // crisp sun specular glitter path + broad satin sheen
  vec3 hv = normalize(uSunDir + v);
  float nh = max(dot(n, hv), 0.0);
  float glint = pow(nh, 820.0) * 1.85 + pow(nh, 95.0) * 0.18;
  col += uSunColor * min(glint, 0.95) * sunUp * (0.6 + 0.4 * smoothstep(0.15, 1.0, depth));
  // night: rich moonlit reflections + subtle warm lantern bounce near island banks
  col *= mix(1.0, 0.52, uNight);
  vec3 mhv = normalize(normalize(uMoonDir) + v);
  float mnh = max(dot(n, mhv), 0.0);
  col += vec3(0.68, 0.78, 1.0) * (pow(mnh, 280.0) * 1.35 + pow(mnh, 36.0) * 0.14) * uNight;
  float bankWarm = smoothstep(4.5, 0.35, depth) * (1.0 - smoothstep(26.0, 58.0, length(vWorld.xz))) * uNight;
  col += vec3(0.26, 0.16, 0.07) * bankWarm * (0.35 + 0.65 * fres) * (0.7 + 0.5 * h0);
  // foam: waterline + riffles over shallows + wakes trailing downstream of rocks/bars/the island
  float fn = vnoise(qa * vec2(3.0, 1.2)) * 0.6 + vnoise(qa * vec2(7.0, 2.5) + 3.0) * 0.4;
  float foam = smoothstep(0.06, 0.0, depth) * 0.35;
  // lapping shoreline bands: wider bands (lower depth frequency) + slower drift, faded with distance and when the bands get
    // thinner than a pixel (grazing angles / far shore), so the island edges lap gently instead of shimmering or strobing
    float shoreFade = 1.0 - smoothstep(45.0, 140.0, length(cameraPosition - vWorld));
    float bandPh = depth * 11.0 - t * 1.1 + fn * 2.5;
    float bandAA = 1.0 - smoothstep(0.6, 2.2, fwidth(bandPh));
    foam += smoothstep(0.3, 0.04, depth) * mix(0.14, smoothstep(0.6, 0.95, sin(bandPh) * 0.5 + 0.5) * 0.28, bandAA) * shoreFade;
  foam += smoothstep(0.35, 0.1, depth) * smoothstep(0.65, 0.9, fn) * 0.35;
  float wake = 0.0;
  for (int k = 1; k <= 4; k++) { float fk = float(k); float du = uWaterY - bedH(p - fd * fk * 0.9); wake += smoothstep(0.25, 0.0, du) * (1.0 - fk * 0.2); }
  foam += clamp(wake, 0.0, 1.0) * smoothstep(0.55, 0.85, fn + 0.08) * smoothstep(0.45, 0.9, depth) * 0.5; // wakes only behind rocks in open water, not along every bank
  foam += smoothstep(0.8, 0.97, vnoise(qa * vec2(0.9, 0.22) + 11.0)) * 0.18 * (0.6 + uWind) * smoothstep(0.3, 1.0, depth); // drifting current streaks
  foam += clamp(wake, 0.0, 1.0) * smoothstep(0.2, 0.55, depth) * 0.22; // extra whitewater tight behind rocks
  // visible flow: faint scrolling highlight streaks along the current
  { float str = vnoise(qa * vec2(0.35, 0.08) + vec2(0.0, t * 0.15)); col += uSunColor * 0.045 * sunUp * smoothstep(0.62, 0.9, str) * smoothstep(0.35, 1.2, depth) * (1.0 - uNight); }
  col = mix(col, vec3(0.95, 0.97, 1.0) * mix(1.0, 0.35, uNight) * (0.7 + 0.3 * sunUp), clamp(foam, 0.0, 0.9));
  col = mix(col, col * vec3(0.92, 0.84, 0.62), (1.0 - smoothstep(0.2, 1.4, depth)) * 0.6 * (1.0 - uNight)); // silty green-brown shallows, not teal
  // water's edge: fade to the wet, dark cobble/silt it's lapping over (reads as transparent shallows, no bright rim)
  { vec3 wetEdge = vec3(0.12, 0.115, 0.085) * (0.55 + 0.45 * sunUp) * mix(1.0, 0.4, uNight); float ek = smoothstep(0.0, 0.45, depth + 0.05 * (fn - 0.5)); col = mix(wetEdge, col, ek); }
  // ice shelf along the banks in snowy weather
  col = mix(col, vec3(0.85, 0.92, 0.98) * mix(1.0, 0.4, uNight), uIce * smoothstep(0.5, 0.1, depth) * smoothstep(0.4, 0.6, vnoise(p * 0.8)));
  gl_FragColor = vec4(min(col, vec3(1.1)), 1.0);
  #include <fog_fragment>
}`;
export function makeRiverMaterial({ depthTex, rect, snowy = false, hq = false, ultra = false }) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uDepth: { value: null }, uRect: { value: new THREE.Vector3(rect.x0, rect.z0, rect.size) },
    uDeep: { value: new THREE.Color(0x154458) }, uShallow: { value: new THREE.Color(0x356c64) }, uBed: { value: new THREE.Color(0x695c42) },
    uWaterY: { value: -0.9 }, uFloorY: { value: 0.5 }, uBedY: { value: -2.8 }, uIce: { value: snowy ? 1 : 0 },
  }]);
  uniforms.uDepth.value = depthTex;
  Object.assign(uniforms, ENV, rippleUniforms());
  const defines = {};
  if (hq) { defines.HQ = 1; if (ultra) defines.ULTRA = 1; const nt = new THREE.TextureLoader().load((import.meta.env?.BASE_URL || '/') + 'tex/water_n.webp'); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.anisotropy = 4;
    Object.assign(uniforms, { uNrm: { value: nt }, uRing: { value: null }, uRingOn: { value: 0 }, uRLight: { value: new THREE.Color(1, 1, 1) }, uRFog: { value: new THREE.Color(0xc6dcec) }, uRHaze: { value: 0.1 } }); }
  const m = new THREE.ShaderMaterial({ uniforms, defines, vertexShader: riverVert, fragmentShader: riverFrag, fog: true });
  // hook the backdrop's combined ring strip in (shares its light / fog / haze uniforms)
  m.userData.attachRing = (bd) => { if (!hq || !bd) return; uniforms.uRLight = bd.U.uLight; uniforms.uRFog = bd.U.uFog; uniforms.uRHaze = bd.U.uHaze; bd.onRing((t) => { uniforms.uRing.value = t; uniforms.uRingOn.value = 1; }); };
  return m;
}

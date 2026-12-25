// Stylised gradient sky + sun/moon discs + stars + time-of-day lighting
import * as THREE from 'three';
import { ENV } from './water.js';
import { clamp, smoothstep, lerp, rng } from './noise.js';

const DARBY = { lat: 46.0216, lon: -114.1787 };

// Viewer's local wall-clock time, replayed in Darby (so morning for you = morning on the island)
export function darbyInstant(hourOverride = null) {
  const now = new Date();
  let h = now.getHours(), m = now.getMinutes(), s = now.getSeconds();
  if (hourOverride != null && !isNaN(hourOverride)) { h = Math.floor(hourOverride); m = Math.round((hourOverride - h) * 60); s = 0; }
  const month = now.getMonth(); // rough US DST: mid-Mar..early-Nov
  const dst = month > 2 && month < 10 || (month === 10 && now.getDate() < 1);
  const off = dst ? 6 : 7;
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), h + off, m, s));
}

export function sunPosition(date, lat = DARBY.lat, lon = DARBY.lon) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5;
  const g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
  const ha = (gmst * 15 + lon) * rad - ra, la = lat * rad;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha)); // from north, clockwise
  return { alt, az };
}
// az from north clockwise -> world dir (north = -z, east = +x)
export function dirFromAltAz(alt, az) { return new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)); }

// J2000 RA (hours) / Dec (degrees) -> altitude, azimuth (radians) as seen from Darby
export const STAR_R = 3500;
export function altAz(raH, decD, date, lat = DARBY.lat, lon = DARBY.lon) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86400000 - 10957.5;
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
  const ha = (gmst * 15 + lon - raH * 15) * rad, dec = decD * rad, la = lat * rad;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return [alt, az];
}

const skyVert = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p; }`;
const skyFrag = `
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor, uMoonDir; uniform float uNight, uCloudy, uTime, uGolden;
varying vec3 vDir;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  // three-stop gradient: horizon -> soft mid band -> zenith
  float sd0 = max(dot(d, uSunDir), 0.0); vec2 sxz0 = normalize(uSunDir.xz + 1e-4); float tw0 = clamp(dot(normalize(d.xz + 1e-4), sxz0) * 0.5 + 0.5, 0.0, 1.0);
  // horizon: peach toward a low sun, clean pale blue away from it (blending peach into blue is what read lavender)
  float lowSun = (1.0 - smoothstep(0.12, 0.6, uSunDir.y)) * (1.0 - uNight);
  vec3 horC = mix(mix(uHorizon, vec3(dot(uHorizon, vec3(0.3, 0.59, 0.11))) * vec3(0.84, 0.95, 1.1), lowSun * 0.7 * (1.0 - tw0)), uHorizon, 0.0);
  vec3 mid = mix(horC, uZenith, 0.62); mid = mix(mid, vec3(dot(mid, vec3(0.3, 0.59, 0.11))) * vec3(0.8, 0.95, 1.12), 0.3 * lowSun * (1.0 - tw0 * 0.6));
  vec3 col = mix(horC, mid, smoothstep(0.0, 0.12, y));
  col = mix(col, uZenith, smoothstep(0.1, 0.6, y));
  { float gFix = max(col.g, 0.5 * (col.r + col.b) * 0.985); col.g = mix(col.g, gFix, 1.0 - uNight); } // peach horizon x blue zenith must not blend through lavender/magenta
  col = mix(col, uGround, smoothstep(0.0, -0.25, y));
  float sd = max(dot(d, uSunDir), 0.0);
  vec2 sxz = normalize(uSunDir.xz + 1e-4); float toward = clamp(dot(normalize(d.xz + 1e-4), sxz) * 0.5 + 0.5, 0.0, 1.0); // clamp: pow() of a hair-below-zero value = NaN (black dotted seam opposite the sun, bloom smears it into a blue screen)
  // sunset: warm band on the sun side, pink/violet afterglow above it, cool on the far side
  float band = exp(-max(y, 0.0) * 7.0);
  col += lowSun * pow(tw0, 2.5) * exp(-max(y, 0.0) * 4.5) * vec3(1.0, 0.68, 0.38) * 0.18 * (1.0 - uCloudy * 0.6); // warm gold/peach glow on the sun side
  col += lowSun * pow(sd0, 12.0) * vec3(1.0, 0.75, 0.45) * 0.2 * (1.0 - uCloudy * 0.6);
  col += uGolden * band * mix(vec3(-0.04, -0.02, 0.05), vec3(0.32, 0.12, -0.02), pow(toward, 1.5));
  col += uGolden * exp(-abs(y - 0.16) * 9.0) * vec3(0.16, 0.05, 0.14) * toward;
  float glow = pow(sd, 8.0) * mix(0.3, 0.45, uGolden) + pow(sd, 40.0) * 0.45 + pow(sd, 400.0) * 1.2;
  col += uSunColor * glow * (1.0 - uCloudy * 0.6);
  float disc = smoothstep(0.9993, 0.9997, sd);
  col += uSunColor * disc * 10.0 * (1.0 - uCloudy * 0.85);
  col += uSunColor * 0.1 * exp(-abs(y) * 9.0) * (1.0 - uNight);
  // milky way (faint dusty band) + a soft moon disc with simple maria
  vec3 mwAxis = normalize(vec3(0.35, 0.55, 0.76));
  float mwd = dot(d, mwAxis);
  float mw = exp(-mwd * mwd * 18.0) * smoothstep(0.0, 0.2, y);
  mw *= 0.4 + 0.6 * fbm(d.xz * 7.0 / (abs(d.y) + 0.35));
  mw += exp(-mwd * mwd * 70.0) * 0.35 * (0.5 + 0.5 * fbm(d.xz * 18.0));
  col += vec3(0.46, 0.52, 0.78) * mw * 0.45 * uNight * (1.0 - uCloudy * 0.65);
  float md = max(dot(d, uMoonDir), 0.0);
  float mdisc = smoothstep(0.99942, 0.99962, md);
  vec3 ml = d - uMoonDir * dot(d, uMoonDir);
  float maria = 0.72 + 0.28 * vn(ml.xy * 22.0 + 1.7);
  col += vec3(0.93, 0.94, 0.90) * maria * mdisc * 2.6 * uNight * (1.0 - uCloudy * 0.45);
  col += vec3(0.45, 0.52, 0.75) * (pow(md, 70.0) * 0.38 + pow(md, 10.0) * 0.08) * uNight;
  // layered sculpted clouds: high wispy cirrus + lower sunlit cumulus with directional self-shadowing
  if (y > 0.0) {
    #ifdef HQ
    // high-altitude cirrus veil (adds alpine sky depth even on clear days)
    vec2 cuv = d.xz / (y + 0.22) * 1.15 + vec2(uTime * 0.0022, -uTime * 0.001);
    float cn = fbm(cuv * vec2(1.8, 0.75) + fbm(cuv * 2.2) * 0.45);
    float cir = smoothstep(0.56, 0.84, cn) * smoothstep(0.02, 0.22, y) * (1.0 - smoothstep(0.78, 0.98, y)) * 0.36;
    vec3 cirCol = mix(mix(vec3(0.95, 0.97, 1.0), uSunColor * 1.15, uGolden * 0.75), vec3(0.22, 0.28, 0.42), uNight);
    col = mix(col, cirCol, cir * mix(1.0, 0.45, uNight));
    #endif
    vec2 uv = d.xz / (y + 0.14) * 0.72 + vec2(uTime * 0.004, uTime * 0.0015);
    float n = fbm(uv * 1.35 + vec2(fbm(uv * 2.6) * 0.18, 0.0));
    float cov = mix(0.58, 0.36, uCloudy);
    float c = smoothstep(cov, cov + 0.22, n) * smoothstep(0.0, 0.13, y);
    vec3 lit = mix(vec3(1.02, 1.0, 0.98), uSunColor * 1.25 + vec3(0.22, 0.11, 0.08), uGolden * 0.82);
    vec3 shade = mix(uHorizon * 0.72, uZenith * 0.52, 0.48);
    float dens = smoothstep(cov, cov + 0.34, n);
    #ifdef HQ
    vec2 sStep = normalize(uSunDir.xz + 1e-4) * 0.085;
    float n2 = fbm((uv + sStep) * 1.35);
    float n3 = fbm((uv + sStep * 2.1) * 1.35);
    float occ = clamp(((n2 * 0.65 + n3 * 0.35) - n) * 3.4 + 0.48, 0.0, 1.0);
    float light = mix(1.08, 0.28, occ) + pow(sd, 4.0) * 0.65 * (1.0 - dens);
    #else
    float light = 0.75 + 0.25 * (1.0 - dens) + pow(sd, 3.0) * 0.4;
    #endif
    vec3 cc = mix(shade * 0.88, lit, clamp(light * (0.78 - 0.36 * dens) + 0.26 * (n - cov) + 0.22 * (1.0 - dens), 0.0, 1.22));
    cc += lit * smoothstep(0.32, 0.0, abs(n - cov - 0.05)) * pow(sd, 2.2) * 0.42; // crisp silver lining
    cc += lit * (1.0 - dens) * (0.14 + 0.45 * pow(sd, 5.0));
    float mdS = pow(max(dot(d, uMoonDir), 0.0), 7.0);
    vec3 nightC = mix(vec3(0.08, 0.11, 0.20), vec3(0.20, 0.26, 0.38), 1.0 - dens);
    nightC += vec3(0.72, 0.82, 1.0) * (1.0 - dens) * (0.24 + 0.75 * mdS);
    cc = mix(cc, nightC, uNight * 0.82);
    col = mix(col, cc, c * mix(0.86, 0.40, uNight));
  }
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}`;

const KEYS = [ // alt in degrees -> zenith, horizon, sun color, sun intensity, hemi sky, hemi ground, hemi intensity, fog
  { a: -18, zen: 0x060c22, hor: 0x18244a, sun: 0x000000, si: 0, hs: 0x4a5c9a, hg: 0x1a1c2a, hi: 0.6, fog: 0x141c3a },
  { a: -6, zen: 0x14214e, hor: 0x4a3f72, sun: 0x000000, si: 0, hs: 0x4a5890, hg: 0x1c1e2c, hi: 0.6, fog: 0x2e3360 },
  { a: -1.5, zen: 0x2a3f80, hor: 0xf08a58, sun: 0xff6a3a, si: 0.2, hs: 0x7a70a8, hg: 0x2e2232, hi: 0.6, fog: 0x9a7080 },
  { a: 4, zen: 0x3f6cc0, hor: 0xffa860, sun: 0xff9a48, si: 2.9, hs: 0xc0b8d8, hg: 0x6a4a30, hi: 0.95, fog: 0xeab98e },
  { a: 12, zen: 0x2f74d0, hor: 0xf6d8b4, sun: 0xffc890, si: 3.1, hs: 0xb0ccf0, hg: 0x6a5a3a, hi: 0.9, fog: 0xc8d4e0 },
  { a: 30, zen: 0x2a78d8, hor: 0xbcdcf4, sun: 0xfff0d8, si: 3.1, hs: 0xbcd8f8, hg: 0x6b5f40, hi: 0.95, fog: 0xbcd4ea },
  { a: 90, zen: 0x266ed0, hor: 0xb4d6f2, sun: 0xffffff, si: 3.2, hs: 0xc8e2fa, hg: 0x6b5f40, hi: 1.0, fog: 0xc0daf0 },
];
function sample(altDeg) {
  let i = 0; while (i < KEYS.length - 2 && altDeg > KEYS[i + 1].a) i++;
  const A = KEYS[i], B = KEYS[i + 1]; const t = clamp((altDeg - A.a) / (B.a - A.a), 0, 1);
  const c = (k) => new THREE.Color(A[k]).lerp(new THREE.Color(B[k]), t);
  return { zen: c('zen'), hor: c('hor'), sun: c('sun'), si: lerp(A.si, B.si, t), hs: c('hs'), hg: c('hg'), hi: lerp(A.hi, B.hi, t), fog: c('fog') };
}

export function createSky(scene, { hour = null, cloudy = 0, storm = 0, hq = false } = {}) {
  const uniforms = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color(0x40485a) },
    uSunDir: ENV.uSunDir, uSunColor: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() }, uNight: ENV.uNight, uCloudy: { value: cloudy }, uTime: ENV.uTime, uGolden: { value: 0 },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), new THREE.ShaderMaterial({ uniforms, defines: hq ? { HQ: 1 } : {}, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false }));
  dome.renderOrder = -1; dome.frustumCulled = false; scene.add(dome);

  // field stars: real RA/Dec on the same Darby sky as the constellations (no independent spin)
  let sg_tw;
  const r = rng(77); const N = 2400; const sp = new Float32Array(N * 3); const sc = new Float32Array(N * 3);
  const sRA = new Float32Array(N), sDec = new Float32Array(N), sVis = new Float32Array(N);
  // dec > -44°: never-rising stars from Darby stay out, so the up-sky stays about as dense as before
  for (let i = 0; i < N; i++) {
    sRA[i] = r() * 24;
    const sinDec = -Math.sin(44 * Math.PI / 180) + r() * (1 + Math.sin(44 * Math.PI / 180));
    sDec[i] = Math.asin(Math.min(1, Math.max(-1, sinDec))) * 180 / Math.PI;
    const b = 0.32 + Math.pow(r(), 2.4) * 1.35; const warm = r();
    sc.set([b * (warm > 0.8 ? 1.2 : 0.9), b * 0.95, b * (warm < 0.3 ? 1.3 : 1.0)], i * 3);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const tw = new Float32Array(N); for (let i = 0; i < N; i++) tw[i] = r() * 6.28; sg_tw = tw;
  const starMat = new THREE.ShaderMaterial({ uniforms: { uTime: ENV.uTime, opacity: { value: 0 } }, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 color; attribute float tw; attribute float vis; uniform float uTime; varying vec3 vC; varying float vT; void main(){ vC = color; vT = (0.65 + 0.35 * sin(uTime * (1.5 + fract(tw) * 2.5) + tw * 7.0)) * vis; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (1.4 + length(color) * 0.9) * vis * ${window.devicePixelRatio > 1.5 ? '1.5' : '1.0'}; }`,
    fragmentShader: `uniform float opacity; varying vec3 vC; varying float vT; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); gl_FragColor = vec4(vC * vT * a, a * opacity); }` });
  Object.defineProperty(starMat, 'opacity', { get() { return this.uniforms.opacity.value; }, set(v) { if (this.uniforms) this.uniforms.opacity.value = v; } });
  sg.setAttribute('tw', new THREE.BufferAttribute(sg_tw, 1));
  sg.setAttribute('vis', new THREE.BufferAttribute(sVis, 1));
  const stars = new THREE.Points(sg, starMat); stars.frustumCulled = false; scene.add(stars);
  const _sd = new THREE.Vector3();
  function placeFieldStars(date) {
    for (let i = 0; i < N; i++) {
      const [alt, az] = altAz(sRA[i], sDec[i], date);
      const vis = alt < 0 ? 0 : Math.min(1, alt / 0.06);
      sVis[i] = vis;
      _sd.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).multiplyScalar(STAR_R);
      sp.set([_sd.x, _sd.y, _sd.z], i * 3);
    }
    sg.attributes.position.needsUpdate = true; sg.attributes.vis.needsUpdate = true;
  }
  placeFieldStars(darbyInstant(hour));

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const hemi = new THREE.HemisphereLight(0xc4def8, 0x6b5f40, 1.0);
  scene.add(sun, sun.target, hemi);

  const state = { lightDir: new THREE.Vector3(0, 1, 0), night: 0, golden: 0, alt: 0, dawnFog: 0, sunDir: new THREE.Vector3(), fogColor: new THREE.Color(), dayLight: 1 };
  function update(time) {
    const date = darbyInstant(hour);
    const { alt, az } = sunPosition(date);
    const altDeg = (alt * 180) / Math.PI;
    const s = sample(altDeg);
    const dir = dirFromAltAz(alt, az);
    ENV.uSunDir.value.copy(dir);
    const moonDir = dirFromAltAz(Math.max(0.35, -alt * 0.8 + 0.2), az + Math.PI * 0.85);
    uniforms.uMoonDir.value.copy(moonDir);
    ENV.uMoonDir.value.copy(moonDir);
    const night = smoothstep(-2, -10, altDeg);
    ENV.uNight.value = night; state.night = night; state.alt = altDeg;
    state.golden = smoothstep(-3, 2, altDeg) * (1 - smoothstep(8, 18, altDeg));
    uniforms.uGolden.value = smoothstep(-8, 1, altDeg) * (1 - smoothstep(6, 16, altDeg));
    // morning valley haze that burns off as the sun climbs (evening golden hour does not get this)
    const nowH = hour != null && !isNaN(hour) ? hour : (new Date().getHours() + new Date().getMinutes() / 60);
    const dawnFog = (nowH < 12 ? 1 : 0) * smoothstep(-4, 1, altDeg) * (1 - smoothstep(7, 20, altDeg));
    state.dawnFog = dawnFog; ENV.uDawnFog.value = dawnFog;
    // weather greys things out
    const grey = new THREE.Color(0x9aa3ad).multiplyScalar(lerp(1, 0.25, night));
    const cl = clamp(cloudy * 0.75 + storm * 0.25, 0, 0.9);
    uniforms.uZenith.value.copy(s.zen).lerp(grey, cl * 0.52);
    uniforms.uHorizon.value.copy(s.hor).lerp(grey.clone().multiplyScalar(1.12), cl * 0.48);
    uniforms.uGround.value.copy(s.fog).multiplyScalar(0.55);
    uniforms.uSunColor.value.copy(s.sun);
    ENV.uSkyColor.value.copy(uniforms.uZenith.value); ENV.uHorizon.value.copy(uniforms.uHorizon.value);
    ENV.uSunColor.value.copy(s.sun).multiplyScalar(Math.min(1.5, s.si / 2));
    // key light: sun by day, moon by night
    const lightDir = night > 0.5 ? moonDir : dir.clone().setY(Math.max(dir.y, 0.06)).normalize();
    state.lightDir.copy(lightDir); sun.position.copy(lightDir).multiplyScalar(60); sun.target.position.set(3, 0, 0);
    const moonI = 0.9 * night;
    sun.intensity = Math.max(s.si * (1 - cl * 0.36), moonI);
    sun.color.copy(night > 0.5 ? new THREE.Color(0x9fb4ff) : s.sun);
    hemi.color.copy(s.hs).lerp(grey, cl * 0.5); hemi.groundColor.copy(s.hg); hemi.intensity = s.hi * (1 + cl * 0.25);
    starMat.opacity = night * (1 - cl * 0.55);
    state.fogColor.copy(s.fog).lerp(grey, cl * 0.6);
    if (dawnFog > 0.02) state.fogColor.lerp(new THREE.Color(0xd8e4ee), dawnFog * 0.55);
    state.sunDir.copy(dir);
    state.dayLight = 1 - night;
    placeFieldStars(date);
  }
  return { dome, stars, sun, hemi, state, update, uniforms };
}

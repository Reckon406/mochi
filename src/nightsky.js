// Rare northern lights (cold, clear nights) + occasional shooting stars + real constellations. Mochi looks up and logs them.
import * as THREE from 'three';
import { darbyInstant, altAz, STAR_R } from './sky.js';

// bright named stars [RA hours, Dec deg, V magnitude] + stick-figure line indices. J2000 / Hipparcos.
const CONST = {
  'Big Dipper': { s: [[11.062, 61.75, 1.8], [11.031, 56.38, 2.4], [11.897, 53.69, 2.4], [12.257, 57.03, 3.3], [12.900, 55.96, 1.8], [13.399, 54.93, 2.2], [13.792, 49.31, 1.9]], l: [0, 1, 1, 2, 2, 3, 3, 0, 3, 4, 4, 5, 5, 6] },
  'Little Dipper': { s: [
    [2.5297, 89.2641, 1.97],   // Polaris α
    [17.5369, 86.5863, 4.35],  // Yildun δ
    [16.7662, 82.0373, 4.21],  // ε UMi
    [15.7343, 77.7945, 4.29],  // ζ UMi
    [16.2918, 75.7547, 4.95],  // η UMi
    [15.3455, 71.8340, 3.04],  // Pherkad γ
    [14.8451, 74.1555, 2.07],  // Kochab β
  ], l: [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 3] },
  Orion: { s: [[5.919, 7.41, 0.5], [5.418, 6.35, 1.6], [5.585, 9.93, 3.4], [5.679, -1.94, 1.7], [5.604, -1.20, 1.7], [5.533, -0.30, 2.2], [5.796, -9.67, 2.1], [5.242, -8.20, 0.1]], l: [2, 0, 2, 1, 0, 3, 1, 5, 5, 4, 4, 3, 3, 6, 5, 7] },
  Cassiopeia: { s: [[0.153, 59.15, 2.3], [0.675, 56.54, 2.2], [0.945, 60.72, 2.5], [1.430, 60.24, 2.7], [1.907, 63.67, 3.4]], l: [0, 1, 1, 2, 2, 3, 3, 4] },
  Cygnus: { s: [
    [20.6905, 45.2803, 1.25],  // Deneb α
    [20.3705, 40.2567, 2.23],  // Sadr γ
    [20.7702, 33.9703, 2.48],  // Gienah ε
    [19.7496, 45.1308, 2.86],  // Fawaris δ
    [19.5120, 27.9597, 3.05],  // Albireo β
  ], l: [0, 1, 1, 4, 3, 1, 1, 2] },
  Leo: { s: [
    [10.1395, 11.9672, 1.36],  // Regulus α
    [10.3329, 19.8415, 2.01],  // Algieba γ
    [10.2782, 23.4173, 3.43],  // Adhafera ζ
    [9.7642, 23.7743, 2.97],   // ε Leo
    [11.8177, 14.5721, 2.14],  // Denebola β
    [11.2351, 20.5237, 2.56],  // Zosma δ
    [11.2373, 15.4296, 3.33],  // Chertan θ
    [10.1222, 16.7627, 3.48],  // η Leo
  ], l: [3, 2, 2, 1, 1, 7, 7, 0, 0, 6, 6, 4, 6, 5, 5, 4] },
  Scorpius: { s: [
    [16.0906, -19.8054, 2.62], // Acrab β
    [16.0056, -22.6216, 2.29], // Dschubba δ
    [15.9809, -26.1141, 2.89], // π Sco
    [16.3531, -25.5928, 2.90], // Alniyat σ
    [16.4901, -26.4319, 0.91], // Antares α
    [16.5980, -28.2160, 2.82], // τ Sco
    [16.8362, -34.2926, 2.29], // Larawag ε
    [16.8645, -38.0473, 3.00], // μ¹ Sco
    [16.9098, -42.3608, 3.62], // ζ² Sco
    [17.2026, -43.2385, 3.32], // η Sco
    [17.6220, -42.9978, 1.86], // Sargas θ
    [17.7931, -40.1270, 2.99], // ι¹ Sco
    [17.7081, -39.0299, 2.39], // κ Sco
    [17.5601, -37.1038, 1.62], // Shaula λ
    [17.5127, -37.2958, 2.70], // Lesath υ
  ], l: [0, 1, 1, 2, 1, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14] },
  Polaris: { s: [[2.5297, 89.2641, 1.97]], l: [] },
  Pleiades: { s: [[3.791, 24.11, 3.7], [3.747, 24.11, 3.9], [3.763, 24.37, 4.2], [3.819, 24.05, 2.9], [3.748, 23.95, 4.3], [3.820, 23.95, 3.6]], l: [] },
  Sirius: { s: [[6.752, -16.72, -1.4]], l: [] },
};

export function createNightSky(scene, { weather, season, mochi, say, log, force = null, hour = null, tier = 1 }) {
  const group = new THREE.Group(); group.name = 'night-sky'; scene.add(group);
  // ── constellations: real positions for Darby at the island's clock, brighter stars + faint stick figures ──
  const cStars = [], cLines = []; for (const k in CONST) { if (k === 'Polaris') continue; const C = CONST[k], base = cStars.length; cStars.push(...C.s); for (const i of C.l) cLines.push(base + i); }
  const cPos = new Float32Array(cStars.length * 3), cMag = new Float32Array(cStars.map((x) => x[2]));
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cPos, 3)); cg.setAttribute('mag', new THREE.BufferAttribute(cMag, 1));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cU = { uA: { value: 0 }, uT: { value: 0 } };
  const cPts = new THREE.Points(cg, new THREE.ShaderMaterial({ uniforms: cU, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float mag; uniform float uT; varying float vB; void main(){ vB = clamp(1.25 - mag * 0.22, 0.25, 1.4) * (0.85 + 0.15 * sin(uT * 2.3 + position.x * 0.01)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = (2.8 + 3.8 * clamp(1.0 - mag * 0.3, 0.0, 1.5)) * ${dpr.toFixed(2)}; }`,
    fragmentShader: `uniform float uA; varying float vB; void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); float a = smoothstep(0.5, 0.0, r); a = a * a + smoothstep(0.12, 0.0, r); gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * vB * a * uA, 1.0); }` }));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(cPos, 3)); lg.setIndex(cLines);
  const lMat = new THREE.LineBasicMaterial({ color: 0xb7c8ff, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  const cLn = new THREE.LineSegments(lg, lMat);
  for (const o of [cPts, cLn]) { o.frustumCulled = false; o.renderOrder = 2; o.visible = false; group.add(o); }
  let cTimer = 0, gaze = 0; const _d = new THREE.Vector3();
  function placeStars() {
    const date = darbyInstant(hour), above = [];
    for (let i = 0; i < cStars.length; i++) {
      const [alt, az] = altAz(cStars[i][0], cStars[i][1], date);
      above[i] = alt > 0.02;
      if (above[i]) { _d.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).multiplyScalar(STAR_R); cPos.set([_d.x, _d.y, _d.z], i * 3); }
      else cPos.set([0, -10, 0], i * 3);
    }
    const idx = []; for (let i = 0; i < cLines.length; i += 2) { const a = cLines[i], b = cLines[i + 1]; if (above[a] && above[b]) idx.push(a, b); }
    lg.setIndex(idx); cg.attributes.position.needsUpdate = true; lg.attributes.position.needsUpdate = true;
  }
  placeStars();
  const skyClear = 1 - Math.min(1, weather.cloudiness * 0.95);
  const cold = (weather.tempF != null ? weather.tempF <= 40 : season === 'winter' || season === 'fall');
  const clear = weather.cloudiness < 0.45 && !weather.rain && !weather.snow && !weather.fog;
  // one roll per calendar night so every visitor sees the same sky that night (~1 in 5 qualifying nights)
  const d = new Date(); const seed = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); const roll = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;
  const auroraTonight = force === 'aurora' || (cold && clear && roll < 0.2);
  // ── aurora: curtains on a long curved strip far to the north, additive shader ──
  const U = { uT: { value: 0 }, uI: { value: 0 } };
  const geo = new THREE.PlaneGeometry(900, 140, 96, 1); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, -Math.cos(x / 900 * Math.PI) * 160 + Math.sin(x * 0.012) * 30); } }
  const aur = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec2 vUv; varying float vX; void main(){ vUv = uv; vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uT; uniform float uI; varying vec2 vUv; varying float vX;
      void main(){ float x = vX * 0.02; float rays = 0.55 + 0.45 * sin(x * 7.0 + uT * 0.7 + sin(x * 2.3 - uT * 0.4) * 2.0); rays *= 0.82 + 0.18 * sin(x * 17.0 - uT * 1.3 + sin(x * 5.1) * 3.0); rays *= 0.55 + 0.45 * sin(x * 0.9 + uT * 0.15);
        float y = vUv.y; float band = smoothstep(0.0, 0.18, y) * (1.0 - smoothstep(0.35, 1.0, y)); float edge = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
        vec3 col = mix(vec3(0.15, 1.0, 0.55), vec3(0.65, 0.3, 1.0), smoothstep(0.3, 0.95, y));
        gl_FragColor = vec4(col * rays * band * edge * uI * 0.7, 1.0); }` }));
  aur.position.set(0, 95, -420); aur.frustumCulled = false; aur.visible = false; aur.renderOrder = -1; group.add(aur);
  // ── shooting star: one streak mesh reused ──
  const sGeo = new THREE.PlaneGeometry(14, 0.35); sGeo.translate(-7, 0, 0);
  const star = new THREE.Mesh(sGeo, new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float a = pow(vUv.x, 3.0) * (1.0 - abs(vUv.y - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a * uA, 1.0); }' }));
  star.visible = false; star.frustumCulled = false; group.add(star);
  let starT = force === 'star' ? 4 : 25 + Math.random() * 50, starFly = null, seenAurora = false, look = 0;
  const STAR = ['a SHOOTING STAR. wished for the ocean', 'shooting star! wished for a board. wait. i have one. wished for a seal then', 'did you see that?? a star fell. respectfully'];
  function lookUp(text) { look = 2.5; mochi.hop(0.5); mochi.flap(1); say(text, 3.2); }
  function update(t, dt, night, camera) {
    // constellations follow the real sky (recomputed every few seconds) and sit on a camera-centred dome
    const cA = Math.max(0, (night - 0.55) / 0.35) * skyClear; cU.uA.value = Math.min(1.15, cA) * (1 + 0.2 * gaze); lMat.opacity = Math.min(0.7, cA * (0.48 + 0.28 * gaze));
    cPts.visible = cLn.visible = cA > 0.01; if (cPts.visible) { cTimer -= dt; if (cTimer <= 0) { cTimer = 2; placeStars(); } cU.uT.value = t; }
    // aurora fades in after dark on its night
    const want = auroraTonight && night > 0.6 ? Math.min(1, (night - 0.6) / 0.3) : 0; U.uI.value += (want - U.uI.value) * Math.min(1, dt * 0.3); U.uT.value = t; aur.visible = U.uI.value > 0.01;
    if (aur.visible && U.uI.value > 0.5 && !seenAurora) { seenAurora = true; lookUp('NORTHERN LIGHTS. over the bitterroot. i am crying (again)'); log?.({ animal: 'northern lights', at: 'sky', outcome: 'saw them!' }); }
    if (night > 0.7 && weather.cloudiness < 0.6) { starT -= dt; if (starT < 0 && !starFly) { starT = gaze ? 9 + Math.random() * 14 : 40 + Math.random() * 80;
        const a = Math.random() * 6.28; const p = new THREE.Vector3(Math.cos(a) * 220, 110 + Math.random() * 60, Math.sin(a) * 220); const dir = new THREE.Vector3(Math.cos(a + 1.6), -0.35, Math.sin(a + 1.6)).normalize();
        starFly = { t: 0, p, dir }; star.visible = true; if (Math.random() < 0.6) { lookUp(STAR[Math.floor(Math.random() * STAR.length)]); log?.({ animal: 'shooting star', at: 'sky', outcome: 'made a wish' }); } } }
    if (starFly) { starFly.t += dt; const k = starFly.t / 0.9; star.position.copy(starFly.p).addScaledVector(starFly.dir, k * 60); star.lookAt(star.position.clone().add(starFly.dir)); star.rotateY(-Math.PI / 2); star.material.uniforms.uA.value = Math.sin(Math.min(1, k) * Math.PI); if (k >= 1) { starFly = null; star.visible = false; } }
    if (look > 0) { look -= dt; mochi.pivot.rotation.x -= 0.28 * Math.min(1, look); }
    if (gaze) mochi.pivot.rotation.x -= 0.32; // lying back on the blanket, looking up
  }
  return { update, group, get aurora() { return auroraTonight; }, CONST, setGaze(on) { gaze = on ? 1 : 0; if (on && starT > 14) starT = 4 + Math.random() * 6; },
    // the constellations above the horizon right now (for Mochi's stargazing lines)
    visible() { const date = darbyInstant(hour); return Object.keys(CONST).filter((k) => CONST[k].l.length || k === 'Pleiades' || k === 'Polaris').filter((k) => CONST[k].s.some((s) => altAz(s[0], s[1], date)[0] > 0.18)); } };
}

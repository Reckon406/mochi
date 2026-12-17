// node scripts/wild-v2-shot.mjs [base] — lines up the v2 TRELLIS wildlife on the bank + trout in the river, screenshots into shots/
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:4173/';
fs.mkdirSync('shots', { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1100, height: 640 } });
const logs = [];
p.on('crash', () => console.log('PAGE CRASH'));
p.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text()); });
p.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
p.on('response', (r) => { if (r.status() >= 400) logs.push('[http ' + r.status() + '] ' + r.url()); });
console.time('load'); await p.goto(base + '?rotate=0&hour=12.5&weather=clear%2C%2050F', { waitUntil: 'load' });
await p.waitForFunction(() => window.__mochiReady === true, null, { timeout: 120000 });
console.timeEnd('load');
const step = async (label, fn, arg) => { const r = await p.evaluate(fn, arg); console.log(label, JSON.stringify(r)); return r; };
const land = ['blackbear', 'grizzly', 'lion', 'muledeer', 'whitetail', 'moose'];
const fish = ['rainbow', 'cutthroat', 'brown'];
for (const k of [...land, ...fish]) await step('preload ' + k, async (k) => { await window.__mochi.wildmodels.preload([k]); return 1; }, k); // one at a time: parallel decode OOMs swiftshader
await step('land', (land) => {
  const M = window.__mochi, w = M.wild;
  const out = [];
  land.forEach((k, i) => { const [a] = w.spawn(k, { side: -1, z: 0, event: true }); const e = a.edge; const z = e.z - 9 + i * 3.6; const x = e.x - 4 - (i % 2) * 2.2; a.m.position.set(x, M.terrainH(x, z), z); a.from = a.m.position.clone(); a.wp[0].set(x, 0, z + 40); a.life = 999; a.speed = 0.25; a.lineup = true; out.push(k + (a.m.userData.wild?.loaded ? ' dressed' : ' proc')); });
  return out;
}, land);
await step('fish', (fish) => { const w = window.__mochi.wild; return fish.map((k) => { const [a] = w.spawn(k, { side: -1, z: 0, event: true }); a.life = 999; a.fishShot = true; return k + (a.m.userData.wild?.loaded ? ' dressed' : ' proc'); }); }, fish);
await p.evaluate(() => { for (const e of document.querySelectorAll('body *')) { if (e.tagName === 'CANVAS' || e.querySelector('canvas')) continue; const ps = getComputedStyle(e).position; if (ps === 'fixed' || ps === 'absolute') e.style.visibility = 'hidden'; } });
await p.waitForTimeout(2500);
await step('cam1', () => { const M = window.__mochi; const L = M.wild.live.filter((a) => a.lineup); const c = L[0].m.position.clone(); for (const a of L.slice(1)) c.add(a.m.position); c.multiplyScalar(1 / L.length); M.controls.target.set(c.x, c.y + 0.9, c.z); M.camera.position.set(c.x + 16, c.y + 4.2, c.z + 1); M.controls.update?.(); return c.toArray().map((v) => +v.toFixed(1)); });
await p.waitForTimeout(1500);
await p.screenshot({ path: 'shots/wildlife-v2-land.png' });
await step('cam2', () => { const M = window.__mochi; const F = M.wild.live.filter((a) => a.fishShot); const c = F[0].m.position.clone(); F.forEach((a, i) => { a.m.position.set(c.x + (i - 1) * 1.3, c.y + 0.12, c.z + (i % 2) * 0.6); a.wp[0] = a.m.position.clone().add(a.m.position.clone().set(0, 0, 30)); }); M.controls.target.set(c.x, c.y, c.z); M.camera.position.set(c.x + 3.2, c.y + 1.6, c.z + 0.4); M.controls.update?.(); return c.toArray().map((v) => +v.toFixed(1)); });
await p.waitForTimeout(800);
await p.screenshot({ path: 'shots/wildlife-v2-trout.png' });
const errs = logs.filter((l) => !/mochi-brain\.[^ ]*\/art\//.test(l) && !/Failed to load resource/.test(l));
console.log(logs.length ? logs.join('\n') : '(no console output)');
console.log('non-external errors', errs.length, errs.join('\n'));
await b.close();

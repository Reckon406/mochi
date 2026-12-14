// 💌 Letters from Mochi: a little email sign-up (Buttondown's free public embed form, no API key, nothing stored here).
// A blue 📬 letters mailbox stands by Mochi's hut (walk up for "📬 letters?", or tap it), and ⋯ → 💌 letters opens the same panel.
// The form posts the address straight to Buttondown (fetch no-cors + FormData, so the page never navigates); Buttondown sends the confirm email.
import * as THREE from 'three';

export const SIGNUP_URL = 'https://buttondown.com/api/emails/embed-subscribe/mochiworld';
export const ARCHIVE_URL = 'https://buttondown.com/mochiworld';
export const validEmail = (s) => /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i.test(String(s || '').trim()) && String(s).trim().length <= 254;

export function createLetters({ scene, camera, dom, walk = null, groundY, at, coarse = false, isBusy = () => false, sfx = () => {}, say = () => {} }) {
  /* ── the mailbox prop: post + rounded box + door + a heart flag, sky blue so it never gets mixed up with Mochi's own red-flag mailbox ── */
  const g = new THREE.Group(); g.name = 'lettersMailbox'; const [mx, mz, yaw] = at; g.position.set(mx, groundY(mx, mz), mz); g.rotation.y = yaw; scene.add(g);
  const M = (c, r = 0.6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const blue = M(0x4f9fd8, 0.45, 0.2), wood = M(0x7a5232, 0.9), cream = M(0xfff3dc, 0.7), pink = M(0xff6f9a, 0.5);
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(0.1, 1.0, 0.1), wood, 0, 0.5, 0);
  add(new THREE.BoxGeometry(0.34, 0.26, 0.5), blue, 0, 1.08, 0);
  add(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 18, 1, false, 0, Math.PI), blue, 0, 1.21, 0, Math.PI / 2, 0, Math.PI / 2);
  add(new THREE.CircleGeometry(0.17, 18, 0, Math.PI), cream, 0, 1.21, 0.252, 0, 0, 0); add(new THREE.PlaneGeometry(0.34, 0.26), cream, 0, 1.08, 0.252);
  { const s = new THREE.Shape(); s.moveTo(0, -0.05); s.bezierCurveTo(-0.09, 0.02, -0.06, 0.09, 0, 0.05); s.bezierCurveTo(0.06, 0.09, 0.09, 0.02, 0, -0.05); /* little heart on the door */
    const h = new THREE.Mesh(new THREE.ShapeGeometry(s), pink); h.position.set(0, 1.12, 0.256); h.scale.setScalar(1.3); g.add(h); }
  const flag = new THREE.Group(); flag.position.set(0.18, 1.1, -0.08); g.add(flag); { const p = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.3, 0.025), pink); p.position.y = 0.15; flag.add(p); const f = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.13), pink); f.position.set(0, 0.26, 0.06); flag.add(f); }
  { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff8ec'; x.beginPath(); x.roundRect(2, 2, 252, 60, 14); x.fill(); x.fillStyle = '#2c5fb0'; x.font = '800 30px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('💌 letters', 128, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), new THREE.MeshBasicMaterial({ map: t, transparent: true })); sign.position.set(0, 0.78, 0.06); g.add(sign); }

  /* ── panel ── */
  const css = document.createElement('style'); css.textContent = `
  #lettersWalkup { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 20; border: 3px solid #fff8ec; border-radius: 22px; padding: 10px 26px 9px; min-height: 56px; background: linear-gradient(#5aa8e0, #2c6fb8); color: #fff; font: 800 20px var(--font, system-ui), system-ui, sans-serif; line-height: 1.1; text-align: center; box-shadow: 0 8px 22px rgba(20,40,80,.4); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
  #lettersWalkup small { display: block; margin-top: 3px; font-size: 12px; font-weight: 700; opacity: .94; white-space: nowrap; } #lettersWalkup[hidden] { display: none !important; }
  @media (max-width: 640px) { #lettersWalkup { bottom: calc(118px + env(safe-area-inset-bottom)); font-size: 22px; min-height: 64px; } } body.touchwalk #lettersWalkup { bottom: calc(180px + env(safe-area-inset-bottom)); }
  body.fishing #lettersWalkup, body.cooking #lettersWalkup, body.skating #lettersWalkup, body.boating #lettersWalkup, body.chopping #lettersWalkup, body.mining #lettersWalkup { display: none !important; }
  #lettersPanel { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(30,20,10,.35); padding: 16px; font: 600 14px var(--font, system-ui), system-ui, sans-serif; color: #2a1a10; }
  #lettersPanel[hidden] { display: none !important; }
  .ltCard { position: relative; width: min(92vw, 400px); background: #fff8ec; border: 3px solid #fff; border-radius: 24px; padding: 18px 18px 16px; box-shadow: 0 14px 40px rgba(60,30,10,.4); text-align: center; }
  .ltCard h3 { margin: 4px 0 6px; font-size: 21px; } .ltCard p { margin: 0 0 12px; font-size: 14px; opacity: .8; line-height: 1.35; } .ltStamp { font-size: 40px; line-height: 1; }
  .ltX { position: absolute; right: 10px; top: 10px; width: 36px; height: 36px; border-radius: 50%; border: 2px solid #fff; background: #f3e6cf; font-size: 16px; cursor: pointer; }
  .ltRow { display: flex; gap: 8px; } .ltRow input { flex: 1; min-width: 0; min-height: 48px; border: 2px solid #e2cfae; border-radius: 16px; padding: 0 14px; font: 600 16px var(--font, system-ui), system-ui, sans-serif; background: #fff; color: #2a1a10; outline: none; }
  .ltRow input:focus { border-color: #4f9fd8; box-shadow: 0 0 0 3px #4f9fd844; } .ltRow input.bad { border-color: #d4483c; }
  .ltGo { min-height: 48px; padding: 0 16px; border: 3px solid #fff8ec; border-radius: 16px; background: linear-gradient(#5aa8e0, #2c6fb8); color: #fff; font: 800 16px var(--font, system-ui), system-ui, sans-serif; cursor: pointer; box-shadow: 0 6px 16px rgba(20,40,80,.3); } .ltGo[disabled] { opacity: .65; }
  .ltMsg { min-height: 18px; margin-top: 8px; font-size: 13px; color: #d4483c; } .ltOk { font-size: 17px; font-weight: 800; color: #2c7a3f; margin: 6px 0 10px; }
  .ltFoot { margin-top: 10px; font-size: 12px; opacity: .75; } .ltFoot a { color: #2c6fb8; font-weight: 800; }
  @media (max-width: 400px) { .ltRow { flex-direction: column; } .ltGo { width: 100%; } }
  `; document.head.appendChild(css);
  const panel = document.createElement('div'); panel.id = 'lettersPanel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'get letters from Mochi');
  panel.innerHTML = `<form class="ltCard" novalidate><button type="button" class="ltX" aria-label="close">✕</button><div class="ltStamp">📬</div><h3>Get letters from Mochi 🐾</h3>
    <div class="ltForm"><p>Little updates from Mochi's island, straight to your inbox.</p>
    <div class="ltRow"><input type="email" name="email" placeholder="you@example.com" autocomplete="email" inputmode="email" enterkeyhint="send" autocapitalize="off" spellcheck="false" aria-label="your email" required><button class="ltGo" type="submit">Subscribe</button></div>
    <div class="ltMsg" aria-live="polite"></div></div>
    <div class="ltDone" hidden><div class="ltOk">Check your inbox to confirm! 💌</div><p>Mochi will write when something fun happens on the island.</p></div>
    <div class="ltFoot">no spam, unsubscribe anytime · <a href="${ARCHIVE_URL}" target="_blank" rel="noopener">or sign up on Buttondown ↗</a></div></form>`;
  (document.getElementById('app') || document.body).appendChild(panel);
  const form = panel.querySelector('form'), input = panel.querySelector('input'), msg = panel.querySelector('.ltMsg'), go = panel.querySelector('.ltGo');
  /* typing in the box must never reach the game hotkeys (WASD walk, X chop, B boat, E, Space…): those listen on window, so stop keys here */
  for (const ev of ['keydown', 'keyup', 'keypress']) panel.addEventListener(ev, (e) => { if (e.key === 'Escape' && ev === 'keydown') { close(); } e.stopPropagation(); });
  panel.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target === panel) close(); });
  panel.querySelector('.ltX').addEventListener('click', () => close());
  input.addEventListener('input', () => { input.classList.remove('bad'); msg.textContent = ''; });
  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (sending) return; const email = input.value.trim();
    if (!validEmail(email)) { input.classList.add('bad'); msg.textContent = "hmm, that email doesn't look right"; input.focus(); return; }
    sending = true; go.disabled = true; go.textContent = 'sending…';
    const fd = new FormData(); fd.append('email', email); fd.append('embed', '1');
    try { await fetch(SIGNUP_URL, { method: 'POST', mode: 'no-cors', body: fd }); /* opaque response: we can't read it, so a sent request = success (Buttondown emails a confirm link) */
      panel.querySelector('.ltForm').hidden = true; panel.querySelector('.ltDone').hidden = false; sfx('ping'); flag.rotation.z = 0; }
    catch { msg.innerHTML = `couldn't reach the post office. try <a href="${ARCHIVE_URL}" target="_blank" rel="noopener">buttondown.com/mochiworld</a>`; }
    finally { sending = false; go.disabled = false; go.textContent = 'Subscribe'; }
  });
  let wasWalkLock = false;
  function open() { if (!panel.hidden) return; panel.hidden = false; panel.querySelector('.ltForm').hidden = false; panel.querySelector('.ltDone').hidden = true; msg.textContent = ''; try { if (document.pointerLockElement) { wasWalkLock = true; document.exitPointerLock(); } } catch { /* ok */ } sfx('click'); if (!coarse) setTimeout(() => input.focus(), 50); const mp = document.getElementById('morePop'); if (mp) mp.hidden = true; }
  function close() { panel.hidden = true; input.blur(); wasWalkLock = false; }

  /* ⋯ menu button */
  { const slot = document.getElementById('morePop'); if (slot) { const b = document.createElement('button'); b.id = 'lettersBtn'; b.title = 'get email letters from Mochi'; b.textContent = '💌 letters'; b.addEventListener('click', (e) => { e.currentTarget.blur(); open(); }); const mail = document.getElementById('mailBtn'); slot.insertBefore(b, mail ? mail.nextSibling : null); } }
  /* walk-up prompt */
  const walkBtn = document.createElement('button'); walkBtn.id = 'lettersWalkup'; walkBtn.type = 'button'; walkBtn.hidden = true; walkBtn.innerHTML = `📬 letters?<small>${coarse ? 'tap' : 'click or press L'} · get Mochi's updates by email</small>`;
  (document.getElementById('app') || document.body).appendChild(walkBtn); walkBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); walkBtn.blur(); open(); });
  addEventListener('keydown', (e) => { if (walkBtn.hidden || !panel.hidden || e.repeat || /input|textarea|select/i.test(e.target?.tagName || '')) return; if (e.key === 'l' || e.key === 'L') { e.preventDefault(); open(); } });
  /* tap the mailbox itself */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  dom.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  dom.addEventListener('pointerup', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8 || isBusy()) return; down = null; const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); const hit = ray.intersectObject(g, true)[0]; if (hit && hit.distance < 40) open(); });
  function update(dt, t) {
    flag.rotation.z = panel.hidden ? Math.sin(t * 1.4) * 0.08 : flag.rotation.z; const p = walk?.pos; const near = !!(walk?.on && p && !isBusy() && panel.hidden && Math.hypot(p.x - g.position.x, p.z - g.position.z) < 2.2);
    if (walkBtn.hidden === near) walkBtn.hidden = !near;
  }
  return { open, close, update, mailbox: g, get walkupOn() { return !walkBtn.hidden; }, get isOpen() { return !panel.hidden; } };
}

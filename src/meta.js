// 🧭 Shared little backbone for the batch13 extras: one tiny save (mochi.meta.v1), an activity bus the games report to,
// a toast helper, and a few shared bonuses (smithing pick/lure). Local to the visitor's browser, nothing touches the brain.
const KEY = 'mochi.meta.v1';
const P = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams('');
export const dayKey = (d = nowDate()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export function nowDate() { const q = P.get('date'); if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) { const [y, m, d] = q.split('-').map(Number); const n = new Date(); return new Date(y, m - 1, d, n.getHours(), n.getMinutes()); } return new Date(); }
function load() { let j = null; try { j = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* fresh */ }
  j = j && typeof j === 'object' ? j : {};
  return { counters: { ...(j.counters || {}) }, badges: { ...(j.badges || {}) }, quests: j.quests || null, questDays: Array.isArray(j.questDays) ? j.questDays.slice(-30) : [], extras: Array.isArray(j.extras) ? j.extras.slice(-12) : [],
    smith: { bars: {}, picks: {}, pick: '', lures: 0, trinkets: {}, ...(j.smith || {}) }, farm: j.farm || null, snow: Array.isArray(j.snow) ? j.snow : [] }; }
export const meta = load();
let saveT = 0; export function saveMeta() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(meta)); } catch { /* private mode */ } }, 120); }
export const count = (k) => meta.counters[k] | 0;
export function bump(k, n = 1) { meta.counters[k] = (meta.counters[k] | 0) + n; saveMeta(); return meta.counters[k]; }

/* activity bus: the games call act('mine', { ore, got }) when something finishes; quests + badges listen */
const L = []; export const onAct = (f) => { L.push(f); return () => { const i = L.indexOf(f); if (i >= 0) L.splice(i, 1); }; };
export function act(type, d = {}) { try { bump('act.' + type, 1); const n = d.n ?? d.got ?? 1; for (const k of ['ore', 'species', 'sp', 'crop', 'tier', 'item', 'dish']) if (d[k] != null) bump(type + '.' + d[k], n); if (d.ice) bump('fish.ice', 1); } catch { /* ignore */ } for (const f of L.slice()) { try { f(type, d); } catch (e) { console.warn('act listener', e); } } }

/* toasts: small stacked pills near the top, same look on phone and desktop */
let tbox = null, tq = [], tshow = false;
function ensureBox() { if (tbox) return tbox; const st = document.createElement('style'); st.textContent = '#metaToasts{position:fixed;left:50%;top:calc(104px + env(safe-area-inset-top));transform:translateX(-50%);z-index:60;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none;width:min(92vw,420px)}'
  + '.mToast{background:#fff8ec;color:#2a1a10;border:2px solid #fff;border-radius:16px;padding:8px 14px;font:800 14px var(--font,system-ui),system-ui,sans-serif;box-shadow:0 6px 18px rgba(60,30,10,.3);text-align:center;opacity:0;transform:translateY(-8px);transition:opacity .25s,transform .25s;max-width:100%}'
  + '.mToast.in{opacity:1;transform:none}.mToast small{display:block;font-weight:700;opacity:.75;font-size:12px;margin-top:2px}.mToast.gold{background:linear-gradient(#fff3c4,#ffd96a);border-color:#fff8d8}.mToast.news{background:#f4efe2;border-color:#2a1a10;font-family:Georgia,serif}';
  document.head.appendChild(st); tbox = document.createElement('div'); tbox.id = 'metaToasts'; (document.getElementById('app') || document.body).appendChild(tbox); return tbox; }
export function toast(html, { ms = 3200, cls = '' } = {}) { tq.push({ html, ms, cls }); pump(); }
function pump() { if (tshow || !tq.length) return; tshow = true; const t = tq.shift(); const b = ensureBox(); const e = document.createElement('div'); e.className = 'mToast ' + t.cls; e.innerHTML = t.html; b.appendChild(e); requestAnimationFrame(() => e.classList.add('in'));
  setTimeout(() => { e.classList.remove('in'); setTimeout(() => { e.remove(); tshow = false; pump(); }, 280); }, t.ms); }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Gazette 'extra edition' (client-side brags: badges + skill milestones) */
export function addExtra(headline, blurb) { meta.extras.push({ t: Date.now(), headline, blurb }); if (meta.extras.length > 12) meta.extras.shift(); saveMeta(); }
export function extraEditionHtml() { const now = Date.now(); const list = meta.extras.filter((x) => now - x.t < 14 * 864e5).slice(-3).reverse(); if (!list.length) return ''; const d = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return '<div class="extra" style="border:2px solid #b3261e;background:#fff4ef;padding:8px 10px;margin:8px 0;border-radius:4px"><div style="color:#b3261e;font:900 12px Georgia,serif;letter-spacing:.14em">EXTRA! EXTRA! · LOCAL EDITION</div>' + list.map((x) => '<h2 style="margin:6px 0 2px;font:900 19px Georgia,serif">' + esc(x.headline) + '</h2><p style="margin:0 0 6px;font:13px Georgia,serif"><i>' + d(x.t) + '</i> · ' + esc(x.blurb) + '</p>').join('') + '</div>'; }

/* tiny seeded rng (day-stable quests) */
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/* shared panel look (smith / quests / badges / farm) */
let cssDone = false;
export function panelCss() { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = '.mpanel{position:fixed;inset:0;z-index:55;display:flex;align-items:center;justify-content:center;background:rgba(30,20,10,.42);padding:10px}.mpanel[hidden]{display:none!important}'
  + '.mcard{background:#fff8ec;color:#2a1a10;border:3px solid #fff;border-radius:22px;box-shadow:0 14px 40px rgba(40,20,5,.45);width:min(94vw,520px);max-height:min(86vh,760px);overflow:auto;padding:14px 14px 12px;font:700 14px var(--font,system-ui),system-ui,sans-serif;position:relative}'
  + '.mcard h2{margin:0 30px 8px 0;font-size:19px;font-weight:900}.mcard .mx{position:absolute;right:10px;top:10px;width:34px;height:34px;border-radius:50%;border:2px solid #fff;background:#f1e4cc;font-size:16px;cursor:pointer}'
  + '.mcard .row{display:flex;gap:10px;align-items:center;background:#fff;border:2px solid #f0e2c6;border-radius:14px;padding:8px 10px;margin:6px 0}.mcard .row .ic{font-size:26px;flex:none;width:34px;text-align:center}.mcard .row .tx{flex:1;min-width:0}.mcard .row small{display:block;font-weight:700;opacity:.72;font-size:12px}'
  + '.mcard .row.lock{opacity:.5;filter:grayscale(.8)}.mcard .row.done{border-color:#7ac36a;background:#f2fbe9}.mcard button.go{border:0;border-radius:12px;padding:9px 13px;font-weight:900;font-size:14px;font-family:inherit;color:#fff;background:linear-gradient(#e28a3a,#c8601e);cursor:pointer;min-height:38px;flex:none}'
  + '.mcard button.go:disabled{background:#c9c0b0;cursor:default}.mcard .bar{height:8px;border-radius:5px;background:#eadfc8;overflow:hidden;margin-top:5px}.mcard .bar i{display:block;height:100%;background:linear-gradient(90deg,#7ac36a,#3f9a4a)}'
  + '.mcard .tabs{display:flex;gap:6px;margin:4px 0 8px;flex-wrap:wrap}.mcard .tabs button{border:2px solid #f0e2c6;background:#fff;border-radius:12px;padding:6px 11px;font-weight:800;font-size:13px;font-family:inherit;cursor:pointer}.mcard .tabs button.on{background:#2a1a10;color:#fff8ec;border-color:#2a1a10}'
  + '.mcard .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}.mcard .tile{background:#fff;border:2px solid #f0e2c6;border-radius:14px;padding:8px 4px;text-align:center;font-size:12px}.mcard .tile b{display:block;font-size:12px;margin-top:3px}.mcard .tile .ic{font-size:30px}.mcard .tile.lock{opacity:.45;filter:grayscale(1)}.mcard .tile small{display:block;font-weight:700;opacity:.7;font-size:10.5px;margin-top:2px}'; document.head.appendChild(s); }
export function makePanel(id, title) { panelCss(); const el = document.createElement('div'); el.className = 'mpanel'; el.id = id; el.hidden = true; el.innerHTML = '<div class="mcard"><button class="mx" aria-label="close">✕</button><h2>' + title + '</h2><div class="mbody"></div></div>';
  (document.getElementById('app') || document.body).appendChild(el); const body = el.querySelector('.mbody'); const close = () => { el.hidden = true; document.body.classList.remove('mpanelOpen'); };
  el.addEventListener('click', (e) => { if (e.target === el) close(); }); el.querySelector('.mx').addEventListener('click', close); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.hidden) close(); });
  return { el, body, open() { el.hidden = false; document.body.classList.add('mpanelOpen'); }, close, get isOpen() { return !el.hidden; }, setTitle(t) { el.querySelector('h2').innerHTML = t; } }; }
export function menuButton(id, txt, title, fn) { const slot = document.getElementById('morePop'); if (!slot || document.getElementById(id)) return null; const b = document.createElement('button'); b.id = id; b.title = title; b.innerHTML = txt; b.addEventListener('click', (e) => { e.currentTarget.blur(); const mp = document.getElementById('morePop'); if (mp) mp.hidden = true; fn(); }); slot.appendChild(b); return b; }

/* shared walk-up button (same look as the other walk-up prompts), one per module */
export function walkupButton(id, grad = '#b98a52,#7a5232') { const [a, b] = grad.split(','); const s = document.createElement('style'); s.textContent = '#' + id + '{position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:20;border:3px solid #fff8ec;border-radius:22px;padding:10px 26px 9px;min-height:56px;background:linear-gradient(' + a + ',' + b + ');color:#fff;font:800 20px var(--font,system-ui),system-ui,sans-serif;line-height:1.1;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.28);cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}'
  + '#' + id + ' small{display:block;margin-top:3px;font-size:12px;font-weight:700;opacity:.94;white-space:nowrap}#' + id + '[hidden]{display:none!important}@media (max-width:640px){#' + id + '{bottom:calc(118px + env(safe-area-inset-bottom));font-size:22px;min-height:64px}}body.touchwalk #' + id + '{bottom:calc(180px + env(safe-area-inset-bottom))}'
  + 'body.mining #' + id + ',body.fishing #' + id + ',body.cooking #' + id + ',body.chopping #' + id + ',body.boating #' + id + ',body.skating #' + id + ',body.mpanelOpen #' + id + '{display:none!important}'; document.head.appendChild(s);
  const btn = document.createElement('button'); btn.id = id; btn.type = 'button'; btn.hidden = true; (document.getElementById('app') || document.body).appendChild(btn); return btn; }

/* bonuses other games read (kept here so smith.js and the games never import each other) */
export const bonus = { pick: () => 0, vein: () => 0, pickColor: () => 0, lure: () => 0, useLure: () => false };

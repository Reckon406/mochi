// 🔔 Web Push toggle for Mochi's installed app (lives in the ⋯ menu). Talks to mochi-brain /push/*.
// On Android/Chrome, web push works in the browser tab too; on iPhone it needs the app added to the Home Screen.
import { BRAIN_URL } from './brainlink.js';

const b64uToBytes = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; };
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// ⏱️ notification frequency (per device). Saved in localStorage ('mochi_push_freq') and synced to mochi-brain.
export const FREQ_KEY = 'mochi_push_freq';
export const FREQS = [
  ['all', 'all updates', 'every update + the 7 PM recap'],
  ['highlights', 'highlights', 'big moments (songs, art, beats…) + 7 PM recap'],
  ['few', 'a few a day', 'up to 2 updates a day + 7 PM recap'],
  ['daily', 'recap only', 'just the 7 PM daily recap'],
];
const FREQ_IDS = FREQS.map((f) => f[0]);
export function getPushFreq() { try { const v = localStorage.getItem(FREQ_KEY); return FREQ_IDS.includes(v) ? v : 'all'; } catch { return 'all'; } }
function savePushFreq(v) { try { localStorage.setItem(FREQ_KEY, v); } catch {} }
const freqBoxHTML = (where) => '<div class="pushFreq pf-' + where + '" data-pushfreq hidden>'
  + '<div class="pfLabel">⏱️ how often</div>'
  + '<div class="pfPills" role="radiogroup" aria-label="notification frequency">' + FREQS.map(([id, label]) => '<button type="button" role="radio" data-freq="' + id + '" aria-checked="false">' + label + '</button>').join('') + '</div>'
  + '<div class="pfDesc" data-pfdesc></div>'
  + '</div>';

export function setupPushToggle(params) {
  const btn = document.getElementById('pushBtn'); if (!btn) return null;
  const root = document.getElementById('ui');
  const base = (params.get('brainUrl') || BRAIN_URL).replace(/\/+$/, '');
  let state = 'syncing', busy = false;
  const LABEL = { on: '🔔 notifications: on', off: '🔕 notifications: off', blocked: '🔕 notifications: blocked', unsupported: '🔕 notifications: n/a', syncing: '🔔 notifications…', unavailable: '🔕 notifications: soon' };
  const toast = (msg) => {
    const t = document.createElement('div'); t.className = 'toast pushToast'; t.textContent = msg; root.appendChild(t);
    setTimeout(() => t.classList.add('gone'), 4200); setTimeout(() => t.remove(), 5000);
  };
  // frequency controls: one right under 🔔 in the ⋯ menu, one in ⚙️ settings under "Notifications"
  const boxes = [];
  {
    const menu = document.createElement('div'); menu.innerHTML = freqBoxHTML('menu');
    const mb = menu.firstElementChild; btn.insertAdjacentElement('afterend', mb); boxes.push(mb);
  }
  let freq = getPushFreq(), syncedOnce = false;
  const paintFreq = () => {
    const on = state === 'on';
    for (const box of boxes) {
      box.hidden = !on;
      box.querySelectorAll('[data-freq]').forEach((b) => { const sel = b.dataset.freq === freq; b.classList.toggle('on', sel); b.setAttribute('aria-checked', String(sel)); });
      const d = box.querySelector('[data-pfdesc]'); if (d) d.textContent = (FREQS.find((f) => f[0] === freq) || FREQS[0])[2];
    }
  };
  const mountSettings = () => {
    const panel = document.querySelector('#ui .settings'); if (!panel || panel.querySelector('[data-pushfreq]')) return !!panel;
    const wrap = document.createElement('div'); wrap.innerHTML = '<h4>Notifications</h4>' + freqBoxHTML('settings');
    const look = [...panel.querySelectorAll('h4')].find((h) => /graphics/i.test(h.textContent));
    const nodes = [...wrap.childNodes];
    if (look) look.before(...nodes); else panel.appendChild(wrap);
    boxes.push(panel.querySelector('.pf-settings'));
    paintFreq();
    return true;
  };
  if (!mountSettings()) { const mo = new MutationObserver(() => { if (mountSettings()) mo.disconnect(); }); mo.observe(document.getElementById('ui') || document.body, { childList: true, subtree: true }); }
  const render = () => { btn.textContent = LABEL[state] || LABEL.off; btn.classList.toggle('on', state === 'on'); btn.dataset.state = state; btn.setAttribute('aria-pressed', state === 'on' ? 'true' : 'false'); paintFreq(); };
  const reg = async () => {
    const r = await navigator.serviceWorker.getRegistration();
    if (r) return r;
    if (!import.meta.env.PROD) { try { return await navigator.serviceWorker.register('./sw.js'); } catch { return null; } }
    try { return await Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(null), 8000))]); } catch { return null; }
  };
  const post = async (path, body) => {
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 10000);
    try { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal }); let j = null; try { j = await r.json(); } catch {} return { ok: r.ok, status: r.status, j }; }
    finally { clearTimeout(to); }
  };
  const serverKey = async () => {
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 8000);
    try { const r = await fetch(base + '/push/key', { cache: 'no-store', signal: ac.signal }); const j = await r.json().catch(() => null); return r.ok && j?.enabled && j.publicKey ? j.publicKey : null; }
    catch { return null; } finally { clearTimeout(to); }
  };

  async function refresh() {
    if (!supported()) { state = 'unsupported'; render(); return; }
    if (Notification.permission === 'denied') { state = 'blocked'; render(); return; }
    try {
      const r = await navigator.serviceWorker.getRegistration();
      const sub = r ? await r.pushManager.getSubscription() : null;
      state = sub ? 'on' : 'off';
    } catch { state = 'off'; }
    render();
    if (state === 'on' && !syncedOnce) { syncedOnce = true; syncFreq(); } // once per page load, not on every tab refocus
  }

  const currentSub = async () => { try { const r = await navigator.serviceWorker.getRegistration(); return r ? await r.pushManager.getSubscription() : null; } catch { return null; } };
  // push the saved frequency to the brain for this device's subscription
  async function syncFreq() {
    const sub = await currentSub(); if (!sub) return false;
    let res = await post('/push/prefs', { endpoint: sub.endpoint, freq });
    if (res.status === 404) res = await post('/push/subscribe', { ...sub.toJSON(), freq }); // brain lost it (or pruned): re-register
    return res.ok;
  }
  async function chooseFreq(v) {
    if (!FREQ_IDS.includes(v) || v === freq) return;
    freq = v; savePushFreq(v); paintFreq();
    const label = (FREQS.find((f) => f[0] === v) || FREQS[0])[1];
    try { const ok = await syncFreq(); toast(ok ? 'notification frequency: ' + label : 'saved "' + label + '" on this device. mochi\'s brain didn\'t answer, it\'ll sync next time.'); }
    catch { toast('saved "' + label + '" on this device. it\'ll sync next time.'); }
  }
  document.addEventListener('click', (e) => { // capture: the ⋯ menu stops clicks from bubbling
    const b = e.target.closest?.('[data-pushfreq] [data-freq]'); if (!b) return;
    e.preventDefault(); e.stopPropagation(); b.blur(); chooseFreq(b.dataset.freq);
  }, true);
  addEventListener('storage', (e) => { if (e.key === FREQ_KEY) { freq = getPushFreq(); paintFreq(); } });

  async function enable() {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { state = perm === 'denied' ? 'blocked' : 'off'; render(); if (perm === 'denied') toast('notifications are blocked for Mochi. allow them in your browser/site settings, then try again.'); return; }
    const r = await reg();
    if (!r) { state = 'off'; render(); toast("mochi's offline helper isn't ready yet. reload once and try again."); return; }
    const key = await serverKey();
    if (!key) { state = 'unavailable'; render(); toast("mochi's push isn't switched on yet. check back soon!"); return; }
    let sub = await r.pushManager.getSubscription();
    if (sub) { // if it was made with a different server key, redo it
      const cur = sub.options?.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : null;
      if (cur && cur !== key) { try { await sub.unsubscribe(); } catch {} sub = null; }
    }
    if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
    const res = await post('/push/subscribe', { ...sub.toJSON(), freq });
    if (!res.ok) { state = 'off'; render(); toast("couldn't save notifications with mochi's brain. try again in a bit."); return; }
    state = 'on'; render(); toast('notifications on! mochi will ping you here 🥝');
  }

  async function disable() {
    const r = await navigator.serviceWorker.getRegistration();
    const sub = r ? await r.pushManager.getSubscription() : null;
    if (sub) {
      const endpoint = sub.endpoint;
      try { await sub.unsubscribe(); } catch {}
      try { await post('/push/unsubscribe', { endpoint }); } catch {}
    }
    state = 'off'; render(); toast('notifications off.');
  }

  btn.onclick = async (e) => {
    e.currentTarget.blur();
    if (busy) return;
    if (state === 'unsupported') { toast("this browser can't do app notifications."); return; }
    if (state === 'blocked') { toast('notifications are blocked for Mochi. allow them in your browser/site settings.'); return; }
    busy = true; const prev = state; state = 'syncing'; render();
    try { if (prev === 'on') await disable(); else await enable(); }
    catch (err) { console.info('push toggle failed', err?.message); state = 'off'; render(); toast("notifications didn't work: " + String(err?.message || err).slice(0, 80)); }
    finally { busy = false; }
  };
  render();
  refresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) refresh(); });
  return { refresh, get state() { return state; }, get freq() { return freq; } };
}

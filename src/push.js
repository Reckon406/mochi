// 🔔 Web Push toggle for Mochi's installed app (lives in the ⋯ menu). Talks to mochi-brain /push/*.
// On Android/Chrome, web push works in the browser tab too; on iPhone it needs the app added to the Home Screen.
import { BRAIN_URL } from './brainlink.js';

const b64uToBytes = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; };
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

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
  const render = () => { btn.textContent = LABEL[state] || LABEL.off; btn.classList.toggle('on', state === 'on'); btn.dataset.state = state; btn.setAttribute('aria-pressed', state === 'on' ? 'true' : 'false'); };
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
  }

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
    const res = await post('/push/subscribe', sub.toJSON());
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
  return { refresh, get state() { return state; } };
}

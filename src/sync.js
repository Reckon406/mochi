// ☁️ Save Sync: keep your personal Mochi save (skills, quests, badges, gear, settings…) the same on phone + PC.
// No login: an 8-char sync code on mochi-brain (free Cloudflare Durable Object storage). Runs BEFORE any other
// module reads localStorage (imported first in main.js, uses top-level await), so a newer cloud save can be
// applied cleanly on boot without losing anything.
import { BRAIN_URL } from './brainlink.js';

export const SYNC_CODE_KEY = 'mochi_sync_code';
export const SYNC_AT_KEY = 'mochi_sync_at';
export const SYNC_SNAP_KEY = 'mochi_sync_snap'; // snapshot as of the last successful sync (to tell which side changed)
export const SYNC_BACKUP_KEY = 'mochi_sync_backup'; // the save that got replaced by a cloud pull (undo safety net)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BYTES = 64 * 1024;
const PUSH_EVERY = 20000;
const params = new URLSearchParams(location.search);
const BASE = (params.get('brainUrl') || BRAIN_URL).replace(/\/+$/, '');

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export function normalizeCode(raw) {
  const s = String(raw || '').toUpperCase().replace(/[\s\-_]/g, '');
  if (s.length !== 8) return null;
  for (const ch of s) if (!ALPHABET.includes(ch)) return null;
  return s.slice(0, 4) + '-' + s.slice(4);
}

// every personal Mochi key, so future skills (Construction, synergies…) sync automatically
export function isSyncKey(k) {
  if (!(k.startsWith('mochi.') || k.startsWith('mochi_'))) return false;
  if (k.startsWith('mochi_sync_')) return false;
  if (k.startsWith('mochi.weather') || k === 'mochi.liveWeather' || k === 'mochi.lastRain') return false;
  return true;
}
export function collectSnapshot() {
  const out = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && isSyncKey(k)) { const v = localStorage.getItem(k); if (typeof v === 'string') out[k] = v; } } } catch {}
  return out;
}
const stable = (o) => JSON.stringify(Object.keys(o || {}).sort().map((k) => [k, o[k]]));
const same = (a, b) => stable(a) === stable(b);
const bytes = (o) => new TextEncoder().encode(JSON.stringify(o)).length;

function applySnapshot(data) {
  const cur = collectSnapshot();
  for (const k of Object.keys(cur)) if (!(k in data)) ls.del(k);
  for (const [k, v] of Object.entries(data)) if (typeof v === 'string') ls.set(k, v);
}
function readSnap() { try { const s = JSON.parse(ls.get(SYNC_SNAP_KEY) || 'null'); return s && typeof s === 'object' ? s : null; } catch { return null; } }
function remember(data, at) { ls.set(SYNC_SNAP_KEY, JSON.stringify(data)); ls.set(SYNC_AT_KEY, String(at || Date.now())); }

async function api(method, path, body, { timeout = 8000, keepalive = false } = {}) {
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), timeout);
  try {
    const init = { method, headers: body ? { 'content-type': 'application/json' } : {}, cache: 'no-store', signal: ac.signal };
    if (body) init.body = JSON.stringify(body);
    if (keepalive && init.body && init.body.length < 60000) init.keepalive = true;
    const r = await fetch(BASE + path, init);
    let j = null; try { j = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, j };
  } catch (e) { return { ok: false, status: 0, j: null, err: e?.name || 'network' }; }
  finally { clearTimeout(to); }
}

// state for the UI
const S = {
  code: normalizeCode(ls.get(SYNC_CODE_KEY)),
  status: 'idle', // idle | syncing | ok | error | conflict | newer
  msg: '',
  lastSync: +ls.get(SYNC_AT_KEY) || 0,
  cloudNewer: null, // { data, updatedAt } waiting for the player to load
  busy: false,
};
const listeners = new Set();
const emit = () => listeners.forEach((f) => { try { f(getSyncState()); } catch {} });
export function getSyncState() { return { ...S, linked: !!S.code }; }
export function onSyncChange(f) { listeners.add(f); return () => listeners.delete(f); }
function setStatus(status, msg = '') { S.status = status; S.msg = msg; emit(); }

let toastFn = () => {};
function toast(msg, opts) { try { toastFn(msg, opts); } catch {} }

// ── boot: before modules read localStorage ──
async function boot() {
  if (!S.code) return;
  const r = await api('GET', '/sync/' + S.code, null, { timeout: 2500 });
  if (r.status === 404) { setStatus('error', 'sync code not found on the cloud'); return; }
  if (!r.ok || !r.j?.data) { setStatus('error', "couldn't reach mochi's brain"); return; }
  const cloud = r.j.data, at = +r.j.updatedAt || 0;
  const local = collectSnapshot();
  const snap = readSnap();
  if (same(cloud, local)) { remember(local, at); S.lastSync = at; setStatus('ok'); return; }
  const localChanged = snap ? !same(local, snap) : Object.keys(local).length > 0;
  const cloudChanged = snap ? !same(cloud, snap) : true;
  if (cloudChanged && !localChanged) { // only the cloud moved → take it
    applySnapshot(cloud); remember(cloud, at); S.lastSync = at; setStatus('ok'); S.bootPulled = true;
  } else if (cloudChanged && localChanged) { // both moved → ask, never overwrite silently
    S.cloudNewer = { data: cloud, updatedAt: at }; setStatus('conflict');
  } else { setStatus('ok'); S.bootDirty = true; } // only local moved → push soon
}
await boot();

// ── actions ──
export async function createCode() {
  if (S.busy) return false; S.busy = true; setStatus('syncing', 'making your code…');
  try {
    const data = collectSnapshot();
    if (bytes(data) > MAX_BYTES) { setStatus('error', 'your save is too big to sync (64 KB max)'); return false; }
    const r = await api('POST', '/sync/create', { data });
    if (!r.ok || !r.j?.code) { setStatus('error', r.status === 429 ? 'slow down a sec and try again' : "couldn't reach mochi's brain"); return false; }
    S.code = r.j.code; ls.set(SYNC_CODE_KEY, S.code); remember(data, r.j.updatedAt); S.lastSync = +r.j.updatedAt || Date.now();
    setStatus('ok'); toast('☁️ sync code made: ' + S.code + '. type it on your other device.');
    return true;
  } finally { S.busy = false; }
}

export async function linkAndLoad(raw) {
  const code = normalizeCode(raw);
  if (!code) { setStatus('error', 'that code doesn\'t look right (like ABCD-EFGH)'); return false; }
  if (S.busy) return false; S.busy = true; setStatus('syncing', 'looking up ' + code + '…');
  try {
    const r = await api('GET', '/sync/' + code);
    if (r.status === 404) { setStatus('error', 'no save found for ' + code); return false; }
    if (!r.ok || !r.j?.data) { setStatus('error', "couldn't reach mochi's brain"); return false; }
    const local = collectSnapshot();
    ls.set(SYNC_BACKUP_KEY, JSON.stringify({ at: Date.now(), data: local }));
    S.code = code; ls.set(SYNC_CODE_KEY, code);
    applySnapshot(r.j.data); remember(r.j.data, r.j.updatedAt);
    ls.set('mochi_sync_reload', 'linked');
    location.reload();
    return true;
  } finally { S.busy = false; }
}

export async function pushNow({ quiet = false, keepalive = false } = {}) {
  if (!S.code || S.busy) return false;
  if (S.cloudNewer) return false; // conflict waiting: don't clobber the cloud
  const data = collectSnapshot();
  if (bytes(data) > MAX_BYTES) { setStatus('error', 'your save is too big to sync (64 KB max)'); return false; }
  if (!quiet) setStatus('syncing', 'syncing…');
  S.busy = true;
  try {
    const r = await api('PUT', '/sync/' + S.code, { data }, { keepalive });
    if (r.status === 404) { setStatus('error', 'sync code not found on the cloud'); return false; }
    if (!r.ok) { setStatus('error', r.status === 429 ? 'slow down a sec' : "couldn't reach mochi's brain"); return false; }
    remember(data, r.j?.updatedAt); S.lastSync = +r.j?.updatedAt || Date.now(); setStatus('ok');
    if (!quiet) toast('☁️ synced!');
    return true;
  } finally { S.busy = false; }
}

export async function pullCloud() {
  if (!S.code || S.busy) return false; S.busy = true; setStatus('syncing', 'pulling from the cloud…');
  try {
    let cloud = S.cloudNewer;
    if (!cloud) {
      const r = await api('GET', '/sync/' + S.code);
      if (r.status === 404) { setStatus('error', 'sync code not found on the cloud'); return false; }
      if (!r.ok || !r.j?.data) { setStatus('error', "couldn't reach mochi's brain"); return false; }
      cloud = { data: r.j.data, updatedAt: +r.j.updatedAt || 0 };
    }
    ls.set(SYNC_BACKUP_KEY, JSON.stringify({ at: Date.now(), data: collectSnapshot() }));
    applySnapshot(cloud.data); remember(cloud.data, cloud.updatedAt);
    S.cloudNewer = null;
    ls.set('mochi_sync_reload', 'pulled');
    location.reload();
    return true;
  } finally { S.busy = false; }
}

// conflict: keep this device's save instead, overwrite the cloud
export async function keepLocal() { S.cloudNewer = null; return pushNow(); }

export function unlink() {
  S.code = null; S.cloudNewer = null; S.lastSync = 0;
  ls.del(SYNC_CODE_KEY); ls.del(SYNC_AT_KEY); ls.del(SYNC_SNAP_KEY);
  setStatus('idle'); toast('☁️ unlinked. your save stays on this device.');
}

// background check: did another device push something newer?
async function checkCloud() {
  if (!S.code || S.busy || S.cloudNewer) return;
  const r = await api('GET', '/sync/' + S.code);
  if (!r.ok || !r.j?.data) return;
  const at = +r.j.updatedAt || 0;
  if (at <= (+ls.get(SYNC_AT_KEY) || 0)) return;
  const local = collectSnapshot();
  if (same(r.j.data, local)) { remember(local, at); S.lastSync = at; emit(); return; }
  const snap = readSnap();
  if (!snap || same(local, snap)) { S.cloudNewer = { data: r.j.data, updatedAt: at }; setStatus('newer'); toast('☁️ newer cloud save available', { action: 'load', ms: 12000 }); }
  else { S.cloudNewer = { data: r.j.data, updatedAt: at }; setStatus('conflict'); toast('☁️ this device and the cloud both changed', { action: 'load', ms: 12000 }); }
}

function isDirty() { if (!S.code) return false; const snap = readSnap(); return !snap || !same(collectSnapshot(), snap); }

export function setupSaveSync() {
  const root = document.getElementById('ui') || document.body;
  toastFn = (msg, opts = {}) => {
    root.querySelectorAll('.syncToast').forEach((t) => t.remove());
    const t = document.createElement('div'); t.className = 'toast syncToast';
    t.append(msg);
    if (opts.action === 'load') { const b = document.createElement('button'); b.type = 'button'; b.className = 'syncToastBtn'; b.textContent = 'tap to load'; b.onclick = () => pullCloud(); t.append(b); }
    root.appendChild(t);
    const ms = opts.ms || 4500;
    setTimeout(() => t.classList.add('gone'), ms); setTimeout(() => t.remove(), ms + 800);
  };
  const flag = ls.get('mochi_sync_reload');
  if (flag) { ls.del('mochi_sync_reload'); setTimeout(() => toast(flag === 'linked' ? '☁️ linked! cloud save loaded.' : '☁️ cloud save loaded.'), 1500); }
  else if (S.bootPulled) setTimeout(() => toast('☁️ loaded your newer cloud save.'), 1800);
  else if (S.status === 'conflict') setTimeout(() => toast('☁️ this device and the cloud both changed. pick one in ⚙️ settings → Save Sync.', { ms: 9000 }), 1800);

  // auto-push local changes: every ~20 s when dirty, and when the tab is hidden / closed
  setInterval(() => { if (S.code && !S.cloudNewer && document.visibilityState === 'visible' && isDirty()) pushNow({ quiet: true }); }, PUSH_EVERY);
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!S.code) return;
    if (document.visibilityState === 'hidden') { if (!S.cloudNewer && isDirty()) pushNow({ quiet: true, keepalive: true }); }
    else if (Date.now() - lastCheck > 15000) { lastCheck = Date.now(); checkCloud(); }
  });
  addEventListener('pagehide', () => { if (S.code && !S.cloudNewer && isDirty()) pushNow({ quiet: true, keepalive: true }); });
  if (S.bootDirty) setTimeout(() => pushNow({ quiet: true }), 4000);
  mountSyncSettings();
  window.__mochiSync = { getSyncState, createCode, linkAndLoad, pushNow, pullCloud, keepLocal, unlink, collectSnapshot, checkCloud };
}

// ── ⚙️ settings section ──
function ago(t) {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return new Date(t).toLocaleDateString();
}
function mountSyncSettings() {
  const build = (panel) => {
    if (panel.querySelector('[data-savesync]')) return;
    const sec = document.createElement('div'); sec.className = 'saveSync'; sec.dataset.savesync = '1';
    const h = document.createElement('h4'); h.textContent = '☁️ Save Sync';
    const foot = panel.querySelector('footer');
    if (foot) foot.before(h, sec); else panel.append(h, sec);
    const paint = () => {
      const st = getSyncState();
      const busy = st.busy || st.status === 'syncing';
      if (!st.linked) {
        sec.innerHTML = '<p class="ssIntro">play on your phone and PC with the same save. make a code here, then type it on your other device. no login needed.</p>'
          + '<button type="button" class="ssBtn ssPrimary" data-ss="create"' + (busy ? ' disabled' : '') + '>✨ Create sync code</button>'
          + '<div class="ssLinkRow"><input type="text" class="ssInput" data-ss-input maxlength="12" placeholder="XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="sync code">'
          + '<button type="button" class="ssBtn" data-ss="link"' + (busy ? ' disabled' : '') + '>Link &amp; load</button></div>'
          + (st.msg ? '<p class="ssStatus' + (st.status === 'error' ? ' ssErr' : '') + '">' + esc(st.msg) + '</p>' : '')
          + '<p class="ssNote">linking loads the cloud save onto this device (your current save is backed up first).</p>';
      } else {
        let status = st.msg;
        if (!status) status = st.status === 'conflict' ? 'this device and the cloud both changed' : st.status === 'newer' ? 'newer cloud save available' : 'synced ' + ago(st.lastSync);
        const conflict = st.status === 'conflict' || st.status === 'newer';
        sec.innerHTML = '<div class="ssCodeRow"><span class="ssCodeLabel">your code</span><b class="ssCode" data-ss-code>' + esc(st.code) + '</b>'
          + '<button type="button" class="ssBtn ssSmall" data-ss="copy">Copy</button></div>'
          + '<p class="ssStatus' + (st.status === 'error' ? ' ssErr' : conflict ? ' ssWarn' : '') + '"><i class="ssDot ss-' + st.status + '"></i>' + esc(status) + '</p>'
          + (st.status === 'conflict' ? '<div class="ssBtns"><button type="button" class="ssBtn ssPrimary" data-ss="pull">☁️ Load cloud save</button><button type="button" class="ssBtn" data-ss="keep">Keep this device</button></div>' : '')
          + '<div class="ssBtns"><button type="button" class="ssBtn" data-ss="push"' + (busy || st.cloudNewer ? ' disabled' : '') + '>🔄 Sync now</button>'
          + '<button type="button" class="ssBtn' + (st.status === 'newer' ? ' ssPrimary' : '') + '" data-ss="pull"' + (busy ? ' disabled' : '') + '>⬇️ Pull cloud</button>'
          + '<button type="button" class="ssBtn ssDanger" data-ss="unlink">Unlink</button></div>'
          + '<p class="ssNote">auto-syncs every ~20 s and when you leave. type this code on another device to share this save.</p>';
      }
    };
    const typed = () => sec.querySelector('[data-ss-input]')?.value || '';
    sec.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-ss]'); if (!b) return;
      e.preventDefault(); b.blur();
      const a = b.dataset.ss;
      if (a === 'create') { const v = typed(); await createCode(); if (!S.code && v) { const i = sec.querySelector('[data-ss-input]'); if (i) i.value = v; } }
      else if (a === 'link') await linkAndLoad(typed());
      else if (a === 'push') await pushNow();
      else if (a === 'pull') await pullCloud();
      else if (a === 'keep') await keepLocal();
      else if (a === 'unlink') unlink();
      else if (a === 'copy') {
        try { await navigator.clipboard.writeText(S.code); b.textContent = 'Copied!'; }
        catch { const r = document.createRange(); r.selectNodeContents(sec.querySelector('[data-ss-code]')); getSelection().removeAllRanges(); getSelection().addRange(r); b.textContent = 'select + copy'; }
        setTimeout(() => { b.textContent = 'Copy'; }, 1600);
      }
    });
    sec.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-ss-input]')) { e.preventDefault(); linkAndLoad(typed()); } });
    sec.addEventListener('input', (e) => { const i = e.target; if (!i.matches('[data-ss-input]')) return; const raw = i.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); i.value = raw.length > 4 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw; });
    onSyncChange(paint);
    setInterval(() => { if (!panel.hidden && S.code && S.status === 'ok') paint(); }, 30000);
    paint();
  };
  const panel = document.querySelector('#ui .settings');
  if (panel) return build(panel);
  const mo = new MutationObserver(() => { const p = document.querySelector('#ui .settings'); if (p) { mo.disconnect(); build(p); } });
  mo.observe(document.getElementById('ui') || document.body, { childList: true, subtree: true });
}
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

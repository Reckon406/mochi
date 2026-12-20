// ☁️ Save Sync for Mochi's World: cross-device personal saves (skills, quests, badges, gear, settings…).
// Stored in the mochi-brain Durable Object under 'sync:<CODE>' as { data, updatedAt, createdAt }.
// No logins: whoever holds the 8-char code can read/write that slot. Free tier only (DO storage).

export const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars, no 0/O/1/I confusion
export const SYNC_PREFIX = 'sync:';
export const SYNC_MAX_BYTES = 64 * 1024; // serialized snapshot cap
export const SYNC_MAX_KEYS = 400;
export const SYNC_MAX_KEY_LEN = 200;
export const SYNC_MAX_SLOTS = 5000; // total slots cap (storage safety)
export const SYNC_STALE_MS = 365 * 24 * 3600e3; // slots untouched for a year are pruned

// random code, rejection-sampled so every alphabet char is equally likely
export function generateSyncCode(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let out = '';
  while (out.length < 8) {
    const bytes = rand(16);
    for (const b of bytes) { if (b >= 256 - (256 % SYNC_ALPHABET.length)) continue; out += SYNC_ALPHABET[b % SYNC_ALPHABET.length]; if (out.length === 8) break; }
  }
  return out.slice(0, 4) + '-' + out.slice(4);
}

// accept 'abcd efgh', 'abcdefgh', 'ABCD-EFGH'… → 'ABCD-EFGH', or null if not a valid code
export function normalizeSyncCode(raw) {
  if (typeof raw !== 'string') return null;
  let s;
  try { s = decodeURIComponent(raw); } catch { s = raw; }
  s = s.toUpperCase().replace(/[\s\-_]/g, '');
  if (s.length !== 8) return null;
  for (const ch of s) if (!SYNC_ALPHABET.includes(ch)) return null;
  return s.slice(0, 4) + '-' + s.slice(4);
}

const isPlainObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o) && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);

// body: { data: { key: string, … } }. Returns { ok, status, error?, data?, bytes? }
export function validateSnapshot(body) {
  if (!isPlainObj(body)) return { ok: false, status: 400, error: 'bad body' };
  const data = body.data === undefined ? {} : body.data; // create with no body = empty save
  if (!isPlainObj(data)) return { ok: false, status: 400, error: 'data must be an object of key/value strings' };
  const keys = Object.keys(data);
  if (keys.length > SYNC_MAX_KEYS) return { ok: false, status: 400, error: 'too many keys' };
  const out = {};
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false, status: 400, error: 'bad key' };
    if (k.length > SYNC_MAX_KEY_LEN) return { ok: false, status: 400, error: 'key too long' };
    if (typeof data[k] !== 'string') return { ok: false, status: 400, error: 'values must be strings' };
    out[k] = data[k];
  }
  const bytes = new TextEncoder().encode(JSON.stringify(out)).length;
  if (bytes > SYNC_MAX_BYTES) return { ok: false, status: 413, error: 'save too big (max 64 KB)', bytes };
  return { ok: true, data: out, bytes };
}

export async function countSyncSlots(storage) {
  if (typeof storage.list !== 'function') return 0;
  const m = await storage.list({ prefix: SYNC_PREFIX });
  return m instanceof Map ? m.size : Object.keys(m || {}).length;
}

// prune slots untouched for SYNC_STALE_MS (runs on create)
async function pruneStale(storage) {
  if (typeof storage.list !== 'function') return;
  const m = await storage.list({ prefix: SYNC_PREFIX });
  const entries = m instanceof Map ? [...m.entries()] : Object.entries(m || {});
  const cut = Date.now() - SYNC_STALE_MS;
  for (const [k, v] of entries) if (!v || !(v.updatedAt > cut)) await storage.delete(k);
}

export async function syncCreate(storage, body) {
  const v = validateSnapshot(body ?? {});
  if (!v.ok) return v;
  let slots = await countSyncSlots(storage);
  if (slots >= SYNC_MAX_SLOTS) { await pruneStale(storage); slots = await countSyncSlots(storage); if (slots >= SYNC_MAX_SLOTS) return { ok: false, status: 507, error: 'sync storage full' }; }
  let code = null;
  for (let i = 0; i < 10 && !code; i++) { const c = generateSyncCode(); if (!(await storage.get(SYNC_PREFIX + c))) code = c; }
  if (!code) return { ok: false, status: 503, error: 'could not make a code, try again' };
  const now = Date.now();
  await storage.put(SYNC_PREFIX + code, { data: v.data, updatedAt: now, createdAt: now });
  return { ok: true, status: 200, code, updatedAt: now };
}

export async function syncGet(storage, rawCode) {
  const code = normalizeSyncCode(rawCode);
  if (!code) return { ok: false, status: 400, error: 'bad sync code' };
  const rec = await storage.get(SYNC_PREFIX + code);
  if (!rec) return { ok: false, status: 404, error: 'not found' };
  return { ok: true, status: 200, code, updatedAt: rec.updatedAt, data: rec.data || {} };
}

export async function syncPut(storage, rawCode, body) {
  const code = normalizeSyncCode(rawCode);
  if (!code) return { ok: false, status: 400, error: 'bad sync code' };
  const v = validateSnapshot(body);
  if (!v.ok) return v;
  const rec = await storage.get(SYNC_PREFIX + code);
  if (!rec) return { ok: false, status: 404, error: 'not found' };
  const now = Math.max(Date.now(), (rec.updatedAt || 0) + 1);
  await storage.put(SYNC_PREFIX + code, { ...rec, data: v.data, updatedAt: now });
  return { ok: true, status: 200, code, updatedAt: now };
}

// store.js — watchlist + settings persisted in localStorage
// -------------------------------------------------------------
// Watchlist entry shape:
//   { code, name, units, invested, pinned }
// Settings: { rangeDays }

const WATCH_KEY = 'navpb.watchlist';
const SETTINGS_KEY = 'navpb.settings';

export const MAX_PINNED = 6;
export const DEFAULT_RANGE = 30;

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore quota */ }
}

// --- state (loaded once, first-run safe) ---
let watchlist = normalize(load(WATCH_KEY, []));
let settings  = { rangeDays: DEFAULT_RANGE, ...load(SETTINGS_KEY, {}) };

function normalize(list) {
  if (!Array.isArray(list)) return [];
  return list.map(e => ({
    code: String(e.code),
    name: e.name || `Scheme ${e.code}`,
    units: Number(e.units) || 0,
    invested: Number(e.invested) || 0,
    pinned: !!e.pinned,
  }));
}

// ---------------- Watchlist ----------------
export function getWatchlist() { return watchlist; }
export function getEntry(code) { return watchlist.find(e => e.code === String(code)); }
export function has(code) { return watchlist.some(e => e.code === String(code)); }

export function addFund({ code, name }) {
  code = String(code);
  if (has(code)) return getEntry(code);
  const entry = { code, name, units: 0, invested: 0, pinned: false };
  watchlist.push(entry);
  save(WATCH_KEY, watchlist);
  return entry;
}

export function removeFund(code) {
  watchlist = watchlist.filter(e => e.code !== String(code));
  save(WATCH_KEY, watchlist);
}

export function updateFund(code, patch) {
  const e = getEntry(code);
  if (!e) return;
  Object.assign(e, patch);
  save(WATCH_KEY, watchlist);
}

export function pinnedCount() { return watchlist.filter(e => e.pinned).length; }
export function getPinned() { return watchlist.filter(e => e.pinned); }

/**
 * Toggle pin. Returns { ok, reason }.
 * Blocks pinning a 7th fund.
 */
export function togglePin(code) {
  const e = getEntry(code);
  if (!e) return { ok: false, reason: 'not-found' };
  if (!e.pinned && pinnedCount() >= MAX_PINNED) {
    return { ok: false, reason: 'limit' };
  }
  e.pinned = !e.pinned;
  save(WATCH_KEY, watchlist);
  return { ok: true, pinned: e.pinned };
}

// ---------------- Settings ----------------
export function getRange() { return settings.rangeDays; }
export function setRange(days) {
  settings.rangeDays = days;
  save(SETTINGS_KEY, settings);
}

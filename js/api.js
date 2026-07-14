// api.js — mfapi.in access with local caching
// -------------------------------------------------------------
// Scheme list is large (~30k entries) so it is cached in
// localStorage and only refreshed every few days. Per-fund NAV
// history is cached for the current day (skipped on "Refresh all").

const BASE = 'https://api.mfapi.in/mf';

const SCHEMES_KEY   = 'navpb.schemes';
const NAV_KEY       = code => `navpb.nav.${code}`;
const SCHEMES_TTL   = 3 * 24 * 60 * 60 * 1000; // 3 days
const NAV_TTL       = 12 * 60 * 60 * 1000;     // 12 hours

// in-memory copy of the scheme list for fast client-side search
let schemesMem = null;

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}
function writeJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch { return false; } // quota exceeded → fall back to memory only
}

async function fetchJSON(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Full scheme list [{schemeCode, schemeName}, ...].
 * @param {boolean} force  bypass cache
 */
export async function getSchemeList(force = false) {
  if (schemesMem && !force) return schemesMem;

  const cached = readJSON(SCHEMES_KEY);
  const fresh = cached && (Date.now() - cached.fetchedAt) < SCHEMES_TTL;
  if (cached && fresh && !force) {
    schemesMem = cached.list;
    return schemesMem;
  }

  try {
    const list = await fetchJSON(BASE);
    // normalise to compact shape and pre-lowercase name for search
    const compact = list.map(s => ({
      code: String(s.schemeCode),
      name: s.schemeName,
      _s: (s.schemeName + ' ' + s.schemeCode).toLowerCase(),
    }));
    schemesMem = compact;
    writeJSON(SCHEMES_KEY, { fetchedAt: Date.now(), list: compact });
    return compact;
  } catch (err) {
    // If the network fails but we have a stale cache, use it anyway.
    if (cached) { schemesMem = cached.list; return schemesMem; }
    throw err;
  }
}

/**
 * NAV history for one scheme.
 * @returns {{meta, data:[{date,nav}], code}}
 */
export async function getNav(code, force = false) {
  const key = NAV_KEY(code);
  const cached = readJSON(key);
  const fresh = cached && (Date.now() - cached.fetchedAt) < NAV_TTL;
  if (cached && fresh && !force) return cached.payload;

  try {
    const json = await fetchJSON(`${BASE}/${code}`);
    if (!json || !Array.isArray(json.data)) throw new Error('Malformed response');
    const payload = { meta: json.meta, data: json.data, code: String(code) };
    writeJSON(key, { fetchedAt: Date.now(), payload });
    return payload;
  } catch (err) {
    if (cached) return cached.payload; // serve stale rather than break
    throw err;
  }
}

// Meta about the cached scheme list (for a possible "last synced" note)
export function schemesCacheInfo() {
  const cached = readJSON(SCHEMES_KEY);
  return cached ? { fetchedAt: cached.fetchedAt, count: cached.list.length } : null;
}

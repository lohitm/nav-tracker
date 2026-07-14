// app.js — view controller & rendering
// -------------------------------------------------------------
import * as api from './api.js';
import * as store from './store.js';
import { sparkline } from './chart.js';

// ---------- small DOM helpers ----------
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, attrs = {}, html) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('data-')) n.setAttribute(k, v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  if (html != null) n.innerHTML = html;
  return n;
};
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 2) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// ---------- NAV data helpers ----------
// mfapi: data[] newest first, date "dd-mm-yyyy", nav string
function parsePoint(p) { return { date: p.date, nav: parseFloat(p.nav) }; }

// chronological (old→new), dropping unparsable/zero navs
function chrono(data) {
  return data.map(parsePoint).filter(p => Number.isFinite(p.nav) && p.nav > 0).reverse();
}

function dayChange(data) {
  const valid = data.map(parsePoint).filter(p => Number.isFinite(p.nav) && p.nav > 0);
  const latest = valid[0];
  const prev = valid[1];
  if (!latest) return null;
  const abs = prev ? latest.nav - prev.nav : 0;
  const pct = prev && prev.nav ? (abs / prev.nav) * 100 : 0;
  return { nav: latest.nav, date: latest.date, abs, pct, dir: abs > 0 ? 1 : abs < 0 ? -1 : 0 };
}

function sliceRange(points, days) {
  return points.length > days ? points.slice(points.length - days) : points;
}

// per-session cache of fetched NAV payloads (keyed by code)
const navCache = new Map();
async function loadNav(code, force = false) {
  if (!force && navCache.has(code)) return navCache.get(code);
  const payload = await api.getNav(code, force);
  navCache.set(code, payload);
  return payload;
}

// =============================================================
//  View switching
// =============================================================
const views = { dashboard: $('#view-dashboard'), passbook: $('#view-passbook') };
let currentView = 'dashboard';

function switchView(name) {
  if (!views[name]) return;
  currentView = name;
  for (const [k, node] of Object.entries(views)) node.hidden = k !== name;
  $$('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.view === name ? 'page' : 'false'));
  if (name === 'dashboard') renderDashboard();
  else renderPassbook();
}

document.addEventListener('click', e => {
  const trigger = e.target.closest('[data-view]');
  if (trigger) { switchView(trigger.dataset.view); }
});

// =============================================================
//  DASHBOARD
// =============================================================
const grid = $('#dashboard-grid');
const dashEmpty = $('#dashboard-empty');

function stampHTML(chg) {
  const dir = chg ? chg.dir : 0;
  const cls = dir > 0 ? 'up' : dir < 0 ? 'down' : 'flat';
  const arrow = dir > 0 ? '▲' : dir < 0 ? '▼' : '–';
  const pct = chg ? `${chg.pct >= 0 ? '+' : ''}${chg.pct.toFixed(2)}%` : '—';
  const abs = chg ? `${chg.abs >= 0 ? '+' : ''}${chg.abs.toFixed(4)}` : '';
  return `<div class="stamp ${cls}" role="img" aria-label="Day change ${pct}">
    <span class="stamp-arrow" aria-hidden="true">${arrow}</span>
    <span class="stamp-pct">${pct}</span>
    <span class="stamp-abs">${abs}</span>
  </div>`;
}

function renderDashboard() {
  const pinned = store.getPinned();
  dashEmpty.hidden = pinned.length > 0;
  grid.hidden = pinned.length === 0;
  grid.innerHTML = '';
  if (!pinned.length) return;

  syncRangeControls();

  for (const entry of pinned) {
    const card = el('article', { class: 'fund-card', 'data-code': entry.code });
    card.innerHTML = `
      <div>
        <p class="card-name">${esc(entry.name)}</p>
        <span class="card-code mono">Code ${esc(entry.code)}</span>
      </div>
      <div class="card-body"><div class="skeleton" style="height:96px">loading</div></div>`;
    grid.appendChild(card);
    fillCard(card, entry);
  }
}

async function fillCard(card, entry) {
  const body = $('.card-body', card);
  try {
    const payload = await loadNav(entry.code);
    const points = chrono(payload.data);
    const chg = dayChange(payload.data);
    const days = store.getRange();
    const sliced = sliceRange(points, days);
    const gain = chg ? (chg.dir > 0 ? true : chg.dir < 0 ? false : undefined) : undefined;

    body.innerHTML = `
      <div class="card-figures">
        <div class="card-nav-block">
          <span class="card-nav-label">Latest NAV</span>
          <span class="card-nav">₹${chg ? fmt(chg.nav, 4) : '—'}</span>
          <span class="card-nav-date mono">${chg ? esc(chg.date) : ''}</span>
        </div>
        ${stampHTML(chg)}
      </div>
      <div class="card-chart">${sparkline(sliced, { width: 300, height: 56, gain })}</div>`;
  } catch (err) {
    body.innerHTML = `<div class="card-error">
      <span>Couldn't load NAV.</span>
      <button class="retry-btn" type="button">Retry</button>
    </div>`;
    $('.retry-btn', body).addEventListener('click', () => {
      body.innerHTML = `<div class="skeleton" style="height:96px">loading</div>`;
      navCache.delete(entry.code);
      fillCard(card, entry);
    });
  }
}

// ---------- range control ----------
const rangeInput = $('#range-days');
const rangeChips = $$('#range-chips .chip');

function syncRangeControls() {
  const days = store.getRange();
  rangeInput.value = days;
  rangeChips.forEach(c => c.setAttribute('aria-pressed', String(Number(c.dataset.days) === days)));
}

function applyRange(days) {
  days = Math.max(2, Math.min(3650, Math.round(days) || store.getRange()));
  store.setRange(days);
  syncRangeControls();
  // re-render only the charts of existing cards (data already cached)
  $$('.fund-card', grid).forEach(card => {
    const entry = store.getEntry(card.dataset.code);
    if (entry) fillCard(card, entry);
  });
}

rangeChips.forEach(c => c.addEventListener('click', () => applyRange(Number(c.dataset.days))));
let rangeTimer;
rangeInput.addEventListener('input', () => {
  clearTimeout(rangeTimer);
  rangeTimer = setTimeout(() => applyRange(Number(rangeInput.value)), 350);
});

// =============================================================
//  PASSBOOK — search
// =============================================================
const searchInput  = $('#search-input');
const searchResults = $('#search-results');
const searchStatus = $('#search-status');
let schemesReady = false;

async function ensureSchemes() {
  if (schemesReady) return true;
  searchStatus.textContent = 'Loading fund list…';
  try {
    await api.getSchemeList();
    schemesReady = true;
    const info = api.schemesCacheInfo();
    searchStatus.textContent = info ? `${info.count.toLocaleString('en-IN')} schemes available.` : '';
    return true;
  } catch {
    searchStatus.innerHTML = `Couldn't load the fund list. <button class="retry-btn" type="button" id="schemes-retry">Retry</button>`;
    $('#schemes-retry')?.addEventListener('click', () => { searchStatus.textContent = ''; ensureSchemes().then(runSearch); });
    return false;
  }
}

let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 220); // debounce
});
searchInput.addEventListener('focus', ensureSchemes);

async function runSearch() {
  const q = searchInput.value.trim().toLowerCase();
  if (q.length < 2) {
    searchResults.hidden = true; searchResults.innerHTML = '';
    if (schemesReady) searchStatus.textContent = 'Type at least 2 characters to search.';
    return;
  }
  if (!(await ensureSchemes())) return;

  const list = await api.getSchemeList();
  const terms = q.split(/\s+/);
  const matches = [];
  for (const s of list) {
    if (terms.every(t => s._s.includes(t))) {
      matches.push(s);
      if (matches.length >= 40) break;
    }
  }

  searchStatus.textContent = matches.length
    ? `Showing ${matches.length}${matches.length >= 40 ? '+' : ''} match${matches.length === 1 ? '' : 'es'}.`
    : 'No matching funds.';

  searchResults.innerHTML = '';
  for (const m of matches) {
    const added = store.has(m.code);
    const li = el('li', { class: 'search-item', role: 'option' });
    li.innerHTML = `
      <span>
        <span class="search-item-name">${esc(m.name)}</span><br>
        <span class="search-item-code mono">Code ${esc(m.code)}</span>
      </span>
      <button class="search-add" type="button" ${added ? 'disabled' : ''}>${added ? 'Added ✓' : '+ Add'}</button>`;
    $('.search-add', li).addEventListener('click', () => {
      store.addFund({ code: m.code, name: m.name });
      $('.search-add', li).textContent = 'Added ✓';
      $('.search-add', li).disabled = true;
      toast(`Added "${m.name}"`);
      renderWatchlist();
    });
    searchResults.appendChild(li);
  }
  searchResults.hidden = matches.length === 0;
}

// hide results when clicking away
document.addEventListener('click', e => {
  if (!e.target.closest('.search-wrap')) searchResults.hidden = true;
});

// =============================================================
//  PASSBOOK — watchlist ledger
// =============================================================
const tbody = $('#watchlist-body');
const tfoot = $('#watchlist-foot');
const pbEmpty = $('#passbook-empty');
const wlWrap = $('#watchlist-wrap');

// live computed metrics per row, gathered for totals
const rowMetrics = new Map(); // code -> {invested, value}

function renderPassbook() {
  ensureSchemes();
  renderWatchlist();
}

function renderWatchlist() {
  const list = store.getWatchlist();
  pbEmpty.hidden = list.length > 0;
  wlWrap.hidden = list.length === 0;
  tbody.innerHTML = '';
  tfoot.innerHTML = '';
  rowMetrics.clear();
  if (!list.length) return;

  for (const entry of list) {
    const tr = el('tr', { class: 'wl-row', 'data-code': entry.code });
    tr.innerHTML = rowSkeleton(entry);
    tbody.appendChild(tr);
    wireRow(tr, entry);
    fillRow(tr, entry);
  }
  renderTotals();
}

function rowSkeleton(entry) {
  const pinned = entry.pinned;
  return `
    <td class="col-pin">
      <button class="pin-btn ${pinned ? 'pinned' : ''}" type="button" title="${pinned ? 'Unpin from dashboard' : 'Pin to dashboard'}"
        aria-pressed="${pinned}" aria-label="${pinned ? 'Unpin' : 'Pin'} ${esc(entry.name)}">${pinned ? '★' : '☆'}</button>
      <span class="pin-warn" hidden></span>
    </td>
    <td>
      <div class="fund-cell">
        <span class="name">${esc(entry.name)}</span>
        <span class="code mono">Code ${esc(entry.code)}</span>
      </div>
    </td>
    <td class="nav-cell"><span class="skeleton">0000</span></td>
    <td class="chg-cell flat">—</td>
    <td class="col-num"><input class="num-input units" type="number" min="0" step="any" inputmode="decimal"
        placeholder="0" aria-label="Units held for ${esc(entry.name)}" value="${entry.units || ''}"></td>
    <td class="col-num"><input class="num-input invested" type="number" min="0" step="any" inputmode="decimal"
        placeholder="0" aria-label="Amount invested in ${esc(entry.name)}" value="${entry.invested || ''}"></td>
    <td class="val-cell muted">—</td>
    <td class="gl-cell muted">—</td>
    <td class="col-act">
      <button class="icon-btn chart-toggle" type="button" title="Toggle chart" aria-expanded="false" aria-label="Toggle chart for ${esc(entry.name)}">📈</button>
      <button class="icon-btn danger remove" type="button" title="Remove" aria-label="Remove ${esc(entry.name)}">🗑</button>
    </td>`;
}

function wireRow(tr, entry) {
  const code = entry.code;

  // pin toggle
  $('.pin-btn', tr).addEventListener('click', () => {
    const warn = $('.pin-warn', tr);
    const res = store.togglePin(code);
    if (!res.ok && res.reason === 'limit') {
      warn.hidden = false;
      warn.textContent = `Max ${store.MAX_PINNED} pinned. Unpin one first.`;
      setTimeout(() => { warn.hidden = true; }, 3500);
      return;
    }
    warn.hidden = true;
    const btn = $('.pin-btn', tr);
    btn.classList.toggle('pinned', res.pinned);
    btn.textContent = res.pinned ? '★' : '☆';
    btn.setAttribute('aria-pressed', String(res.pinned));
    btn.title = res.pinned ? 'Unpin from dashboard' : 'Pin to dashboard';
  });

  // editable units / invested
  const unitsEl = $('.units', tr);
  const invEl = $('.invested', tr);
  const recalc = () => {
    store.updateFund(code, { units: Number(unitsEl.value) || 0, invested: Number(invEl.value) || 0 });
    computeRow(tr, entry);
    renderTotals();
  };
  unitsEl.addEventListener('input', recalc);
  invEl.addEventListener('input', recalc);

  // remove
  $('.remove', tr).addEventListener('click', () => {
    if (!confirm(`Remove "${entry.name}" from your ledger?`)) return;
    store.removeFund(code);
    toast(`Removed "${entry.name}"`);
    renderWatchlist();
    if (currentView === 'dashboard') renderDashboard();
  });

  // chart toggle
  $('.chart-toggle', tr).addEventListener('click', () => toggleRowChart(tr, entry));
}

async function fillRow(tr, entry) {
  const navCell = $('.nav-cell', tr);
  const chgCell = $('.chg-cell', tr);
  try {
    const payload = await loadNav(entry.code);
    const chg = dayChange(payload.data);
    tr._chg = chg; // stash latest nav for computeRow

    if (chg) {
      navCell.innerHTML = `₹${fmt(chg.nav, 4)}<span class="date mono">${esc(chg.date)}</span>`;
      const dirCls = chg.dir > 0 ? 'up' : chg.dir < 0 ? 'down' : 'flat';
      const arrow = chg.dir > 0 ? '▲' : chg.dir < 0 ? '▼' : '–';
      chgCell.className = `chg-cell ${dirCls}`;
      chgCell.innerHTML = `<span class="arrow" aria-hidden="true">${arrow}</span>${chg.pct >= 0 ? '+' : ''}${chg.pct.toFixed(2)}%`;
    } else {
      navCell.textContent = '—';
    }
    computeRow(tr, entry);
    renderTotals();
  } catch {
    navCell.innerHTML = `<span class="row-error-msg">error <button class="retry-btn" type="button">retry</button></span>`;
    $('.retry-btn', navCell)?.addEventListener('click', () => {
      navCell.innerHTML = `<span class="skeleton">0000</span>`;
      navCache.delete(entry.code);
      fillRow(tr, entry);
    });
  }
}

function computeRow(tr, entry) {
  const chg = tr._chg;
  const valCell = $('.val-cell', tr);
  const glCell = $('.gl-cell', tr);
  const units = Number($('.units', tr).value) || 0;
  const invested = Number($('.invested', tr).value) || 0;

  if (!chg || !units) {
    valCell.textContent = '—'; valCell.className = 'val-cell muted';
    glCell.textContent = '—'; glCell.className = 'gl-cell muted';
    rowMetrics.delete(entry.code);
    return;
  }
  const value = units * chg.nav;
  valCell.textContent = `₹${fmt(value)}`;
  valCell.className = 'val-cell';

  if (invested > 0) {
    const gl = value - invested;
    const glPct = (gl / invested) * 100;
    const up = gl >= 0;
    glCell.className = `gl-cell ${up ? 'up' : 'down'}`;
    glCell.innerHTML = `${up ? '+' : '−'}₹${fmt(Math.abs(gl))}<span class="pct">${up ? '+' : ''}${glPct.toFixed(2)}%</span>`;
    rowMetrics.set(entry.code, { invested, value });
  } else {
    glCell.textContent = '—'; glCell.className = 'gl-cell muted';
    rowMetrics.delete(entry.code);
  }
}

function renderTotals() {
  let invested = 0, value = 0, count = 0;
  for (const m of rowMetrics.values()) { invested += m.invested; value += m.value; count++; }

  if (!count) { tfoot.innerHTML = ''; return; }
  const gl = value - invested;
  const glPct = invested ? (gl / invested) * 100 : 0;
  const up = gl >= 0;
  tfoot.innerHTML = `
    <tr>
      <td></td>
      <td class="foot-label">Totals <span class="muted" style="font-weight:400;font-size:12px">(${count} fund${count === 1 ? '' : 's'})</span></td>
      <td></td><td></td><td></td>
      <td class="foot-num">₹${fmt(invested)}</td>
      <td class="foot-num">₹${fmt(value)}</td>
      <td class="foot-num ${up ? 'up' : 'down'}">${up ? '+' : '−'}₹${fmt(Math.abs(gl))}<span class="pct">${up ? '+' : ''}${glPct.toFixed(2)}%</span></td>
      <td></td>
    </tr>`;
}

// ---------- expandable per-row chart ----------
async function toggleRowChart(tr, entry) {
  const btn = $('.chart-toggle', tr);
  const existing = tr.nextElementSibling;
  if (existing && existing.classList.contains('chart-row')) {
    existing.remove();
    btn.setAttribute('aria-expanded', 'false');
    return;
  }
  btn.setAttribute('aria-expanded', 'true');
  const chartRow = el('tr', { class: 'chart-row' });
  chartRow.innerHTML = `<td colspan="9"><div class="chart-panel"><div class="skeleton" style="height:90px">loading chart</div></div></td>`;
  tr.after(chartRow);
  const panel = $('.chart-panel', chartRow);
  try {
    const payload = await loadNav(entry.code);
    const points = chrono(payload.data);
    const sliced = sliceRange(points, store.getRange());
    const chg = dayChange(payload.data);
    const gain = chg ? (chg.dir > 0 ? true : chg.dir < 0 ? false : undefined) : undefined;
    panel.innerHTML = `${sparkline(sliced, { width: 520, height: 90, gain })}
      <p class="chart-caption">Last ${sliced.length} trading days · ${esc(sliced[0]?.date || '')} → ${esc(sliced[sliced.length-1]?.date || '')}</p>`;
  } catch {
    panel.innerHTML = `<div class="card-error"><span>Couldn't load chart.</span></div>`;
  }
}

// =============================================================
//  Refresh all
// =============================================================
const refreshBtn = $('#refresh-all');
refreshBtn.addEventListener('click', async () => {
  const list = store.getWatchlist();
  if (!list.length) { toast('Nothing to refresh.'); return; }
  refreshBtn.setAttribute('aria-busy', 'true');
  $('.btn-ic', refreshBtn).classList.add('spin');
  let ok = 0, fail = 0;
  await Promise.all(list.map(async e => {
    try { const p = await api.getNav(e.code, true); navCache.set(e.code, p); ok++; }
    catch { fail++; }
  }));
  $('.btn-ic', refreshBtn).classList.remove('spin');
  refreshBtn.removeAttribute('aria-busy');
  renderWatchlist();
  toast(`Refreshed ${ok} fund${ok === 1 ? '' : 's'}${fail ? `, ${fail} failed` : ''}.`);
});

// =============================================================
//  Boot
// =============================================================
switchView('dashboard');
// warm the scheme list cache in the background (non-blocking)
api.getSchemeList().catch(() => { /* surfaced when user searches */ });

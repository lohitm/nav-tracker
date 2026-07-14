# NAV Passbook

A single-page mutual-fund NAV tracker with a **bank passbook / ledger** aesthetic,
built with plain HTML/CSS/JS (ES modules — no build tooling). Data comes from the
free public [mfapi.in](https://www.mfapi.in) API, which mirrors AMFI's daily NAVs
for Indian mutual funds.

## Features

**Dashboard** (front page)
- Shows only your pinned funds (max 6).
- Each card: fund name, latest NAV, up/down stamp badge with % day change
  (green gain / red loss), and an SVG NAV sparkline.
- Global history range with quick chips (10D / 30D / 90D / 1Y) + a custom day input,
  applied to every card at once.
- Friendly empty state linking to the Passbook.

**Passbook** (ledger / management)
- Debounced client-side search over the cached scheme list (name or code).
- Add funds to the watchlist; each row shows NAV, NAV date, day change, and editable
  **units held** / **amount invested** that compute current value and gain/loss live.
- Star/pin toggle per row (blocks a 7th pin with an inline message).
- Expandable mini chart per row.
- Remove a fund; **Totals** row across funds with both units and invested filled in.
- **Refresh all** re-fetches latest NAVs.

**Persistence** — watchlist (codes, names, units, invested, pinned) and the dashboard
day-range live in `localStorage`; first run is handled gracefully.

**Resilience** — the ~30k-entry scheme list is cached for 3 days; per-fund NAV history
for 12h (bypassed by *Refresh all*). Failed fetches show an inline **Retry** rather than
breaking the page, and stale cache is served if the network is down.

## Run it locally

ES modules require a real HTTP origin (not `file://`), so serve the folder with any
static server:

```bash
cd nav-tracker

# Option A — Python (bundled on macOS)
python3 -m http.server 5173

# Option B — Node
npx serve .        # or:  npx http-server -p 5173
```

Then open <http://localhost:5173>.

That's it — no install step, no dependencies.

## File structure

```
nav-tracker/
├── index.html      # markup for both views
├── styles.css      # passbook/ledger theme (serif names, mono figures, leader lines, stamps)
├── js/
│   ├── api.js      # mfapi.in fetch + localStorage caching (schemes 3d, NAV 12h)
│   ├── store.js    # watchlist + settings state in localStorage
│   ├── chart.js    # dependency-free SVG sparkline
│   └── app.js      # view controller, rendering, search, ledger, totals
└── README.md
```

## Notes
- NAVs are end-of-day (AMFI publishes once per trading day); "day change" compares the
  latest NAV to the previous trading day's.
- Not investment advice.

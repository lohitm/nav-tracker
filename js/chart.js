// chart.js — tiny dependency-free SVG line/sparkline chart
// -------------------------------------------------------------

/**
 * Build an SVG sparkline from NAV points.
 * @param {Array<{date:string, nav:number}>} points  chronological (old→new)
 * @param {object} opts { width, height, gain }
 * @returns {string} SVG markup
 */
export function sparkline(points, opts = {}) {
  const w = opts.width ?? 300;
  const h = opts.height ?? 56;
  const pad = 4;
  const gain = opts.gain; // true=up, false=down, undefined=neutral

  if (!points || points.length < 2) {
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Not enough data">
      <text x="${w/2}" y="${h/2}" text-anchor="middle" fill="#8a8172" font-size="11" font-family="monospace">no chart data</text>
    </svg>`;
  }

  const navs = points.map(p => p.nav);
  const min = Math.min(...navs);
  const max = Math.max(...navs);
  const span = max - min || 1;
  const n = points.length;

  const x = i => pad + (i / (n - 1)) * (w - pad * 2);
  const y = v => h - pad - ((v - min) / span) * (h - pad * 2);

  let d = '';
  points.forEach((p, i) => { d += (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(p.nav).toFixed(1) + ' '; });

  // area path (line + down both sides)
  const area = d + `L${x(n-1).toFixed(1)} ${h-pad} L${x(0).toFixed(1)} ${h-pad} Z`;

  const color = gain === undefined ? '#5b544a' : gain ? '#1f7a3d' : '#a52828';
  const fill  = gain === undefined ? 'rgba(91,84,74,.10)' : gain ? 'rgba(31,122,61,.12)' : 'rgba(165,40,40,.12)';
  const uid = 'g' + Math.abs(hash(points[0].date + n + max)).toString(36);

  const first = points[0].nav, last = points[n-1].nav;
  const label = `NAV from ${points[0].date} to ${points[n-1].date}, ${first.toFixed(4)} to ${last.toFixed(4)}`;

  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${label}">
    <path d="${area}" fill="${fill}" stroke="none"/>
    <path d="${d.trim()}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <circle cx="${x(n-1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="2.6" fill="${color}"/>
    <!-- ${uid} -->
  </svg>`;
}

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
  return h;
}

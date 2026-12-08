// The track of the web app (drawings approved on 30/10/2026, docs/ruoli.md §8): a lane for each system, the health lane wider and last,
// the seven days around the lap. Monday starts on the line of the 400 m, at the end of the home straight, and the lap runs counter-clockwise.

// The colours of the systems are those of Dok (season/LoadChannel.kt, chosen by the user on 18/11/2026): bright ones, so what is written
// on them is dark. Soglia and Intenso are lighter tones of the green of the aerobic.
export const CHANNELS = {
  ala: ['Alattacido', '#F5F03C'], lat: ['Lattacido', '#E35DF5'], vo2: ['Intenso', '#D6FBCE'], sog: ['Soglia', '#99EE86'],
  aer: ['Aerobico', '#58D936'], for: ['Forza e salti', '#46FBFB'], tec: ['Tecnica', '#8C8C8C'],
};
export const HEALTH = '#E96B9A';

/**
 * The profile of a session (view version 6): Dok lays it out and publishes the numbers, here it is only drawn. Across, ten-thousandths
 * of the width; heights, hundredths. The runs are bars as high as their intensity over the low band of their recoveries, warm-up and
 * cool-down ramps, gym and technique columns with a brick a set, as wide as the set is heavy.
 */
export function drawProfile(p) {
  const W = 300, TOP = 16, H = 72, base = TOP + H, below = p.parts.some(q => q.k === 'runs' && q.rec) ? 30 : 16;
  const svg = el('svg', { viewBox: `0 0 ${W} ${base + below}`, class: 'profile', role: 'img', 'aria-label': `Profilo della seduta: ${p.min} minuti` });
  const X = v => v / 10000 * W, Y = l => base - l / 100 * H, colour = c => CHANNELS[c]?.[1] || '#7D8590';
  const words = (x, y, t, fill, size, anchor = 'middle') => el('text', { x, y, fill, 'font-size': size, 'text-anchor': anchor }, svg, t);
  p.ticks.forEach((t, i) => {
    el('line', { x1: X(t), y1: TOP, x2: X(t), y2: base, stroke: '#2A313B', 'stroke-width': 1 }, svg);
    el('line', { x1: X(t), y1: base, x2: X(t), y2: base + 3, stroke: '#5B6573', 'stroke-width': 1 }, svg);
    if (X(t) + 20 <= W) words(X(t) + 2, base + 13, `${i * 15}′`, '#8B939D', 9.5, 'start');
  });
  const rows = Math.max(p.rows || 4, 4), gap = 1.6, high = (H * 0.92 - (rows - 1) * gap) / rows;
  let free = 0, low = 0;
  const over = (q, t) => {
    const w = t.length * 5.6, x = Math.min(Math.max(X(q.x + q.w / 2), w / 2), W - w / 2);
    if (x - w / 2 >= free && (q.k === 'runs' || w <= X(q.w) + 28)) { words(x, 10, t, '#E4E7EB', 10.5); free = x + w / 2 + 4; }
  };
  for (const q of p.parts) {
    const x = X(q.x), w = X(q.w);
    if (q.k === 'warm') el('path', { d: `M${x} ${base} L${x} ${Y(14)} L${x + w} ${Y(38)} L${x + w} ${base} Z`, fill: '#8C8C8C', 'fill-opacity': 0.7 }, svg);
    else if (q.k === 'cool') el('path', { d: `M${x} ${base} L${x} ${Y(22)} L${x + w} ${Y(8)} L${x + w} ${base} Z`, fill: '#6B7480', 'fill-opacity': 0.7 }, svg);
    else if (q.k === 'steady') el('rect', { x, y: Y(q.l), width: w, height: base - Y(q.l), rx: 1.2, fill: colour(q.c) }, svg);
    else if (q.k === 'runs') {
      el('rect', { x, y: Y(9), width: w, height: base - Y(9), fill: colour(q.c), 'fill-opacity': 0.28 }, svg);
      for (const [bx, bw, l, c] of q.bars) el('rect', { x: X(bx), y: Y(l), width: X(bw), height: base - Y(l), rx: 1.2, fill: colour(c) }, svg);
      if (q.label) over(q, q.label);
      if (q.rec) {
        // the words of the recovery under their runs, unless they would run into those of the runs before
        const rw = q.rec.length * 4.8, rx = Math.min(Math.max(x + w / 2, rw / 2), W - rw / 2);
        if (rx - rw / 2 >= low) { words(rx, base + 25, q.rec, '#8B939D', 9.5); low = rx + rw / 2 + 3; }
      }
    } else if (q.k === 'cols') {
      for (const it of q.items) {
        const span = X(it.w), cw = Math.max(4, it.t ? span - 4 : Math.min(span - 4, 24)), cx = X(it.x) + (span - cw) / 2;
        it.s.forEach((level, i) => {
          const y = base - (i + 1) * (high + gap) + gap;
          if (q.c === 'tec' || level >= 3) el('rect', { x: cx, y, width: cw, height: high, rx: 1.2, fill: colour(q.c) }, svg);
          else if (level > 0) el('rect', { x: cx + cw * (1 - level / 3) / 2, y, width: cw * level / 3, height: high, rx: 1.2, fill: colour(q.c) }, svg);
          else el('rect', { x: cx + cw / 4, y: y + high * 0.36, width: cw / 2, height: Math.max(1.2, high * 0.28), rx: 1, fill: colour(q.c), 'fill-opacity': 0.75 }, svg);
        });
      }
      if (q.title) over(q, q.title);
    }
  }
  el('line', { x1: 0, y1: base, x2: W, y2: base, stroke: '#56606B', 'stroke-width': 1 }, svg);
  return svg;
}
/**
 * The results of an event over time (docs/ruoli.md §17, variant A chosen on 08/12/2026): a dot a race (hollow indoor, orange the best
 * mark), the best up to that day as steps, a dashed line a standard with its words. Better is up: for a time the lower values are on
 * top. Only drawn: the marks are the athlete's results, the standards those Dok publishes. [points] {t: ms, v, indoor, best},
 * [mins] {v, text, ok}, [low] true when lower is better, [tick] the words of a value on the axis.
 */
export function drawTrend({ points, mins, low, tick }) {
  const W = 326, H = 214, L = 42, R = 8, T = 16, B = 22, ink = '#1C2430';
  const vals = [...points.map(p => p.v), ...mins.map(m => m.v)];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.12 || Math.max(0.05, Math.abs(hi) * 0.02);
  lo -= pad; hi += pad;
  const t0 = Math.min(...points.map(p => p.t)), t1 = Math.max(...points.map(p => p.t)), span = Math.max(t1 - t0, 60 * 864e5);
  const a = t1 > t0 ? t0 - span * 0.05 : t0 - 30 * 864e5, b = t1 > t0 ? t0 + span * 1.05 : t0 + 30 * 864e5;
  const X = t => L + (t - a) / (b - a) * (W - L - R);
  const Y = v => T + (low ? v - lo : hi - v) / (hi - lo) * (H - T - B);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend-chart', role: 'img', 'aria-label': 'Le tue gare nel tempo e i minimi' });
  const nice = x => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }; // no 2.5: «5,425» would read 5,43
  const step = nice((hi - lo) / 4);
  for (let i = Math.ceil(lo / step); i * step <= hi; i++) {
    const v = i * step;
    el('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: '#2A313B' }, svg);
    el('text', { x: L - 4, y: Y(v) + 3.5, fill: '#8B939D', 'font-size': 10, 'text-anchor': 'end' }, svg, tick(v));
  }
  const y0 = new Date(a).getUTCFullYear(), y1 = new Date(b).getUTCFullYear();
  el('text', { x: L + 2, y: H - 6, fill: '#8B939D', 'font-size': 10 }, svg, String(new Date(t0).getUTCFullYear()));
  for (let y = y0 + 1; y <= y1; y++) {
    const x = X(Date.UTC(y, 0, 1));
    if (x < L + 30 || x > W - R - 10) continue;
    el('line', { x1: x, x2: x, y1: T, y2: H - B, stroke: '#2A313B', 'stroke-dasharray': '2 3' }, svg);
    el('text', { x: x + 2, y: H - 6, fill: '#8B939D', 'font-size': 10 }, svg, String(y));
  }
  // the standards: dashed lines; their words come after the dots, so that no dot covers them
  const tags = mins.map(m => ({ ...m, y: Y(m.v), c: m.ok ? '#69F0AE' : '#FFC36B' })).sort((p, q) => p.y - q.y);
  for (const m of tags) el('line', { x1: L, x2: W - R, y1: m.y, y2: m.y, stroke: m.c, 'stroke-width': 1.4, 'stroke-dasharray': '5 3', class: 'std-line' }, svg);
  // the best up to each day, as steps
  const sorted = [...points].sort((p, q) => p.t - q.t);
  let best = null, d = '';
  for (const p of sorted) {
    if (best == null) { d = `M${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`; best = p.v; }
    else if (low ? p.v < best : p.v > best) { d += `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}`; best = p.v; }
  }
  d += `H${(X(t1) + 6).toFixed(1)}`;
  el('path', { d, fill: 'none', stroke: '#FF9900', 'stroke-width': 1.6, opacity: 0.55 }, svg);
  for (const p of sorted.filter(p => !p.best).concat(sorted.filter(p => p.best))) {
    el('circle', { cx: X(p.t), cy: Y(p.v), r: p.best ? 5.5 : 4, fill: p.best ? '#FF9900' : p.indoor ? '#10141A' : '#C4CAD1',
      stroke: p.best ? '#FF9900' : '#C4CAD1', 'stroke-width': 1.6, class: p.best ? 'pb' : p.indoor ? 'in' : 'out' }, svg);
  }
  // on the left, where the first races (the slower ones) leave room; moved apart when two are too close
  let last = -Infinity;
  for (const m of tags) {
    const ty = Math.max(T - 4, m.y - 3, last + 11);
    last = ty;
    el('text', { x: L + 4, y: ty, fill: m.c, 'font-size': 9.5, 'paint-order': 'stroke', stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg, m.text);
  }
  return svg;
}

const DAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
const TRACK = '#3B2A28', LINE = '#F2EEE8', INFIELD = '#1E6B46', INK = '#10141A';
const NS = 'http://www.w3.org/2000/svg';

export function el(name, attrs = {}, parent = null, text = null) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

function shape(lanes, health) {
  const A = 150, R0 = 70, LW = 24, WIDE = health ? 42 : 0;
  const RI = R0 + lanes * LW, RO = RI + WIDE, W = 2 * (A + RO + 46), H = 2 * (RO + 46), CX = W / 2, CY = H / 2;
  const RREF = R0 + (RO - R0) / 2, PREF = 4 * A + 2 * Math.PI * RREF, START = 0.035, SPAN = (1 - START) / 7, T0 = 2 * A / PREF;
  const pt = (r, t) => {
    let s = (((t % 1) + 1) % 1) * PREF;
    if (s < 2 * A) return [CX - A + s, CY + r];
    s -= 2 * A;
    const c = Math.PI * RREF;
    if (s < c) { const q = s / RREF; return [CX + A + r * Math.sin(q), CY + r * Math.cos(q)]; }
    s -= c;
    if (s < 2 * A) return [CX + A - s, CY - r];
    s -= 2 * A;
    const q = s / RREF;
    return [CX - A - r * Math.sin(q), CY - r * Math.cos(q)];
  };
  const arc = (r, a, b, n = 48) => 'M' + Array.from({ length: n + 1 }, (_, i) => pt(r, a + (b - a) * i / n).map(v => v.toFixed(1)).join(' ')).join(' L');
  const band = (r0, r1, a, b, n = 48) => {
    const p = [];
    for (let i = 0; i <= n; i++) p.push(pt(r1, a + (b - a) * i / n));
    for (let i = 0; i <= n; i++) p.push(pt(r0, b - (b - a) * i / n));
    return 'M' + p.map(q => q.map(v => v.toFixed(1)).join(' ')).join(' L') + 'Z';
  };
  return { A, R0, LW, WIDE, RI, RO, W, H, CX, CY, START, SPAN, T0, pt, arc, band, day: d => T0 + d * SPAN };
}

export function face(parent, x, y, r, level) {
  const m = { 4: 0.62, 3: 0.30, 2: 0, 1: -0.42 }[level] ?? 0, w = r * 0.52, my = y + r * 0.34 - m * r * 0.25;
  el('circle', { cx: x, cy: y, r, fill: HEALTH }, parent);
  for (const e of [-1, 1]) el('circle', { cx: x + e * r * 0.36, cy: y - r * 0.22, r: r * 0.11, fill: INK }, parent);
  el('path', { d: `M${x - w} ${my} Q${x} ${my + m * r * 0.95} ${x + w} ${my}`, fill: 'none', stroke: INK, 'stroke-width': Math.max(1.6, r * 0.13), 'stroke-linecap': 'round' }, parent);
}

function segment(g, s, svg, key, k, d, state) {
  const p = s.band(s.R0 + s.LW * k + 3, s.R0 + s.LW * (k + 1) - 3, s.day(d) + 0.004, s.day(d + 1) - 0.004), c = CHANNELS[key][1];
  if (state === 'p') el('path', { d: p, fill: c, 'fill-opacity': 0.5 }, g);
  else if (state === 'x') el('path', { d: p, fill: INK, 'fill-opacity': 0.55, stroke: '#8B939D', 'stroke-width': 2 }, g);
  else if (state === 'm') el('path', { d: p, fill: `url(#st-${key})`, stroke: c, 'stroke-width': 2 }, g);
  else el('path', { d: p, fill: c }, g);
}

/**
 * [lanes] the keys of the systems shown, [days] seven: { lanes: {key: state}, mood, pain, ask, race, visit, away, label }, with state d done, p
 * planned, m changed, x not done. [today], [sel]: index of the day or null. [center]: two lines. [onDay]: the sector touched.
 */
export function drawTrack({ lanes, days, today, sel, center, health, onDay }) {
  const s = shape(lanes.length, health);
  const svg = el('svg', { viewBox: `0 0 ${s.W} ${s.H}`, class: 'track', role: 'group', 'aria-label': 'La settimana sulla pista' });
  const defs = el('defs', {}, svg);
  for (const key of lanes) {
    const p = el('pattern', { id: `st-${key}`, patternUnits: 'userSpaceOnUse', width: 9, height: 9, patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 9, height: 9, fill: TRACK }, p);
    el('rect', { width: 5, height: 9, fill: CHANNELS[key][1] }, p);
  }
  const ab = el('pattern', { id: 'away', patternUnits: 'userSpaceOnUse', width: 14, height: 14, patternTransform: 'rotate(45)' }, defs);
  el('rect', { width: 14, height: 14, fill: '#2A313B' }, ab);
  el('rect', { width: 7, height: 14, fill: '#5B6573' }, ab);

  el('path', { d: s.band(s.R0, s.RO, 0, 0.9999, 120), fill: TRACK }, svg);
  el('path', { d: s.arc(s.R0 - 1, 0, 0.9999, 120) + 'Z', fill: INFIELD, stroke: LINE, 'stroke-width': 2 }, svg);
  days.forEach((d, i) => { if (d.race) el('path', { d: s.band(s.R0, s.RO, s.day(i), s.day(i + 1)), fill: '#FF9900', 'fill-opacity': 0.3 }, svg); });
  if (sel != null) el('path', { d: s.band(s.R0, s.RO, s.day(sel), s.day(sel + 1)), fill: '#fff', 'fill-opacity': 0.22 }, svg);
  const rings = lanes.map((_, i) => s.R0 + s.LW * (i + 1));
  if (health) rings.push(s.RO);
  for (const r of rings) el('path', { d: s.arc(r, 0, 0.9999, 120) + 'Z', fill: 'none', stroke: LINE, 'stroke-opacity': 0.45, 'stroke-width': 1 }, svg);

  const mid = (s.RI + s.RO) / 2;
  days.forEach((d, i) => {
    lanes.forEach((key, k) => { if (d.lanes[key]) segment(svg, s, svg, key, k, i, d.lanes[key]); });
    const c = s.day(i) + s.SPAN / 2;
    if (health && d.mood) {
      const [x, y] = s.pt(mid, c);
      face(svg, x, y, s.WIDE / 2 - 3, d.mood);
      if (d.pain) { const [a, b] = s.pt(mid, c + s.SPAN * 0.3); el('text', { x: a, y: b + 7, 'text-anchor': 'middle', fill: '#fff', 'font-size': 22, 'font-weight': 700 }, svg, '+'); }
    } else if (health && d.ask) {
      const [x, y] = s.pt(mid, c);
      el('path', { d: s.band(s.RI + 3, s.RO - 3, s.day(i) + 0.004, s.day(i + 1) - 0.004), fill: 'none', stroke: '#fff', 'stroke-width': 2.5, 'stroke-dasharray': '7 5' }, svg);
      el('text', { x, y: y + 8, 'text-anchor': 'middle', fill: '#fff', 'font-size': 23, 'font-weight': 600 }, svg, '?');
    }
    if (d.away) el('path', { d: s.band(s.R0, s.RO, s.day(i), s.day(i + 1)), fill: 'url(#away)', 'fill-opacity': 0.92 }, svg);
    if (d.race) {
      const [x, y] = s.pt(s.R0 + 2.5 * s.LW, c);
      el('path', { transform: `translate(${x - 20} ${y - 26}) scale(1.9)`, d: 'M6 22V3h13l-3 4.5 3 4.5H6', fill: '#FF9900', stroke: '#FF9900', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    }
    if (d.visit) {
      const [x, y] = s.pt(s.RO - 14, c);
      el('circle', { cx: x, cy: y, r: 13, fill: '#fff' }, svg);
      el('text', { x, y: y + 8, 'text-anchor': 'middle', fill: INK, 'font-size': 22, 'font-weight': 700 }, svg, '+');
    }
  });
  for (let d = 0; d < 8; d++) {
    const [a, b] = s.pt(s.R0 - 1, s.day(d)), [c, e] = s.pt(s.RO + 1, s.day(d));
    el('line', { x1: a, y1: b, x2: c, y2: e, stroke: LINE, 'stroke-width': 1.5 }, svg);
  }
  if (sel != null) el('path', { d: s.band(s.R0, s.RO, s.day(sel), s.day(sel + 1)), fill: 'none', stroke: '#fff', 'stroke-width': 3.5 }, svg);
  const [a, b] = s.pt(s.R0 - 1, s.T0), [c, e] = s.pt(s.RO + 1, s.T0);
  el('line', { x1: a, y1: b, x2: c, y2: e, stroke: LINE, 'stroke-width': 3.5 }, svg);
  [...lanes.map((_, i) => s.R0 + s.LW * i + s.LW / 2), ...(health ? [mid] : [])].forEach((r, k) => {
    const [x, y] = s.pt(r, s.T0 - s.START / 2);
    el('text', { x, y: y + 6, 'text-anchor': 'middle', fill: LINE, 'font-size': 16, 'font-weight': 500 }, svg, k + 1);
  });
  days.forEach((d, i) => {
    const [x, y] = s.pt(s.RO + 22, s.day(i) + s.SPAN / 2);
    if (i === today) {
      el('circle', { cx: x, cy: y, r: 19, fill: '#FF9900' }, svg);
      el('text', { x, y: y + 8, 'text-anchor': 'middle', fill: '#2B1A00', 'font-size': 23, 'font-weight': 600 }, svg, DAYS[i]);
    } else el('text', { x, y: y + 8, 'text-anchor': 'middle', fill: i === sel ? '#fff' : '#D5DAE0', 'font-size': 23, 'font-weight': i === sel ? 600 : 400 }, svg, DAYS[i]);
  });
  el('text', { x: s.CX, y: s.CY - 10, 'text-anchor': 'middle', fill: '#fff', 'font-size': 23 }, svg, center[0]);
  el('text', { x: s.CX, y: s.CY + 28, 'text-anchor': 'middle', fill: '#fff', 'font-size': center[1].length > 16 ? 25 : 31, 'font-weight': 600 }, svg, center[1]);
  // the sector is what you touch, a lane would be too thin: the whole day, up to its letter
  days.forEach((d, i) => {
    const hit = el('path', { d: s.band(s.R0, s.RO + 44, s.day(i), s.day(i + 1)), fill: 'transparent', class: 'hit', role: 'button', tabindex: 0, 'aria-label': d.label }, svg);
    hit.addEventListener('click', () => onDay(i));
    hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDay(i); } });
  });
  return svg;
}

/** The week done, on Sunday: each lane fills with the sessions of that system. [share]: {key: [done, all]}. */
export function drawRings({ lanes, share, center, health, healthShare }) {
  const s = shape(lanes.length, health);
  const svg = el('svg', { viewBox: `0 0 ${s.W} ${s.H}`, class: 'track', role: 'img', 'aria-label': 'Avanzamento della settimana per sistema' });
  el('path', { d: s.band(s.R0, s.RO, 0, 0.9999, 120), fill: TRACK }, svg);
  el('path', { d: s.arc(s.R0 - 1, 0, 0.9999, 120) + 'Z', fill: INFIELD, stroke: LINE, 'stroke-width': 2 }, svg);
  const fill = (r0, r1, c, v) => {
    el('path', { d: s.band(r0, r1, s.T0, s.T0 + 1 - s.START, 120), fill: c, 'fill-opacity': 0.22 }, svg);
    if (v > 0) el('path', { d: s.band(r0, r1, s.T0, s.T0 + (1 - s.START) * v, 120), fill: c }, svg);
  };
  lanes.forEach((key, k) => {
    const [n, t] = share[key] || [0, 0];
    fill(s.R0 + s.LW * k + 3, s.R0 + s.LW * (k + 1) - 3, CHANNELS[key][1], t ? n / t : 0);
  });
  if (health) fill(s.RI + 3, s.RO - 3, HEALTH, healthShare);
  const [a, b] = s.pt(s.R0 - 1, s.T0), [c, e] = s.pt(s.RO + 1, s.T0);
  el('line', { x1: a, y1: b, x2: c, y2: e, stroke: LINE, 'stroke-width': 3.5 }, svg);
  el('text', { x: s.CX, y: s.CY + 6, 'text-anchor': 'middle', fill: '#fff', 'font-size': 40, 'font-weight': 500 }, svg, center[0]);
  el('text', { x: s.CX, y: s.CY + 34, 'text-anchor': 'middle', fill: '#fff', 'font-size': 17 }, svg, center[1]);
  return svg;
}

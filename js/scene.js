// Turns a document into geometry (where every label, dot and curve sits) and a flat list of
// drawing primitives. The canvas, SVG, PNG and CDXML writers all read the same result.
import { TEMPLATE } from './template.js';
import { textWidth } from './metrics.js';
import { labelRuns, captionRuns, markup, valences, roman } from './chem.js';
import { adjacency, hCount, rings, L, component } from './model.js';
import { P, add, sub, mul, mix, dist, unit, perp, polar, angleOf, norm180, angDiff, rad, dot, cross, lineCross, emptyBox, growPt, growBox, isBox, pad, boxMid, boxDist, inBox, sampleCurve, subCurve, curveAt, segCount, backFromEnd, carry, arcPts, segDist } from './geom.js';

const LW = TEMPLATE.line, CAP = 0.7, XH = 0.53;
const INK = '#000000';

// ---------------------------------------------------------------- Runs of text
/** Place runs on a baseline starting at x; returns [{s,x,y,size,bold,w,box}] and the total width. */
export function setRuns(runs, x, y, st) {
  const out = []; let w0 = x;
  for (const r of runs) {
    const size = r.v === 'n' ? st.size : st.sub, dy = r.v === 'sub' ? st.size * 0.2 : r.v === 'sup' ? -st.size * (r.key === 'ox' ? 0.43 : 0.34) : 0, w = textWidth(r.s, size, st.bold);
    out.push({ s: r.s, x: w0, y: y + dy, size, bold: st.bold, italic: !!st.italic, w, v: r.v, box: { x0: w0, x1: w0 + w, y0: y + dy - size * (/^[a-z.,\-−+:·]+$/.test(r.s) && !/[bdfhklt]/.test(r.s) ? XH : CAP), y1: y + dy + (/[gjpqy,()]/.test(r.s) ? size * 0.2 : 0) } });
    w0 += w;
  }
  return { runs: out, w: w0 - x };
}
export function captionBlock(str, al, x, yMid, st = TEMPLATE.caption, auto = true) {
  const lines = String(str).split('\n'), lh = st.size * 1.18, y0 = yMid - (lines.length - 1) * lh / 2 + st.size * CAP / 2, all = [], box = emptyBox();
  lines.forEach((ln, i) => { const rs = captionRuns(ln, auto), w = rs.reduce((s, r) => s + textWidth(r.s, r.v === 'n' ? st.size : st.sub, st.bold), 0); const p = setRuns(rs, al === 'c' ? x - w / 2 : al === 'r' ? x - w : x, y0 + i * lh, st); p.runs.forEach(r => { r.line = i; growBox(box, r.box); }); all.push(...p.runs); });
  if (!isBox(box)) growPt(box, P(x, yMid), 3);
  return { runs: all, box, base: y0 };
}

// ---------------------------------------------------------------- Atom labels
/** A superscript numeral steps out of the label when a bond already uses its upper-right corner. */
const oxOutside = (d, id, adj) => d.atoms[id].ox.s === 'sup' && adj[id].some(n => angDiff(angleOf(d.atoms[id], d.atoms[n.id]), -28) < 52);
function atomLabel(d, id, adj) {
  const a = d.atoms[id], ns = adj[id], std = valences(a.t, 0), st = TEMPLATE.label;
  const bare = a.t === 'C' && ns.length && !a.show && a.h == null;
  const ox = a.ox && a.ox.v != null && a.ox.s !== 'num' && !oxOutside(d, id, adj) ? (a.ox.s === 'paren' ? { s: `(${roman(a.ox.v)})`, v: 'n', key: 'ox' } : { s: roman(a.ox.v), v: 'sup', key: 'ox' }) : null;
  if (bare && !ox) return null;
  const dirs = ns.map(n => angleOf(a, d.atoms[n.id])), right = dirs.some(x => Math.cos(rad(x)) > 0.2), left = dirs.some(x => Math.cos(rad(x)) < -0.2);
  const up = dirs.some(x => Math.sin(rad(x)) < -0.4), down = dirs.some(x => Math.sin(rad(x)) > 0.4);
  const h = std ? hCount(d, id, adj) : 0; let side = 'right', stack = null, runs, at = 0;
  if (std) {
    if (!ns.length) side = ['O', 'S', 'Se', 'Te', 'F', 'Cl', 'Br', 'I'].includes(a.t) ? 'left' : 'right';
    else if (right && !left) side = 'left';
    else if (right && left && h) { if (!down) stack = 'down'; else if (!up) stack = 'up'; }
    const H = h && !stack ? [{ s: 'H', v: 'n' }].concat(h > 1 ? [{ s: String(h), v: 'sub' }] : []) : [];
    const core = [{ s: a.t, v: 'n', key: 'el' }].concat(ox || []);
    runs = side === 'left' ? H.concat(core) : core.concat(H); at = side === 'left' ? H.length : 0;
  } else {
    side = !ns.length ? 'free' : right && !left ? 'left' : 'right';
    const r = labelRuns(a.t, side, ox); runs = r.runs; at = r.at;
  }
  // centre the attachment symbol on the atom; long group names (Boc, TMS) centre on their nearest letter
  let pre = 0; for (let i = 0; i < at; i++) pre += textWidth(runs[i].s, runs[i].v === 'n' ? st.size : st.sub, st.bold);
  const s = runs[at].s, w = textWidth(s, st.size, st.bold);
  let mid = w / 2; if (s.length > 2 && ns.length && side !== 'free') mid = side === 'left' ? w - textWidth(s[s.length - 1], st.size, st.bold) / 2 : textWidth(s[0], st.size, st.bold) / 2;
  const base = a.y + st.size * CAP / 2, set = setRuns(runs, a.x - pre - mid, base, st).runs;
  if (stack) { const y = base + (stack === 'down' ? 1 : -1) * st.size * 0.93; const hr = [{ s: 'H', v: 'n' }].concat(h > 1 ? [{ s: String(h), v: 'sub' }] : []); set.push(...setRuns(hr, a.x - textWidth('H', st.size, true) / 2, y, st).runs.map(r => ({ ...r, stacked: true }))); }
  const box = emptyBox(); set.forEach(r => growBox(box, r.box));
  return { runs: set, core: set[at], box, rects: set.map(r => r.box), side, stack, tail: set.length > 1 };
}

// ---------------------------------------------------------------- Lone pairs, charges, numerals around an atom
const SEEN = new Map();
/** Spread marks around an atom so that bonds, label letters and other marks all keep apart. */
function spread(bondDirs, blocks, wants) {
  const key = bondDirs.map(Math.round).join() + '|' + blocks.map(b => b.join('/')).join() + '|' + wants.map(w => w.k + (w.a ?? 'x')).join();
  const hit = SEEN.get(key); if (hit) return hit;
  const oblique = bondDirs.some(x => { const r = ((x % 90) + 90) % 90; return Math.min(r, 90 - r) > 8; });
  const rep = (x, y, w) => { const s = Math.max(4, angDiff(x, y)); return w * Math.pow(60 / s, 2); };
  const dot = w => w.k === 'lp' || w.k === 'rad', ang = wants.map(w => w.a);
  const cost = (i, x) => {
    const w = wants[i]; let c = 0;
    for (const b of bondDirs) c += rep(x, b, 1.15);
    for (const [m, k] of blocks) c += rep(x, m, dot(w) ? k : 1);
    // electrons settle first; charges and numerals then fit in around them
    ang.forEach((y, j) => { if (j !== i && y != null && (!dot(w) || dot(wants[j]))) c += rep(x, y, 1); });
    if (dot(w)) { if (Math.round(norm180(x)) % 90) c += blocks.length ? 0.6 : oblique ? 0 : 0.05; c += 0.02 * Math.abs(norm180(x + 90)) / 180; }
    else c += (w.k === 'num' ? 0.5 : 0.3) * angDiff(x, w.k === 'num' || w.k === 'rom' ? -90 : -45) / 45;
    return c;
  };
  const best = i => { let b = null, bc = Infinity; for (let x = -180; x < 180; x += 15) { const c = cost(i, x); if (c < bc - 1e-9) { bc = c; b = x; } } return b; };
  for (const first of [true, false]) {
    const auto = wants.map((w, i) => w.a == null && dot(w) === first ? i : -1).filter(i => i >= 0);
    for (const i of auto) ang[i] = best(i);
    for (let r = 0; r < 5; r++) for (const i of auto) { const keep = ang[i]; ang[i] = null; const n = best(i); ang[i] = cost(i, n) < cost(i, keep) - 1e-6 ? n : keep; }
  }
  if (SEEN.size > 800) SEEN.clear(); SEEN.set(key, ang); return ang;
}
function markText(m) {
  if (m.k === 'dp' || m.k === 'dm') return [{ s: 'δ', v: 'n' }, { s: m.k === 'dp' ? '+' : '−', v: 'sup' }];
  return null;
}
function atomMarks(d, id, adj, lab) {
  const a = d.atoms[id], list = a.marks.map((m, i) => ({ k: m.k, a: m.a, ref: `m${id}:${i}`, i }));
  if (a.q) list.push({ k: 'q', a: a.qa ?? null, ref: `m${id}:q` });
  if (a.ox && a.ox.v != null && (a.ox.s === 'num' || oxOutside(d, id, adj))) list.push({ k: a.ox.s === 'num' ? 'num' : 'rom', a: a.ox.a ?? null, ref: `m${id}:ox` });
  if (!list.length) return [];
  const dirs = adj[id].map(n => angleOf(a, d.atoms[n.id])), blocks = [];
  if (lab && lab.tail) { const l = a.x - lab.box.x0 - (a.x - lab.core.box.x0), r = lab.box.x1 - lab.core.box.x1; if (r > 2) blocks.push([0, 1.3]); if (l > 2) blocks.push([180, 1.3]); if (lab.stack === 'down') blocks.push([90, 1.3]); if (lab.stack === 'up') blocks.push([-90, 1.3]); }
  const angs = spread(dirs, blocks, list), dots = [];
  return list.map((m, i) => ({ m, i })).sort((p, q) => (p.m.k === 'lp' || p.m.k === 'rad' ? 0 : 1) - (q.m.k === 'lp' || q.m.k === 'rad' ? 0 : 1)).map(({ m, i }) => {
    const g = angs[i], u = polar(P(0, 0), g, 1); let half, r = 0;
    const tx = m.k === 'dp' || m.k === 'dm' ? markText(m) : m.k === 'num' ? [{ s: (a.ox.v > 0 ? '+' : a.ox.v < 0 ? '−' : '') + Math.abs(a.ox.v), v: 'n' }] : m.k === 'rom' ? [{ s: roman(a.ox.v), v: 'n' }] : null;
    const st = { size: TEMPLATE.mark.size, sub: TEMPLATE.mark.size * 0.8, bold: m.k === 'rom' };
    if (m.k === 'lp') half = 1.0; else if (m.k === 'rad') half = 1.1; else if (m.k === 'q') half = Math.abs(a.q) > 1 ? TEMPLATE.mark.circle + 1 : TEMPLATE.mark.circle; else half = m.k === 'rom' ? 2.9 : 3.4;
    const gap = m.k === 'lp' || m.k === 'rad' ? 1.5 : 1.0, min = lab ? 0 : m.k === 'lp' ? 3.6 : m.k === 'rad' ? 3.2 : m.k === 'q' ? 6 : 6.2;
    for (r = min; r < 60; r += 0.2) { const c = add(P(a.x, a.y), mul(u, r)); if ((!lab || lab.rects.every(b => boxDist(c, b) >= half + gap)) && dots.every(q => dist(q, c) >= half + q.r + 0.5)) break; }
    const c = add(P(a.x, a.y), mul(u, r)); let runs = null, box;
    if (m.k === 'lp') { const n = perp(u); for (const s of [1, -1]) dots.push({ x: c.x + n.x * 1.85 * s, y: c.y + n.y * 1.85 * s, r: 0.95 }); } else dots.push({ x: c.x, y: c.y, r: half });
    if (tx) { const w = tx.reduce((s, t) => s + textWidth(t.s, t.v === 'n' ? st.size : st.sub, false), 0); runs = setRuns(tx, c.x - w / 2, c.y + st.size * CAP / 2, st).runs; box = emptyBox(); runs.forEach(t => growBox(box, t.box)); }
    else box = growPt(emptyBox(), c, m.k === 'lp' ? 2.8 : half + 0.4);
    return { ...m, atom: id, ang: g, x: c.x, y: c.y, u, half, runs, box, q: a.q, col: a.col || INK };
  });
}

// ---------------------------------------------------------------- Bonds
/** Distance from the atom along `dir` at which a bond clears the atom's label. */
function clear(at, lab, dir, max, margin = TEMPLATE.margin) {
  if (!lab) return 0;
  for (let r = 0; r < max; r += 0.15) { const p = add(at, mul(dir, r)); if (lab.rects.every(b => boxDist(p, b) >= margin)) return r; }
  return max;
}
const SP = L * TEMPLATE.spacing;
function drawBond(d, id, g, out) {
  const b = d.bonds[id], A = d.atoms[b.a], B = d.atoms[b.b], v = unit(sub(B, A)), n = perp(v), D = dist(A, B), col = b.col || INK, ref = 'b' + id;
  if (D < 0.5) return;
  const la = g.labels[b.a], lb = g.labels[b.b]; let ca = clear(A, la, v, D * 0.7), cb = clear(B, lb, mul(v, -1), D * 0.7);
  // two wide labels one bond apart (Pd-Ar, Br-H) would hide the bond: let it run closer to the letters
  for (const m of [1, 0.5]) if (D - ca - cb < 2.4) { ca = clear(A, la, v, D * 0.7, m); cb = clear(B, lb, mul(v, -1), D * 0.7, m); }
  if (D - ca - cb < 0.6) return;
  const p = add(A, mul(v, ca)), q = sub(B, mul(v, cb));
  const line = (x, y, o = {}) => out.push({ k: 'path', d: [['M', x], ['L', y]], stroke: col, w: LW, ref, ...o });
  const dashed = (x, y) => { const l = dist(x, y), k = Math.max(2, Math.round((l + 1.3) / 3)), u = l / (k * 2 - 1) ; line(x, y, { dash: [u * 1.12, u * (2 * k - 1 - 1.12 * k) / (k - 1)] }); };
  const sideOf = () => {
    if (b.side != null) return b.side;
    const r = g.rings.filter(r => r.includes(b.a) && r.includes(b.b)); if (r.length) { const best = r.sort((x, y) => dbl(d, y) - dbl(d, x) || x.length - y.length)[0]; const c = best.reduce((s, i) => add(s, mul(d.atoms[i], 1 / best.length)), P(0, 0)); return dot(sub(c, A), n) > 0 ? 1 : -1; }
    const na = g.adj[b.a].filter(x => x.bond !== id), nb = g.adj[b.b].filter(x => x.bond !== id);
    if (!na.length && !nb.length) return 0;
    if ((!na.length && nb.length !== 1) || (!nb.length && na.length !== 1)) return 0;
    if ((!na.length && (la || nb.length !== 1)) || (!nb.length && (lb || na.length !== 1))) { if (na.length + nb.length > 1) return 0; }
    const s = [...na, ...nb].reduce((t, x) => t + Math.sign(Math.round(dot(sub(d.atoms[x.id], A), n) * 10)), 0);
    return s >= 0 ? 1 : -1;
  };
  // an offset line running parallel to the bond, cut back where it meets the neighbouring bonds
  const offset = (off, tight) => {
    const end = (atom, lab, c, dirOut, other) => {
      const base = add(atom, mul(n, off)); if (lab) return add(base, mul(dirOut, clear(base, lab, dirOut, D * 0.6)));
      let t = tight ? 0 : null;
      for (const x of g.adj[other]) { if (x.bond === id) continue; const w = unit(sub(d.atoms[x.id], atom)); if (dot(w, n) * off <= 0.05) continue; // centred pair: run into the neighbour; inner line: stop on the bisector of the corner
        const k = tight ? lineCross(base, dirOut, atom, w) : Math.abs(off) / Math.tan(Math.acos(Math.max(-1, Math.min(1, dot(w, dirOut)))) / 2); if (k != null && k > -3 && k < 6) t = t == null ? k : Math.max(t, k); }
      if (t == null) t = tight ? 0 : Math.abs(off) * 0.55 * (g.adj[other].length > 1 ? 1 : 0);
      return add(base, mul(dirOut, t));
    };
    return [end(A, la, ca, v, b.a), end(B, lb, cb, mul(v, -1), b.b)];
  };
  if (b.s === 'wedge' || b.s === 'hash') {
    const w = TEMPLATE.wedge / 2, w0 = 0.3;
    if (b.s === 'wedge') {
      let e1 = add(q, mul(n, w)), e2 = sub(q, mul(n, w));
      if (!lb) { // meet the neighbouring bonds cleanly
        const cut = (e, s) => { for (const x of g.adj[b.b]) { if (x.bond === id || g.adj[b.b].length !== 2) continue; const u = unit(sub(d.atoms[x.id], B)), from = add(A, mul(n, s * w0)), k = lineCross(from, unit(sub(e, from)), add(B, mul(perp(u), LW / 2 * -Math.sign(cross(u, mul(v, -1))) )), u); if (k != null && Math.abs(k - D) < 2.5) return add(from, mul(unit(sub(e, from)), k)); } return e; };
        e1 = cut(e1, 1); e2 = cut(e2, -1);
      }
      out.push({ k: 'path', d: [['M', add(p, mul(n, w0))], ['L', e1], ['L', e2], ['L', sub(p, mul(n, w0))], ['Z']], fill: col, ref });
    } else {
      const l = dist(p, q), k = Math.max(2, Math.round((l - LW) / TEMPLATE.hash)); for (let i = 0; i <= k; i++) { const t = i / k, c = mix(add(p, mul(v, LW / 2)), sub(q, mul(v, LW / 2)), t), h = w0 + (w - w0) * ((ca + l * t) / D); line(add(c, mul(n, h + 0.15)), sub(c, mul(n, h + 0.15))); }
    }
    return;
  }
  if (b.s === 'bold') { line(p, q, { w: TEMPLATE.bold * 1.0 }); return; }
  if (b.s === 'wavy') {
    const l = dist(p, q), k = Math.max(2, Math.round(l / 2.7)), h = l / k, pts = [['M', p]];
    for (let i = 0; i < k; i++) { const s = i % 2 ? -1 : 1, x = add(p, mul(v, h * i)), y = add(p, mul(v, h * (i + 1))); pts.push(['C', add(add(x, mul(v, h * 0.3)), mul(n, s * 1.75)), add(sub(y, mul(v, h * 0.3)), mul(n, s * 1.75)), y]); }
    out.push({ k: 'path', d: pts, stroke: col, w: LW * 0.92, ref }); return;
  }
  if (b.s === 'dative') { const tip = lb ? q : sub(q, mul(v, 1)); arrowLine(out, [p, mix(p, tip, 1 / 3), mix(p, tip, 2 / 3), tip], { head: 5.4, half: 1.6, notch: 0.125, col, ref }); return; }
  const part = b.s === 'dash';
  if (b.o === 1) { part ? dashed(p, q) : line(p, q); return; }
  if (b.o === 3) { line(p, q); for (const s of [1, -1]) { const x = add(p, mul(n, s * SP)), y = add(q, mul(n, s * SP)); part && s > 0 ? dashed(x, y) : line(x, y); } return; }
  const s = sideOf(); g.side[id] = s;
  if (s === 0) { const [x, y] = offset(SP / 2, true), [z, w] = offset(-SP / 2, true); line(x, y); part ? dashed(z, w) : line(z, w); }
  else { line(p, q); const [x, y] = offset(s * SP, false); part ? dashed(x, y) : line(x, y); }
}
const dbl = (d, r) => r.reduce((s, x, i) => { const y = r[(i + 1) % r.length]; for (const k in d.bonds) { const b = d.bonds[k]; if ((b.a === x && b.b === y) || (b.a === y && b.b === x)) return s + (b.o === 2 ? 1 : 0); } return s; }, 0);
/** Mitred corners where plain bonds meet at an unlabelled atom. */
function corners(d, g, out) {
  for (const id in d.atoms) {
    if (g.labels[id]) continue; const a = d.atoms[id], ns = g.adj[id].filter(n => { const b = d.bonds[n.bond]; return (b.s === 'plain' && (b.o !== 2 || g.side[n.bond] !== 0)) || b.s === 'bold'; }); if (ns.length < 2) continue;
    const s = ns.map(n => ({ u: unit(sub(d.atoms[n.id], a)), col: d.bonds[n.bond].col || INK, bond: n.bond })).sort((p, q) => Math.atan2(p.u.y, p.u.x) - Math.atan2(q.u.y, q.u.x));
    s.forEach((x, i) => { const y = s[(i + 1) % s.length]; if (s.length === 2 && i) return; if (Math.abs(cross(x.u, y.u)) < 0.05 && dot(x.u, y.u) > 0) return; out.push({ k: 'path', d: [['M', add(a, mul(x.u, 1.4))], ['L', P(a.x, a.y)], ['L', add(a, mul(y.u, 1.4))]], stroke: x.col === y.col ? x.col : INK, w: LW, join: 'miter', ref: 'b' + x.bond }); });
  }
}

// ---------------------------------------------------------------- Arrows
/** Stroke a curve and set a solid template head on it. half: 0 both barbs, 1 or -1 a single barb (fishhook). */
function arrowLine(out, c, { head, half, notch = 0.125, barb = 0, col = INK, ref, w = LW, tail = 0, dash = null }) {
  const L0 = sampleCurve(c, 24).reduce((s, p, i, a) => i ? s + dist(p, a[i - 1]) : 0, 0), h = Math.min(head, L0 * 0.7), hw = half * h / head;
  const tipAt = (curve) => { const tip = curve[curve.length - 1], bu = backFromEnd(curve, h), back = curveAt(curve, bu), v = unit(sub(tip, back)), n = perp(v), nk = sub(tip, mul(v, h * (1 - notch))); return { tip, v, n, nk, bu, back }; };
  const putHead = t => {
    const L1 = add(sub(t.tip, mul(t.v, h)), mul(t.n, hw)), L2 = sub(sub(t.tip, mul(t.v, h)), mul(t.n, hw));
    if (!barb) out.push({ k: 'path', d: [['M', t.tip], ['L', L1], ['L', t.nk], ['L', L2], ['Z']], fill: col, ref });
    else { const e = barb > 0 ? L1 : L2, o = mul(t.n, -barb * w / 2); out.push({ k: 'path', d: [['M', add(t.tip, o)], ['L', add(e, mul(t.n, barb * 0.35))], ['L', add(t.nk, mul(t.n, barb * w * 0.3))], ['L', add(t.nk, o)], ['Z']], fill: col, ref }); }
  };
  let u1 = segCount(c), u0 = 0; const t = tipAt(c); putHead(t); u1 = backFromEnd(c, h * (1 - notch) - 0.05);
  if (tail) { const r = c.slice().reverse(), z = tipAt(r); putHead(z); u0 = segCount(c) - backFromEnd(r, h * (1 - notch) - 0.05); }
  let body = u1 > u0 ? subCurve(c, u0, u1) : null;
  if (body) {
    const end = body[body.length - 1];
    if (dist(end, t.nk) > 0.12) { // on a tight bend, ease the last stretch of shaft into the head
      const back = Math.min(L0 * 0.5, h * 1.9), uj = Math.max(u0 + 0.02, backFromEnd(c, back)), a = subCurve(c, u0, uj), j = a[a.length - 1], w1 = unit(sub(j, a[a.length - 2])), k = dist(j, t.nk) * 0.38;
      body = a.concat([add(j, mul(w1, k)), sub(t.nk, mul(t.v, k)), t.nk]);
    }
    const dd = [['M', body[0]]]; for (let i = 1; i < body.length; i += 3) dd.push(['C', body[i], body[i + 1], body[i + 2]]); out.push({ k: 'path', d: dd, stroke: col, w, ref, dash, join: 'round' });
  }
}

/** Where an anchor sits, and a test for "still too close to it". */
export function anchorPoint(d, g, e) {
  if (e.t === 'pt') return P(e.x, e.y);
  if (e.t === 'bond') { const b = d.bonds[e.id]; return mix(d.atoms[b.a], d.atoms[b.b], 0.5); }
  if (e.t === 'gap') return mix(d.atoms[e.a], d.atoms[e.b], 0.5);
  if (e.t === 'mark') { const m = (g.marks[e.id] || []).find(m => m.ref === `m${e.id}:${e.i}`); if (m) return P(m.x, m.y); }
  return P(d.atoms[e.id].x, d.atoms[e.id].y);
}
function tooClose(d, g, e, isTip) {
  if (e.t === 'pt') return () => false;
  if (e.t === 'gap') { const m = anchorPoint(d, g, e); return p => dist(p, m) < 0.4; }
  if (e.t === 'bond') {
    const b = d.bonds[e.id], A = d.atoms[b.a], B = d.atoms[b.b], k = b.o === 1 ? 2.1 : b.o === 3 || g.side[e.id] === 0 ? 2.3 + SP * (b.o === 3 ? 1 : 0.5) : 2.3, s = g.side[e.id] || 0, n = perp(unit(sub(B, A)));
    return p => segDist(p, A, B) < k || (b.o === 2 && s !== 0 && segDist(p, add(A, mul(n, s * SP)), add(B, mul(n, s * SP))) < 2.1);
  }
  if (e.t === 'mark') { const m = (g.marks[e.id] || []).find(m => m.ref === `m${e.id}:${e.i}`); if (m) { const lab = g.labels[e.id]; return p => dist(p, m) < (m.k === 'lp' ? 3.1 : m.half + 1.7) || (lab && !isTip && dist(p, m) < 5 && lab.rects.some(r => boxDist(p, r) < 0.6)); } }
  const a = d.atoms[e.id], lab = g.labels[e.id], ms = isTip ? (g.marks[e.id] || []).map(m => m.box) : [];
  if (!lab) return p => dist(p, a) < (isTip ? 2.6 : 2.4);
  return p => lab.rects.some(r => boxDist(p, r) < 1.9) || ms.some(r => boxDist(p, r) < 0.7);
}
/** The visible part of a curly arrow after clearing its source and target. */
export function pushCurve(d, g, a) {
  const q0 = anchorPoint(d, g, a.from), q1 = anchorPoint(d, g, a.to), full = carry(a.c, a.c[0], a.c[a.c.length - 1], q0, q1);
  full[0] = q0; full[full.length - 1] = q1;
  const s = sampleCurve(full, 48), A = tooClose(d, g, a.from, false), B = tooClose(d, g, a.to, true);
  let i = 0, j = s.length - 1; while (i < s.length - 1 && A(s[i])) i++; while (j > 0 && B(s[j])) j--;
  if (j - i < 4) { i = 0; j = s.length - 1; }
  return { full, cut: subCurve(full, s[i].u, s[j].u) || full, u0: s[i].u, u1: s[j].u };
}
export function rxnEnds(a) { const v = polar(P(0, 0), a.ang || 0, a.len / 2); return [sub(a, v), add(a, v)]; }
function drawRxn(d, id, g, out) {
  const a = d.arrows[id], ref = 'r' + id, col = a.col || INK, [t, h] = rxnEnds(a), v = unit(sub(h, t)), n = perp(v), st = TEMPLATE.arrow;
  const seg = (x, y) => [x, mix(x, y, 1 / 3), mix(x, y, 2 / 3), y], o = { head: st.head, half: st.half, notch: st.notch, col, ref };
  let top = 0, bot = 0;
  if (a.t === 'res') arrowLine(out, seg(t, h), { ...o, tail: 1 });
  else if (a.t === 'eq' || a.t === 'eqf' || a.t === 'eqb') {
    const up = mul(n, -1.9), dn = mul(n, 1.9), k = a.len * 0.17, sF = a.t === 'eqb' ? k : 0, sB = a.t === 'eqf' ? k : 0; top = bot = 2;
    arrowLine(out, seg(add(add(t, up), mul(v, sF)), sub(add(h, up), mul(v, sF))), { ...o, half: 3.1, barb: -1 });
    arrowLine(out, seg(sub(add(h, dn), mul(v, sB)), add(add(t, dn), mul(v, sB))), { ...o, half: 3.1, barb: -1 });
  } else if (a.t === 'retro') {
    const s = 1.9, back = sub(h, mul(v, s * 1.15)); top = bot = 3;
    for (const k of [1, -1]) out.push({ k: 'path', d: [['M', add(t, mul(n, k * s))], ['L', add(back, mul(n, k * s))]], stroke: col, w: LW, ref });
    out.push({ k: 'path', d: [['M', add(sub(h, mul(v, 5.6)), mul(n, 5))], ['L', h], ['L', sub(sub(h, mul(v, 5.6)), mul(n, 5))]], stroke: col, w: LW, join: 'miter', ref });
  } else {
    arrowLine(out, seg(t, h), { ...o, dash: a.t === 'dash' ? [3.4, 2.5] : null });
    if (a.t === 'no') { const m = sub(P(a.x, a.y), mul(v, 3)); for (const k of [1, -1]) out.push({ k: 'path', d: [['M', add(add(m, mul(v, -3.6)), mul(n, -4.2 * k))], ['L', add(add(m, mul(v, 3.6)), mul(n, 4.2 * k))]], stroke: col, w: LW, ref }); top = bot = 3; }
  }
  const box = growPt(growPt(emptyBox(), t, 3), h, 3), upright = Math.abs(v.y) < 0.35;
  const put = (s, above) => {
    if (!s) return; const lines = s.split('\n').length, H = TEMPLATE.caption.size * (CAP + (lines - 1) * 1.18); let bl;
    if (upright) bl = captionBlock(s, 'c', a.x, above ? a.y - top - 4.6 - H / 2 : a.y + bot + 4.6 + H / 2);
    else bl = captionBlock(s, above ? 'l' : 'r', a.x + (above ? 7 : -7), a.y);
    bl.runs.forEach(r => out.push(textPrim(r, col, ref))); growBox(box, bl.box); g.capBox[ref + (above ? 'A' : 'B')] = bl.box; g.baseY[ref + (above ? 'A' : 'B')] = bl.base;
  };
  put(a.above, true); put(a.below, false); g.box[ref] = box; g.shaft[ref] = growPt(growPt(emptyBox(), t, 3), h, 3);
}
const textPrim = (r, col, ref) => ({ k: 'text', x: r.x, y: r.y, s: r.s, size: r.size, bold: r.bold, italic: r.italic, col, ref, w: r.w });

// ---------------------------------------------------------------- Brackets
export function dagger(out, x, y, h, col, ref, bold = true) {          // the double dagger, drawn so that it looks the same everywhere
  const w = h * 0.52, lw = bold ? 1.15 : 0.85; out.push({ k: 'path', d: [['M', P(x + w / 2, y - h)], ['L', P(x + w / 2, y)]], stroke: col, w: lw, ref }, { k: 'path', d: [['M', P(x, y - h * 0.7)], ['L', P(x + w, y - h * 0.7)]], stroke: col, w: lw, ref }, { k: 'path', d: [['M', P(x, y - h * 0.3)], ['L', P(x + w, y - h * 0.3)]], stroke: col, w: lw, ref }); return w;
}
function drawBracket(d, id, g, out) {
  const b = d.brackets[id], ref = 'k' + id, col = b.col || INK; let box = emptyBox();
  if (b.ids.length) {
    const all = component(d, b.ids, g.adj); for (const i of all) growBox(box, g.atomBox[i]);
    for (const r in d.arrows) { const a = d.arrows[r]; if (a.k === 'push' && g.curve[r] && [a.from, a.to].every(e => (e.t === 'atom' || e.t === 'mark') ? all.has(e.id) : e.t === 'bond' ? all.has(d.bonds[e.id].a) : e.t === 'gap' ? all.has(e.a) : false)) sampleCurve(g.curve[r], 8).forEach(p => growPt(box, p, 1.5)); }
    g.wraps[id] = all; box = pad(box, 0); box = { x0: box.x0 - 6, x1: box.x1 + 6, y0: box.y0 - 4.5, y1: box.y1 + 4.5 };
  } else box = { ...b.r };
  const { x0, y0, x1, y1 } = box, t = Math.min(5, (x1 - x0) * 0.2), path = pts => out.push({ k: 'path', d: pts, stroke: col, w: LW, join: 'miter', ref });
  if (b.t === 'par') { const k = Math.min(6, (y1 - y0) * 0.18); path([['M', P(x0 + k, y0)], ['C', P(x0 - k * 0.6, y0 + (y1 - y0) * 0.28), P(x0 - k * 0.6, y0 + (y1 - y0) * 0.72), P(x0 + k, y1)]]); path([['M', P(x1 - k, y0)], ['C', P(x1 + k * 0.6, y0 + (y1 - y0) * 0.28), P(x1 + k * 0.6, y0 + (y1 - y0) * 0.72), P(x1 - k, y1)]]); }
  else { path([['M', P(x0 + t, y0)], ['L', P(x0, y0)], ['L', P(x0, y1)], ['L', P(x0 + t, y1)]]); path([['M', P(x1 - t, y0)], ['L', P(x1, y0)], ['L', P(x1, y1)], ['L', P(x1 - t, y1)]]); }
  let x = x1 + 2.6; const full = { ...box };
  if (b.sup) {
    for (const piece of b.sup.split(/(‡)/)) { if (!piece) continue; if (piece === '‡') { const w = dagger(out, x, y0 + 7.2, 8.6, col, ref); x += w + 1.6; } else { const r = setRuns(markup(piece), x, y0 + 6, { size: TEMPLATE.label.size, sub: TEMPLATE.label.sub, bold: true }); r.runs.forEach(q => out.push(textPrim(q, col, ref))); x += r.w + 1; } }
  }
  if (b.q) { const c = P(x + TEMPLATE.mark.circle + 0.4, y0 + 2.6); circled(out, c, b.q, col, ref); x += TEMPLATE.mark.circle * 2 + 1; }
  if (b.sub) { const r = setRuns(markup(b.sub), x1 + 2.2, y1 + 1.2, { size: 8, sub: 6, bold: true }); r.runs.forEach(q => out.push(textPrim(q, col, ref))); x = Math.max(x, x1 + 2.2 + r.w); full.y1 += 3; }
  full.x1 = Math.max(full.x1, x); full.y0 -= b.sup || b.q ? 2 : 0; g.box[ref] = full; g.brk[id] = box;
}
function circled(out, c, q, col, ref) {
  const m = TEMPLATE.mark, many = Math.abs(q) > 1, r = many ? m.circle + 1.1 : m.circle; out.push({ k: 'circ', x: c.x, y: c.y, r, stroke: col, w: m.stroke, ref });
  if (many) { const s = Math.abs(q) + (q > 0 ? '+' : '−'), w = textWidth(s, 6, true); out.push({ k: 'text', x: c.x - w / 2, y: c.y + 6 * CAP / 2, s, size: 6, bold: true, col, ref, w }); return; }
  const h = r * 0.58; out.push({ k: 'path', d: [['M', P(c.x - h, c.y)], ['L', P(c.x + h, c.y)]], stroke: col, w: m.stroke + 0.1, ref }); if (q > 0) out.push({ k: 'path', d: [['M', P(c.x, c.y - h)], ['L', P(c.x, c.y + h)]], stroke: col, w: m.stroke + 0.1, ref });
}

// ---------------------------------------------------------------- Catalytic cycles
export const slotAngle = (c, i) => c.a0 + c.dir * 360 * i / c.n;
export const slotPoint = (c, i) => polar(c, slotAngle(c, i), c.r);
/** Which free-standing structures and captions sit at which position of a cycle. */
export function occupants(d, g, c) {
  const cap = Math.min(c.r * 0.62, c.r * Math.sin(Math.PI / c.n) * 0.98), out = Array.from({ length: c.n }, () => ({ atoms: new Set(), texts: new Set(), brackets: new Set(), box: emptyBox() }));
  const seat = (box, put) => { const m = boxMid(box); let bi = -1, bd = Infinity; for (let i = 0; i < c.n; i++) { const s = slotPoint(c, i), r = inBox(s, pad(box, 2)) ? dist(m, s) * 0.5 : dist(m, s); if (r < bd) { bd = r; bi = i; } } if (bd <= cap) { put(out[bi]); growBox(out[bi].box, box); } };
  for (const m of g.mols) seat(m.box, o => m.ids.forEach(i => o.atoms.add(i)));
  for (const id in d.texts) if (g.box['t' + id]) seat(g.box['t' + id], o => o.texts.add(id));
  return out;
}
function drawCycle(d, id, g, out) {
  const c = d.cycles[id], ref = 'y' + id, col = c.col || INK, occ = occupants(d, g, c), step = c.dir * 360 / c.n, all = emptyBox(); g.occ[id] = occ; g.arcs[id] = [];
  const o = { head: TEMPLATE.arrow.head * 0.8, half: TEMPLATE.arrow.half * 0.85, notch: 0.125, col, ref };
  for (let i = 0; i < c.n; i++) {
    const a0 = slotAngle(c, i), A = occ[i].box, B = occ[(i + 1) % c.n].box, inA = isBox(A) ? pad(A, 4.5) : null, inB = isBox(B) ? pad(B, 4.5) : null, gap = Math.min(16, 9 / c.r * 57.3);
    const N = 180, at = k => a0 + step * k / N; let s = 0, e = N;
    const near = (box, ang, k) => box ? inBox(polar(c, ang, c.r), box) : Math.abs(step * k / N) < gap;
    // walk to the far side of whatever occupies each end
    for (let k = 0; k < N * 0.6; k++) if (near(inA, at(k), k)) s = k + 1;
    for (let k = N; k > N * 0.4; k--) if (inB ? inBox(polar(c, at(k), c.r), inB) : Math.abs(step * (N - k) / N) < gap) e = k - 1;
    if (e - s < N * 0.12) { const m = (s + e) / 2; s = Math.max(0, m - N * 0.08); e = Math.min(N, m + N * 0.08); }
    const pts = arcPts(c, c.r, at(s), at(e)); arrowLine(out, pts, o); sampleCurve(pts, 6).forEach(p => growPt(all, p, 3));
    const am = (at(s) + at(e)) / 2, M = polar(c, am, c.r), nOut = polar(P(0, 0), am, 1), T = mul(perp(nOut), c.dir), st = c.steps[i] || {}, arc = { s: at(s), e: at(e), m: am, M, nOut, T, pts };
    g.arcs[id].push(arc);
    const wide = Math.min(20, dist(polar(c, at(s), c.r), polar(c, at(e), c.r)) * 0.36), hi = 17, PI = add(add(M, mul(nOut, hi)), mul(T, -wide)), PO = add(add(M, mul(nOut, hi)), mul(T, wide));
    const cI = add(add(M, mul(nOut, -hi * 0.06)), mul(T, -wide * 0.62)), cO = add(add(M, mul(nOut, -hi * 0.06)), mul(T, wide * 0.62)), sm = { head: TEMPLATE.curly.head, half: TEMPLATE.curly.half, notch: 0.125, col, ref };
    const label = (s, p, v) => {
      const right = v.x > 0.38, left = v.x < -0.38, w = Math.max(...s.split('\n').map(t => captionRuns(t).reduce((q, r) => q + textWidth(r.s, r.v === 'n' ? 10 : 7.5, false), 0))), h = TEMPLATE.caption.size * (CAP + (s.split('\n').length - 1) * 1.18);
      const dx = right ? 2.6 : left ? -2.6 : 0, y = p.y + (Math.abs(v.y) > 0.5 || (!right && !left) ? Math.sign(v.y || 1) * (h / 2 + 2.4) * (right || left ? 0.55 : 1) : 0), bl = captionBlock(s, right ? 'l' : left ? 'r' : 'c', p.x + dx, y);
      bl.runs.forEach(r => out.push(textPrim(r, col, ref))); growBox(all, bl.box); return bl;
    };
    arc.PI = PI; arc.PO = PO;
    if (st.i && st.o) arrowLine(out, [PI, cI, sub(M, mul(T, wide * 0.3)), M, add(M, mul(T, wide * 0.3)), cO, PO], sm);
    else if (st.i) { const q = [PI, cI, sub(M, mul(T, wide * 0.4)), M]; out.push({ k: 'path', d: [['M', q[0]], ['C', q[1], q[2], q[3]]], stroke: col, w: LW, ref }); }
    else if (st.o) arrowLine(out, [M, add(M, mul(T, wide * 0.4)), cO, PO], sm);
    if (st.i) label(st.i, PI, nOut); if (st.o) label(st.o, PO, nOut);
    if (st.l) { // step name inside the ring
      const p = add(M, mul(nOut, -9)), inX = -nOut.x, bl = captionBlock(st.l, inX > 0.38 ? 'l' : inX < -0.38 ? 'r' : 'c', p.x, p.y - (Math.abs(nOut.y) > 0.6 ? nOut.y * 3 : 0), { size: 8, sub: 6, bold: false }); bl.runs.forEach(r => out.push(textPrim(r, col, ref)));
    }
  }
  if (c.mid) { const bl = captionBlock(c.mid, 'c', c.x, c.y, TEMPLATE.label); bl.runs.forEach(r => out.push(textPrim(r, col, ref))); growBox(all, bl.box); }
  g.box[ref] = all;
}

// ---------------------------------------------------------------- The whole scene
export function buildScene(d) {
  const adj = adjacency(d), g = { adj, rings: rings(d), labels: {}, marks: {}, side: {}, atomBox: {}, box: {}, shaft: {}, capBox: {}, baseY: {}, curve: {}, full: {}, brk: {}, wraps: {}, occ: {}, arcs: {}, mols: [], out: [], warn: [] }, out = g.out;
  for (const id in d.atoms) g.labels[id] = atomLabel(d, id, adj);
  for (const id in d.atoms) { g.marks[id] = atomMarks(d, id, adj, g.labels[id]); const a = d.atoms[id], b = growPt(emptyBox(), a, LW / 2); if (g.labels[id]) growBox(b, g.labels[id].box); g.marks[id].forEach(m => growBox(b, m.box)); g.atomBox[id] = b; }
  for (const id in d.bonds) drawBond(d, id, g, out);
  corners(d, g, out);
  for (const id in d.atoms) {
    const a = d.atoms[id], lab = g.labels[id], col = a.col || INK, ref = 'a' + id;
    if (lab) lab.runs.forEach(r => out.push(textPrim(r, col, ref)));
    for (const m of g.marks[id]) {
      if (m.k === 'lp') { const n = perp(m.u); for (const s of [1, -1]) out.push({ k: 'circ', x: m.x + n.x * 1.85 * s, y: m.y + n.y * 1.85 * s, r: 0.95, fill: col, ref: m.ref }); }
      else if (m.k === 'rad') out.push({ k: 'circ', x: m.x, y: m.y, r: 1.1, fill: col, ref: m.ref });
      else if (m.k === 'q') circled(out, m, a.q, col, m.ref);
      else m.runs.forEach(r => out.push(textPrim(r, col, m.ref)));
    }
  }
  const left = new Set(Object.keys(d.atoms)); for (const a of left) { const ids = component(d, a, adj), box = emptyBox(); ids.forEach(i => { left.delete(i); growBox(box, g.atomBox[i]); }); g.mols.push({ ids, box }); }
  for (const id in d.texts) { const t = d.texts[id], bl = captionBlock(t.s, t.al, t.x, t.y, { ...TEMPLATE.caption, bold: !!t.b, italic: !!t.i }, t.f !== false); bl.runs.forEach(r => out.push(textPrim(r, t.col || INK, 't' + id))); g.box['t' + id] = bl.box; g.baseY['t' + id] = bl.base; }
  for (const id in d.arrows) {
    const a = d.arrows[id], ref = 'r' + id;
    if (a.k !== 'push') { drawRxn(d, id, g, out); continue; }
    const c = pushCurve(d, g, a), box = emptyBox(); g.curve[id] = c.cut; g.full[id] = c; sampleCurve(c.cut, 16).forEach(p => growPt(box, p, 2)); g.box[ref] = box;
    const big = a.e === 0; let barb = 0; if (a.e === 1) { const p = c.cut, u = sub(p[p.length - 1], p[0]), m = curveAt(p, segCount(p) / 2); barb = cross(u, sub(m, p[0])) > 0 ? 1 : -1; if (a.flip) barb = -barb; }
    arrowLine(out, c.cut, { ...(big ? { head: TEMPLATE.arrow.head, half: TEMPLATE.arrow.half } : { head: TEMPLATE.curly.head, half: a.e === 1 ? TEMPLATE.curly.half * 1.35 : TEMPLATE.curly.half }), notch: 0.125, barb, col: a.col || INK, ref });
  }
  // structures that carry a bracket take the bracket's extent, so cycles and spacing leave room for it
  for (const id in d.brackets) { drawBracket(d, id, g, out); const w = g.wraps[id]; if (w) for (const m of g.mols) if ([...w].some(i => m.ids.has(i))) growBox(m.box, g.box['k' + id]); }
  for (const id in d.cycles) drawCycle(d, id, g, out);
  return g;
}
/** Extent of everything drawn (or of the listed refs' primitives). */
export function inkBox(prims, keep) {
  const b = emptyBox();
  for (const p of prims) { if (keep && !keep(p.ref)) continue; const w = (p.w || 0) / 2;
    if (p.k === 'circ') growPt(b, p, p.r + w); else if (p.k === 'text') { b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x + p.w); b.y0 = Math.min(b.y0, p.y - p.size * 0.76); b.y1 = Math.max(b.y1, p.y + p.size * 0.22); }
    else { let at = null; for (const c of p.d) { if (c[0] === 'C') { for (let t = 0; t <= 1; t += 0.1) growPt(b, { x: 0, y: 0, ...bez(at, c, t) }, p.stroke ? w : 0); at = c[3]; } else if (c[1]) { growPt(b, c[1], p.stroke ? w : 0); at = c[1]; } } } }
  return b;
}
const bez = (a, c, t) => { const m = 1 - t, A = m * m * m, B = 3 * m * m * t, C = 3 * m * t * t, D = t * t * t; return { x: A * a.x + B * c[1].x + C * c[2].x + D * c[3].x, y: A * a.y + B * c[1].y + C * c[2].y + D * c[3].y }; };

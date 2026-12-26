// The document: atoms, bonds, arrows, captions, brackets and cycles, plus the edits made to them.
import { TEMPLATE } from './template.js';
import { P, add, sub, mul, dist, mix, unit, polar, angleOf, norm180, angDiff, rad, dot, perp, len } from './geom.js';
import { implicitH, lonePairs, isMetal, coreElement, valences } from './chem.js';

export const L = TEMPLATE.bond;
export const newDoc = (name = 'Untitled') => ({ v: 1, id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, next: 1, atoms: {}, bonds: {}, arrows: {}, texts: {}, brackets: {}, cycles: {} });
export const clone = o => JSON.parse(JSON.stringify(o));
const nid = d => String(d.next++);
export const isEmpty = d => !['atoms', 'arrows', 'texts', 'brackets', 'cycles'].some(k => Object.keys(d[k]).length);

// ---------------------------------------------------------------- Create
export const addAtom = (d, x, y, t = 'C', o = {}) => { const id = nid(d); d.atoms[id] = { x, y, t, q: 0, h: null, marks: [], ...o }; return id; };
export function addBond(d, a, b, o = 1, s = 'plain', more = {}) {
  if (a === b) return null;
  const old = bondBetween(d, a, b);
  if (old) { Object.assign(d.bonds[old], { o, s, a, b, side: null }); return old; }
  const id = nid(d); d.bonds[id] = { a, b, o, s, side: null, ...more }; return id;
}
export const addArrow = (d, o) => { const id = nid(d); d.arrows[id] = o; return id; };
export const addText = (d, x, y, s, o = {}) => { const id = nid(d); d.texts[id] = { x, y, s, al: 'c', ...o }; return id; };
export const addBracket = (d, o) => { const id = nid(d); d.brackets[id] = { t: 'ts', ids: [], r: null, sup: '‡', sub: '', q: 0, ...o }; return id; };
export const addCycle = (d, o) => { const id = nid(d); d.cycles[id] = { x: 0, y: 0, r: 80, n: 4, a0: -90, dir: 1, mid: '', steps: [], ...o }; fixSteps(d.cycles[id]); return id; };
export const fixSteps = c => { while (c.steps.length < c.n) c.steps.push({ i: '', o: '', l: '' }); c.steps.length = c.n; };

// ---------------------------------------------------------------- Look things up
export function adjacency(d) {
  const adj = {}; for (const id in d.atoms) adj[id] = [];
  for (const id in d.bonds) { const b = d.bonds[id]; if (adj[b.a] && adj[b.b]) { adj[b.a].push({ id: b.b, bond: id }); adj[b.b].push({ id: b.a, bond: id }); } }
  return adj;
}
export function bondBetween(d, a, b) { for (const id in d.bonds) { const e = d.bonds[id]; if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return id; } return null; }
export const bondsOf = (d, a) => Object.keys(d.bonds).filter(id => d.bonds[id].a === a || d.bonds[id].b === a);
export function component(d, start, adj = adjacency(d)) {
  const seen = new Set(), st = [].concat(start).filter(i => adj[i]); st.forEach(i => seen.add(i));
  while (st.length) for (const n of adj[st.pop()]) if (!seen.has(n.id)) { seen.add(n.id); st.push(n.id); }
  return seen;
}
export function components(d) { const adj = adjacency(d), left = new Set(Object.keys(d.atoms)), out = []; for (const a of left) { const c = component(d, a, adj); c.forEach(x => left.delete(x)); out.push(c); } return out; }
export const bondOrder = b => b.s === 'dative' ? 0 : b.s === 'dash' ? b.o - 0.5 : b.o;
export function orderAt(d, id, adj) { return adj[id].reduce((s, n) => s + bondOrder(d.bonds[n.bond]), 0); }
export const count = (a, k) => a.marks.filter(m => m.k === k).length;
/** Hydrogens shown or implied on an atom. */
export function hCount(d, id, adj) {
  const a = d.atoms[id]; if (a.h != null) return a.h;
  const lp = count(a, 'lp'), order = orderAt(d, id, adj);
  // a neutral carbon with a pair is a carbene, a neutral nitrogen with two pairs a nitrene
  const extra = a.q === 0 && a.t === 'C' && lp ? 1 : a.q === 0 && a.t === 'N' && lp > 1 ? 1 : a.q === 0 && a.t === 'O' && lp > 2 ? 1 : 0;
  return implicitH(a.t, a.q, order, count(a, 'rad'), extra);
}
export function expectedPairs(d, id, adj) {
  const a = d.atoms[id], el = valences(a.t, 0) ? a.t : coreElement(a.t); if (!el) return a.q < 0 ? 1 : 0; if (isMetal(el)) return 0;   // Nu-, LG-
  if (el !== a.t) { const n = { O: 2, S: 2, N: 1, P: 1 }[el]; return n == null ? 0 : /^(CN|NC|NO\d|P[OF]\d)$/.test(a.t) ? n : Math.max(0, Math.min(el === 'O' || el === 'S' ? 3 : 2, n - a.q)); }   // HO- has three, NH4+ none; in CN- the charge is not on N
  return Math.min(4, lonePairs(a.t, a.q, orderAt(d, id, adj), hCount(d, id, adj), count(a, 'rad')));
}
const RING = new Map();
/** Smallest rings (up to 8 atoms) through each bond, as lists of atom ids. */
export function rings(d) {
  const key = Object.values(d.bonds).map(b => b.a + '-' + b.b).join(); if (RING.has(key)) return RING.get(key);
  const adj = adjacency(d), seen = new Set(), out = [];
  for (const id in d.bonds) {
    const { a, b } = d.bonds[id]; if (d.bonds[id].s === 'dash') continue;
    const from = { [a]: null }; let q = [a], hit = false;
    for (let k = 0; k < 8 && q.length && !hit; k++) { const nx = []; for (const x of q) for (const n of adj[x]) if (n.bond !== id && !(n.id in from) && d.bonds[n.bond].s !== 'dash') { from[n.id] = x; if (n.id === b) { hit = true; break; } nx.push(n.id); } q = nx; }
    if (!hit) continue;
    const r = []; for (let x = b; x != null; x = from[x]) r.push(x);
    const k = r.slice().sort().join(); if (r.length <= 8 && !seen.has(k)) { seen.add(k); out.push(r); }
  }
  if (RING.size > 60) RING.clear(); RING.set(key, out); return out;
}

// ---------------------------------------------------------------- Where the next bond goes
const crowd = (d, p, skip) => { let s = 0; for (const id in d.atoms) if (!skip.includes(id)) { const r = dist(p, d.atoms[id]); if (r < L * 1.6) s += (L * 1.6 - r); } return s; };
/** Directions (degrees) a new bond from this atom would normally take, best first. */
export function sproutAngles(d, id, adj = adjacency(d), order = 1) {
  const a = d.atoms[id], ns = adj[id].map(n => d.atoms[n.id]), dirs = ns.map(n => angleOf(a, n));
  const near = x => crowd(d, polar(a, x, L), [id]);
  if (!dirs.length) return a.t === 'C' ? [-30, 30, 210, 150, -90, 90] : [0, 180, -90, 90, -30, 30];
  if (dirs.length === 1) {
    const b = d.bonds[adj[id][0].bond], linear = b.o === 3 || order === 3 || (b.o === 2 && order === 2);
    if (linear) return [dirs[0] + 180];
    const c = [dirs[0] + 120, dirs[0] - 120], other = adj[id][0].id;
    // continue the zigzag: point the same way as a bond on the far atom
    const far = adj[other].filter(n => n.id !== id).map(n => angleOf(d.atoms[other], d.atoms[n.id]));
    const score = x => near(x) * 4 + (far.length ? Math.min(...far.map(f => angDiff(f, x + 180))) / 10 : (1 - Math.abs(Math.cos(rad(x)))) * 3 + (Math.cos(rad(x)) * Math.cos(rad(dirs[0])) > 0.1 ? 3 : 0) + (Math.cos(rad(x)) < -0.1 ? 0.5 : 0));
    return c.sort((p, q) => score(p) - score(q)).concat(dirs[0] + 180);
  }
  const s = dirs.map(x => ((x % 360) + 360) % 360).sort((p, q) => p - q);
  const gaps = s.map((x, i) => { const n = s[(i + 1) % s.length], g = ((n - x + 360) % 360) || 360; return { g, mid: x + g / 2 }; }).sort((p, q) => q.g - p.g);
  const out = [];
  for (const g of gaps) { if (dirs.length === 2 && Math.abs(g.g - 240) < 2) out.push(g.mid); else if (g.g > 235) out.push(g.mid, g.mid - 30, g.mid + 30); else out.push(g.mid); }
  return out.map((x, i) => [x, i + near(x) * 0.25]).sort((p, q) => p[1] - q[1]).map(p => p[0]);
}
/** Snap a dragged bond direction: natural angles pull hardest, then 30 degree steps, then 15. */
export function snapAngle(d, id, ang, adj, order) {
  const c = []; for (let k = -180; k < 180; k += 15) c.push([k, k % 30 ? 0 : 4]);
  if (id && adj[id].length) for (const x of sproutAngles(d, id, adj, order)) c.push([x, 9]);
  return norm180(c.sort((p, q) => (angDiff(p[0], ang) - p[1]) - (angDiff(q[0], ang) - q[1]))[0][0]);
}
export const atomAt = (d, p, tol = 2.4, skip = null) => { let best = null, bd = tol; for (const id in d.atoms) { if (skip && skip.has(id)) continue; const r = dist(p, d.atoms[id]); if (r < bd) { bd = r; best = id; } } return best; };

/** Turn the four branches of a crowded sp3 centre to 90 degrees apart, keeping `keep` where it is. */
export function crossOut(d, id, keep) {
  const adj = adjacency(d); if (adj[id].length !== 4 || rings(d).some(r => r.includes(id))) return;
  const c = d.atoms[id], ns = adj[id].map(n => ({ id: n.id, a: angleOf(c, d.atoms[n.id]) })).sort((p, q) => p.a - q.a), k = Math.max(0, ns.findIndex(n => n.id === keep));
  const cut = { ...adj, [id]: [] };
  ns.forEach((n, i) => { const turn = norm180(ns[k].a + 90 * ((i - k + 4) % 4) - n.a); if (Math.abs(turn) > 0.5) transform(d, { atoms: component(d, n.id, cut), arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set() }, rotator(c, turn), { turn }); });
}

// ---------------------------------------------------------------- Delete and merge
export function removeAtom(d, id) {
  for (const b of bondsOf(d, id)) removeBond(d, b);
  delete d.atoms[id]; dropAnchors(d);
}
export function removeBond(d, id) { delete d.bonds[id]; dropAnchors(d); }
const anchorOk = (d, t) => t.t === 'pt' || (t.t === 'bond' ? !!d.bonds[t.id] : t.t === 'gap' ? !!(d.atoms[t.a] && d.atoms[t.b]) : t.t === 'mark' ? !!d.atoms[t.id] : !!d.atoms[t.id]);
/** Curly arrows whose source or target is gone go too; brackets forget missing atoms. */
export function dropAnchors(d) {
  for (const id in d.arrows) { const a = d.arrows[id]; if (a.k === 'push' && !(anchorOk(d, a.from) && anchorOk(d, a.to))) delete d.arrows[id]; }
  for (const id in d.brackets) { const b = d.brackets[id]; if (b.ids.length) { b.ids = b.ids.filter(i => d.atoms[i]); if (!b.ids.length && !b.r) delete d.brackets[id]; } }
}
export function mergeAtoms(d, keep, gone) {
  if (keep === gone || !d.atoms[keep] || !d.atoms[gone]) return;
  const k = d.atoms[keep], g = d.atoms[gone];
  if (k.t === 'C' && g.t !== 'C') { k.t = g.t; k.h = g.h; }
  if (!k.q) k.q = g.q; k.marks.push(...g.marks);
  for (const id of bondsOf(d, gone)) {
    const b = d.bonds[id], o = b.a === gone ? b.b : b.a, twin = bondBetween(d, keep, o);
    if (o === keep) { reAnchor(d, id, null); delete d.bonds[id]; }
    else if (twin && twin !== id) { d.bonds[twin].o = Math.max(d.bonds[twin].o, b.o); reAnchor(d, id, twin); delete d.bonds[id]; }
    else if (b.a === gone) b.a = keep; else b.b = keep;
  }
  for (const a of Object.values(d.arrows)) if (a.k === 'push') for (const e of [a.from, a.to]) { if ((e.t === 'atom' || e.t === 'mark') && e.id === gone) { e.id = keep; if (e.t === 'mark') e.t = 'atom'; } if (e.t === 'gap') { if (e.a === gone) e.a = keep; if (e.b === gone) e.b = keep; } }
  for (const b of Object.values(d.brackets)) b.ids = [...new Set(b.ids.map(i => i === gone ? keep : i))];
  delete d.atoms[gone]; dropAnchors(d);
}
function reAnchor(d, from, to) { for (const a of Object.values(d.arrows)) if (a.k === 'push') for (const e of [a.from, a.to]) if (e.t === 'bond' && e.id === from && to) e.id = to; }
/** Fuse atoms in `moved` that landed on other atoms. */
export function mergeOverlaps(d, moved, tol = 2.4) { const m = new Set(moved); let n = 0; for (const id of moved) { if (!d.atoms[id]) continue; const o = atomAt(d, d.atoms[id], tol, m); if (o) { mergeAtoms(d, o, id); n++; } } return n; }

// ---------------------------------------------------------------- Rings and chains
export const ringRadius = n => L / (2 * Math.sin(Math.PI / n));
/** Corner points of an n-ring with corner 0 at angle a0 around c. */
export const ringPoints = (c, n, a0) => Array.from({ length: n }, (_, i) => polar(c, a0 + 360 * i / n, ringRadius(n)));
const CHAIR = (() => { const u = [unit(P(0.64, -0.77)), unit(P(0.97, 0.26)), unit(P(0.94, -0.34))].map(v => mul(v, L)); const p = [P(0, 0)]; for (const v of [u[0], u[1], u[2], mul(u[0], -1), mul(u[1], -1)]) p.push(add(p[p.length - 1], v)); const m = p.reduce((s, q) => add(s, mul(q, 1 / 6)), P(0, 0)); return p.map(q => sub(q, m)); })();
/** kind: {n, arom?, dbl?:[bond indexes], chair?} */
export function placeRing(d, pts, kind) {
  const ids = pts.map(p => atomAt(d, p) ?? addAtom(d, p.x, p.y)), n = ids.length;
  const fresh = ids.map((a, i) => !bondBetween(d, a, ids[(i + 1) % n]));
  ids.forEach((a, i) => { if (fresh[i]) addBond(d, a, ids[(i + 1) % n]); });
  if (kind.arom || kind.dbl) {
    const adj = adjacency(d), bid = ids.map((a, i) => bondBetween(d, a, ids[(i + 1) % n]));
    const sets = kind.arom ? [[0, 2, 4], [1, 3, 5]] : Array.from({ length: n }, (_, r) => kind.dbl.map(i => (i + r) % n));
    // keep existing bonds as they are; choose the alternation that leaves the fewest strained atoms
    const cost = set => { let c = 0; ids.forEach((a, i) => { const p = (i + n - 1) % n; let dbl = 0; for (const x of adj[a]) { const k = bid.indexOf(x.bond); const o = k >= 0 && fresh[k] ? (set.includes(k) ? 2 : 1) : d.bonds[x.bond].o; if (o > 1) dbl++; } if (dbl > 1) c += 10; if (dbl === 0) c += kind.arom ? 3 : 0; }); return c; };
    const best = sets.map(s => [cost(s), s]).sort((a, b) => a[0] - b[0])[0][1];
    for (const i of best) if (fresh[i]) d.bonds[bid[i]].o = 2;
  }
  return ids;
}
export const ringOnPoint = (c, kind, turn = 0) => kind.chair ? CHAIR.map(p => add(c, turn ? rotP(p, turn) : p)) : ringPoints(c, kind.n, (kind.n === 4 ? -45 : -90) + turn);
const rotP = (p, a) => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
export function ringOnAtom(d, id, kind, ang) {
  const a = d.atoms[id];
  if (kind.chair) { const k = Math.cos(rad(ang)) < 0 ? 3 : 0; return CHAIR.map(p => add(a, sub(p, CHAIR[k]))); }
  return ringPoints(polar(a, ang, ringRadius(kind.n)), kind.n, ang + 180);
}
export function ringOnBond(d, bid, kind, toward) {
  const b = d.bonds[bid]; let A = d.atoms[b.a], B = d.atoms[b.b]; const m = mix(A, B, 0.5), v = unit(sub(B, A)); let n = perp(v);
  const n0 = kind.n;
  if (!toward) { const adj = adjacency(d), side = s => [...adj[b.a], ...adj[b.b]].filter(x => x.bond !== bid).reduce((t, x) => t + (dot(sub(d.atoms[x.id], m), mul(n, s)) > 1 ? 1 : 0), 0) + crowd(d, add(m, mul(n, s * L)), [b.a, b.b]) * 0.1; if (side(1) > side(-1)) n = mul(n, -1); }
  else if (dot(sub(toward, m), n) < 0) n = mul(n, -1);
  const c = add(m, mul(n, ringRadius(n0) * Math.cos(Math.PI / n0))), a0 = angleOf(c, A), a1 = angleOf(c, B), dir = norm180(a1 - a0) > 0 ? 1 : -1;
  return Array.from({ length: n0 }, (_, i) => polar(c, a0 + dir * 360 * i / n0, ringRadius(n0)));
}
/** Zigzag points from `a` towards `p` (start point excluded). */
export function chainPoints(a, p, ang, flipped, max = 40) {
  const n = Math.max(1, Math.min(max, Math.round(dist(a, p) / (L * Math.cos(rad(30)))))), out = []; let q = a;
  for (let i = 0; i < n; i++) { q = polar(q, ang + ((i % 2 === 0) !== flipped ? -30 : 30), L); out.push(q); }
  return out;
}

// ---------------------------------------------------------------- Move, turn, mirror
const ENDS = a => [a.from, a.to];
const anchorAtoms = (d, e) => e.t === 'bond' ? (d.bonds[e.id] ? [d.bonds[e.id].a, d.bonds[e.id].b] : []) : e.t === 'gap' ? [e.a, e.b] : e.t === 'pt' ? [] : [e.id];
/** Everything a selection drags along: {atoms:Set, arrows, texts, brackets, cycles}. */
export function reach(d, sel) {
  const r = { atoms: new Set(), arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set() };
  for (const s of sel) {
    const k = s[0], id = s.slice(1).split(':')[0];
    if (k === 'a') d.atoms[id] && r.atoms.add(id);
    else if (k === 'b') { const b = d.bonds[id]; if (b) { r.atoms.add(b.a); r.atoms.add(b.b); } }
    else if (k === 'r') d.arrows[id] && r.arrows.add(id);
    else if (k === 't') d.texts[id] && r.texts.add(id);
    else if (k === 'k') d.brackets[id] && r.brackets.add(id);
    else if (k === 'y') d.cycles[id] && r.cycles.add(id);
  }
  for (const id of r.brackets) d.brackets[id].ids.forEach(i => component(d, i).forEach(x => r.atoms.add(x)));
  return r;
}
/** Apply a point map to what `r` holds. opt.turn: degrees added to angles; opt.mirror: 'x' | 'y'. */
export function transform(d, r, f, opt = {}) {
  const turn = a => a == null ? a : opt.mirror === 'x' ? norm180(180 - a) : opt.mirror === 'y' ? norm180(-a) : norm180(a + (opt.turn || 0));
  const set = o => { const p = f(P(o.x, o.y)); o.x = p.x; o.y = p.y; };
  for (const id of r.atoms) { const a = d.atoms[id]; set(a); if (opt.turn || opt.mirror) { a.marks.forEach(m => { m.a = turn(m.a); }); if (a.qa != null) a.qa = turn(a.qa); if (a.ox && a.ox.a != null) a.ox.a = turn(a.ox.a); } }
  if (opt.mirror) for (const b of Object.values(d.bonds)) if (r.atoms.has(b.a) && r.atoms.has(b.b)) { if (b.s === 'wedge') b.s = 'hash'; else if (b.s === 'hash') b.s = 'wedge'; if (b.side) b.side = -b.side; }
  for (const id in d.arrows) {
    const a = d.arrows[id];
    if (a.k === 'push') {
      const both = ENDS(a).every(e => e.t === 'pt' ? r.arrows.has(id) : anchorAtoms(d, e).length && anchorAtoms(d, e).every(i => r.atoms.has(i)));
      if (both) a.c = a.c.map(f);
      if (r.arrows.has(id) || both) ENDS(a).forEach(e => { if (e.t === 'pt') set(e); });
    } else if (r.arrows.has(id)) { set(a); a.ang = turn(a.ang); }
  }
  for (const id of r.texts) set(d.texts[id]);
  for (const id of r.brackets) { const b = d.brackets[id]; if (b.r && !b.ids.length) { const p = f(P(b.r.x0, b.r.y0)), q = f(P(b.r.x1, b.r.y1)); b.r = { x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) }; } }
  for (const id of r.cycles) { const c = d.cycles[id]; set(c); if (opt.turn) c.a0 += opt.turn; }
}
export const rotator = (c, a) => { const co = Math.cos(rad(a)), s = Math.sin(rad(a)); return p => ({ x: c.x + (p.x - c.x) * co - (p.y - c.y) * s, y: c.y + (p.x - c.x) * s + (p.y - c.y) * co }); };

export function removeSel(d, sel) {
  for (const s of sel) if (s[0] === 'm') removeMark(d, s);
  for (const s of sel) { const k = s[0], id = s.slice(1); if (k === 'r') delete d.arrows[id]; else if (k === 't') delete d.texts[id]; else if (k === 'k') delete d.brackets[id]; else if (k === 'y') delete d.cycles[id]; else if (k === 'b' && d.bonds[id]) removeBond(d, id); }
  for (const s of sel) if (s[0] === 'a' && d.atoms[s.slice(1)]) removeAtom(d, s.slice(1));
}
/** A skeletal carbon that has just lost its last bond is only a stray point; a CH4 placed on purpose stays. */
export function tidyStrays(d, linked) { const adj = adjacency(d); for (const id in d.atoms) { if (!linked.has(id)) continue; const a = d.atoms[id]; if (!adj[id].length && a.t === 'C' && !a.show && !a.q && !a.marks.length && !a.ox) removeAtom(d, id); } }
/** 'm12:0' = mark 0 on atom 12, 'm12:q' = its charge, 'm12:ox' = its oxidation state. */
export function removeMark(d, s) {
  const [id, i] = s.slice(1).split(':'), a = d.atoms[id]; if (!a) return;
  if (i === 'q') a.q = 0; else if (i === 'ox') delete a.ox; else dropMark(d, id, +i);
}
export function dropMark(d, id, i) {
  d.atoms[id].marks.splice(i, 1);
  for (const r of Object.values(d.arrows)) if (r.k === 'push') for (const e of ENDS(r)) if (e.t === 'mark' && e.id === id) { if (e.i === i) { e.t = 'atom'; delete e.i; } else if (e.i > i) e.i--; }
}
/** Copy what a selection reaches, shifted; returns the new selection. */
export function duplicate(d, r, dx, dy) {
  const m = {}, bm = {}, out = new Set();
  for (const id of r.atoms) { const n = nid(d); d.atoms[n] = clone(d.atoms[id]); d.atoms[n].x += dx; d.atoms[n].y += dy; m[id] = n; out.add('a' + n); }
  for (const id of Object.keys(d.bonds)) { const b = d.bonds[id]; if (m[b.a] && m[b.b]) { const n = nid(d); d.bonds[n] = { ...clone(b), a: m[b.a], b: m[b.b] }; bm[id] = n; } }
  const mv = o => { o.x += dx; o.y += dy; return o; };
  const re = e => { const c = clone(e); if (c.t === 'pt') return mv(c); if (c.t === 'bond') { c.id = bm[c.id]; return c.id ? c : null; } if (c.t === 'gap') { c.a = m[c.a]; c.b = m[c.b]; return c.a && c.b ? c : null; } c.id = m[c.id]; return c.id ? c : null; };
  for (const id of Object.keys(d.arrows)) {
    const a = d.arrows[id];
    if (a.k === 'push') { if (r.skipPush) continue; const f = re(a.from), t = re(a.to); if (f && t && (r.arrows.has(id) || (a.from.t !== 'pt' || a.to.t !== 'pt'))) { const n = nid(d); d.arrows[n] = { ...clone(a), from: f, to: t, c: a.c.map(p => P(p.x + dx, p.y + dy)) }; out.add('r' + n); } }
    else if (r.arrows.has(id)) { const n = nid(d); d.arrows[n] = mv(clone(a)); out.add('r' + n); }
  }
  for (const id of r.texts) { const n = nid(d); d.texts[n] = mv(clone(d.texts[id])); out.add('t' + n); }
  for (const id of Object.keys(d.brackets)) { const b = d.brackets[id]; if (r.brackets.has(id) || (b.ids.length && b.ids.every(i => m[i]))) { const n = nid(d), c = clone(b); c.ids = c.ids.map(i => m[i]).filter(Boolean); if (c.r) c.r = { x0: c.r.x0 + dx, x1: c.r.x1 + dx, y0: c.r.y0 + dy, y1: c.r.y1 + dy }; d.brackets[n] = c; out.add('k' + n); } }
  for (const id of r.cycles) { const n = nid(d); d.cycles[n] = mv(clone(d.cycles[id])); out.add('y' + n); }
  return out;
}

// ---------------------------------------------------------------- Clean up
/** Pull a structure back to the template: 14.4 pt bonds, 120 degree chains, regular rings, 30 degree orientation. */
export function cleanUp(d, atoms) {
  const adj = adjacency(d), ids = [...atoms], rs = rings(d), pos = Object.fromEntries(ids.map(i => [i, P(d.atoms[i].x, d.atoms[i].y)]));
  if (ids.length < 2) return;
  const c0 = ids.reduce((s, i) => add(s, mul(pos[i], 1 / ids.length)), P(0, 0));
  const inner = (x, a, b) => { const r = rs.find(q => q.includes(x) && q.includes(a) && q.includes(b) && nextTo(q, x, a) && nextTo(q, x, b)); return r ? 180 - 360 / r.length : null; };
  const pairs = [];                               // 1-3 distances that encode the angles
  for (const x of ids) {
    const ns = adj[x].map(n => n.id).filter(i => pos[i]); if (ns.length < 2) continue;
    const ord = ns.map(n => [angleOf(pos[x], pos[n]), n]).sort((p, q) => p[0] - q[0]).map(p => p[1]), k = ord.length;
    const link = ord.map((n, i) => [n, ord[(i + 1) % k]]).slice(0, k === 2 ? 1 : k);
    const fixed = link.map(([p, q]) => inner(x, p, q)), used = fixed.reduce((s, f) => s + (f || 0), 0), free = fixed.filter(f => !f).length;
    const linear = k === 2 && !fixed[0] && adj[x].reduce((s, n) => s + (d.bonds[n.bond].o - 1), 0) >= 2;
    link.forEach(([p, q], i) => { const ang = fixed[i] ?? (k === 2 ? (linear ? 180 : partialLine(d, adj, x) ? 180 : 120) : (360 - used) / free); if (ang <= 181) pairs.push([p, q, 2 * L * Math.sin(rad(Math.min(ang, 180) / 2))]); });
  }
  const bonds = Object.values(d.bonds).filter(b => pos[b.a] && pos[b.b]).map(b => [b.a, b.b, L]);
  const near = new Set([...bonds, ...pairs].map(p => [p[0], p[1]].sort().join()));
  const pull = ([a, b, t], w) => { const v = sub(pos[b], pos[a]), l = len(v) || 0.01, k = (l - t) / l * 0.5 * w; pos[a] = add(pos[a], mul(v, k)); pos[b] = sub(pos[b], mul(v, k)); };
  for (let it = 0; it < 500; it++) {
    pairs.forEach(p => pull(p, 0.6));
    if (it < 400) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const a = ids[i], b = ids[j]; if (near.has([a, b].sort().join())) continue; if (dist(pos[a], pos[b]) < L * 0.95) pull([a, b, L * 0.95], 0.3); }
    bonds.forEach(p => pull(p, 1));
  }
  // turn so that most bonds sit on 30 degree steps
  let best = 0, bs = Infinity;
  for (let t = -15; t < 15; t += 0.25) { const s = bonds.reduce((q, [a, b]) => { const x = ((angleOf(pos[a], pos[b]) + t) % 30 + 30) % 30; return q + Math.min(x, 30 - x); }, 0) + Math.abs(t) * 0.02; if (s < bs) { bs = s; best = t; } }
  const c1 = ids.reduce((s, i) => add(s, mul(pos[i], 1 / ids.length)), P(0, 0)), f = rotator(c1, best), sh = sub(c0, c1);
  for (const i of ids) { const p = add(f(pos[i]), sh); d.atoms[i].x = p.x; d.atoms[i].y = p.y; }
}
const nextTo = (r, a, b) => { const i = r.indexOf(a), j = r.indexOf(b), n = r.length; return i >= 0 && j >= 0 && (Math.abs(i - j) === 1 || Math.abs(i - j) === n - 1); };
const partialLine = (d, adj, x) => adj[x].length === 2 && adj[x].every(n => d.bonds[n.bond].s === 'dash');

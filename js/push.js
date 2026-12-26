// Curly arrows: what a finger can snap to, a well-shaped default arrow, and what the arrows do to the electrons.
import { TEMPLATE } from './template.js';
import { P, add, sub, mul, dist, mix, unit, perp, polar, angleOf, angDiff, sampleCurve, boxDist, segDist, arcCurve, curveAt, backFromEnd, smoothStroke, emptyBox, growBox, boxMid, boxesHit, pad } from './geom.js';
import { buildScene, pushCurve, anchorPoint } from './scene.js';
import { adjacency, component, addBond, addArrow, addText, bondBetween, duplicate, transform, sproutAngles, hCount, cleanUp, count, dropAnchors, rotator, crossOut, L } from './model.js';

// ---------------------------------------------------------------- Snapping
/** Best anchor near p. role 'from' favours electrons; role 'to' favours atoms, bonds and the gap between two atoms. */
export function snapAnchor(d, g, p, reach, role, e = 2, from = null) {
  const c = []; const put = (a, q, w = 1) => { const r = dist(p, q) / w; if (r < reach) c.push({ a, q, r }); };
  for (const id in d.atoms) {
    const a = d.atoms[id];
    if (from && from.t === 'atom' && from.id === id) continue;
    put({ t: 'atom', id }, a, role === 'to' ? 1.05 : 0.9);
    if (role === 'from') for (const m of g.marks[id] || []) { if (m.k === 'lp') put({ t: 'mark', id, i: m.i }, m, e === 2 ? 1.5 : 1.1); else if (m.k === 'rad') put({ t: 'mark', id, i: m.i }, m, e === 1 ? 1.8 : 1.1); }
  }
  for (const id in d.bonds) { if (from && from.t === 'bond' && from.id === id) continue; const b = d.bonds[id], A = d.atoms[b.a], B = d.atoms[b.b], m = mix(A, B, 0.5); put({ t: 'bond', id }, m, role === 'from' ? (b.o > 1 ? 1.15 : 0.95) : 0.9); }
  if (role === 'to' && !c.some(x => x.r < reach * 0.45)) { // the space where a new bond will form
    const near = Object.keys(d.atoms).filter(i => dist(d.atoms[i], p) < L * 2.4);
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const A = d.atoms[near[i]], B = d.atoms[near[j]], D = dist(A, B); if (D > L * 1.25 && D < L * 4 && !g.adj[near[i]].some(n => n.id === near[j] || g.adj[n.id].some(k => k.id === near[j]))) put({ t: 'gap', a: near[i], b: near[j] }, mix(A, B, 0.5), 0.5); }
  }
  c.sort((x, y) => x.r - y.r); return c[0] || null;
}
/** An arrow that starts on an atom should start on its lone pair (or radical) that faces the way it leaves. */
export function electronSource(d, g, from, e, toward) {
  if (from.t !== 'atom') return from;
  const ms = (g.marks[from.id] || []).filter(m => e === 1 ? m.k === 'rad' : m.k === 'lp'), pool = ms.length ? ms : (g.marks[from.id] || []).filter(m => m.k === 'lp'); if (!pool.length) return from;
  const a = d.atoms[from.id], w = angleOf(a, toward), m = pool.slice().sort((x, y) => angDiff(x.ang, w) - angDiff(y.ang, w))[0]; return { t: 'mark', id: from.id, i: m.i };
}

// ---------------------------------------------------------------- A good arrow from two taps
function obstacles(d, g, a) {
  const boxes = [], lines = [], ids = new Set([a.from, a.to].filter(e => e.t === 'atom').map(e => e.id));
  for (const id in d.atoms) { const lab = g.labels[id]; if (lab && !ids.has(id)) lab.rects.forEach(b => boxes.push([b, 1])); for (const m of g.marks[id]) if (!(a.from.t === 'mark' && a.from.id === id && a.from.i === m.i)) boxes.push([m.box, 1.3]); }
  for (const id in d.bonds) if (!(a.from.t === 'bond' && a.from.id === id) && !(a.to.t === 'bond' && a.to.id === id)) lines.push([d.atoms[d.bonds[id].a], d.atoms[d.bonds[id].b]]);
  const curves = Object.keys(g.curve).map(id => sampleCurve(g.curve[id], 12)); return { boxes, lines, curves };
}
function rate(d, g, a, ob, h) {
  const { cut } = pushCurve(d, g, a), s = sampleCurve(cut, 24); let c = 0, l = 0;
  s.forEach((p, i) => {
    if (i) l += dist(p, s[i - 1]); const near = i / s.length;
    for (const [b, w] of ob.boxes) { const r = boxDist(p, b); if (r < 1.6) c += w * (1.6 - r) * 0.5; }
    if (near > 0.06 && near < 0.97) for (const [x, y] of ob.lines) { const r = segDist(p, x, y); if (r < 1.8) c += (1.8 - r) * 0.4; }
    for (const q of ob.curves) for (const z of q) { const r = dist(p, z); if (r < 2.2) c += (2.2 - r) * 0.06; }
  });
  if (l < 17) c += (17 - l) * 0.35; if (a.from.t === 'mark') { const q = anchorPoint(d, g, a.from), off = dist(cut[0], q); if (off > 3.9) c += (off - 3.9) * 1.2; const own = g.labels[a.from.id]; if (own) s.forEach(p => { for (const b of own.rects) { const r = boxDist(p, b); if (r < 1.2) c += (1.2 - r) * 0.35; } }); } const e = s.length - 1, bk = curveAt(cut, backFromEnd(cut, 6.5)), b2 = curveAt(cut, backFromEnd(cut, 12)); if (l > 13) { const turn = angDiff(angleOf(bk, s[e]), angleOf(b2, bk)); if (turn > 38) c += (turn - 38) / 22; } const top = s[Math.floor(s.length / 2)], mid = mix(s[0], s[s.length - 1], 0.5);
  return c + (top.y > mid.y ? 0.6 : 0) + h;
}
/** A lone pair nobody has placed by hand may turn towards the arrow that is about to leave it. */
export function facePair(d, id, toward) {
  const g = buildScene(d), a = d.atoms[id], free = (g.marks[id] || []).filter(m => m.k === 'lp'); if (free.length !== 1 || a.marks[free[0].i].a != null) return;
  const w = angleOf(a, toward); if (angDiff(free[0].ang, w) < 100) return;
  const lab = g.labels[id], busy = g.adj[id].map(n => angleOf(a, d.atoms[n.id])); if (lab && lab.tail) { if (lab.box.x1 - lab.core.box.x1 > 2) busy.push(0); if (lab.core.box.x0 - lab.box.x0 > 2) busy.push(180); if (lab.stack) busy.push(lab.stack === 'down' ? 90 : -90); }
  const ok = [-90, 90, 0, 180, -45, 45, -135, 135].filter(x => busy.every(b => angDiff(b, x) > 58)).sort((x, y) => angDiff(x, w) - angDiff(y, w)); if (ok.length) a.marks[free[0].i].a = ok[0];
}
/** Shape an arrow between two anchors: arches clear of labels, dots, bonds and other arrows. */
export function autoArrow(d, g, from, to, e = 2) {
  const srcs = from.t === 'atom' ? (g.marks[from.id] || []).filter(m => e === 1 ? m.k === 'rad' : m.k === 'lp').map(m => ({ t: 'mark', id: from.id, i: m.i })) : []; if (!srcs.length) srcs.push(from);
  let best = null;
  for (const f of srcs) {
    const A = anchorPoint(d, g, f), B = anchorPoint(d, g, to), l = dist(A, B), v = l > 0.1 ? unit(sub(B, A)) : P(1, 0), n = perp(v), ob = obstacles(d, g, { from: f, to });
    const tries = [];
    for (const s of [-1, 1]) {
      if (l > 20) for (const b of [0.16, 0.25, 0.34, 0.42, 0.55, 0.72]) tries.push([arcCurve(A, B, s * b), Math.abs(b - 0.4) * 1.6 + Math.max(0, b - 0.5) * 9]);
      else for (const h of [10, 13, 16, 20]) for (const lean of [-6, 0, 5, 10, 16]) for (const back of [0, 4, 9]) tries.push([[A, add(add(A, mul(n, s * h * 1.25)), mul(v, -back)), add(add(B, mul(n, s * h * 1.25)), mul(v, lean)), B], Math.abs(h - 13) * 0.05 + Math.abs(lean - 3) * 0.03 + back * 0.02]);
    }
    for (const [c, h] of tries) { const a = { k: 'push', e, from: f, to, c }, r = rate(d, g, a, ob, h); if (!best || r < best.r) best = { r, a }; }
  }
  return best.a;
}
/** A finger stroke becomes an arrow: ends on its anchors, shape from the smoothed stroke. */
export function strokeArrow(d, g, raw, from, to, e, arc) {
  const A = anchorPoint(d, g, from), B = anchorPoint(d, g, to), c = smoothStroke(raw, A, B, { arc }); return { k: 'push', e, from, to, c };
}

// ---------------------------------------------------------------- What the arrows do
const atomsOf = (d, e) => e.t === 'bond' ? [d.bonds[e.id].a, d.bonds[e.id].b] : e.t === 'gap' ? [e.a, e.b] : e.t === 'pt' ? [] : [e.id];
/** The arrows drawn on the same species as `seed` (or on the most recently drawn arrow's species), and those species' atoms. */
export function stepGroup(d, seed) {
  const all = Object.keys(d.arrows).filter(i => d.arrows[i].k === 'push' && d.arrows[i].e && d.arrows[i].from.t !== 'pt' && d.arrows[i].to.t !== 'pt'); if (!all.length) return null;
  const adj = adjacency(d), start = seed && seed.size ? all.find(i => [...atomsOf(d, d.arrows[i].from), ...atomsOf(d, d.arrows[i].to)].some(x => component(d, seed, adj).has(x))) : all[all.length - 1]; if (!start) return null;
  let atoms = component(d, [...atomsOf(d, d.arrows[start].from), ...atomsOf(d, d.arrows[start].to)], adj), use = new Set([start]);
  for (let grew = true; grew;) { grew = false; for (const i of all) if (!use.has(i)) { const t = [...atomsOf(d, d.arrows[i].from), ...atomsOf(d, d.arrows[i].to)]; if (t.some(x => atoms.has(x))) { use.add(i); atoms = new Set([...atoms, ...component(d, t, adj)]); grew = true; } } }
  return { arrows: [...use], atoms };
}
/** Electron bookkeeping for a set of arrows. Returns {ord: Map(pair -> change), nb: {atom: change}, used} or {error}. */
export function electronMoves(d, ids) {
  const ord = new Map(), nb = {}, used = [], key = (a, b) => [a, b].sort().join('|');
  const bump = (a, b, x) => ord.set(key(a, b), (ord.get(key(a, b)) || 0) + x), hold = (a, x) => { nb[a] = (nb[a] || 0) + x; };
  const near = (pair, id) => dist(d.atoms[pair[0]], d.atoms[id]) <= dist(d.atoms[pair[1]], d.atoms[id]) ? pair[0] : pair[1];
  for (const i of ids) {
    const { from: f, to: t, e } = d.arrows[i], x = e === 1 ? 0.5 : 1;
    let srcs;                                      // atoms that can hold on to the moving electrons
    if (f.t === 'bond') { srcs = atomsOf(d, f); bump(srcs[0], srcs[1], -x); } else { srcs = [f.id]; hold(f.id, -e); if (f.t === 'mark') used.push({ id: f.id, i: f.i, e }); }
    if (t.t === 'atom' || t.t === 'mark') { if (srcs.includes(t.id)) { if (f.t !== 'bond') return { error: 'An arrow starts and ends on the same atom.' }; hold(t.id, e); } else { const s = srcs.length > 1 ? near(srcs, t.id) : srcs[0]; bump(s, t.id, x); } }
    else { const tt = atomsOf(d, t), s = srcs.find(q => tt.includes(q)); if (s) bump(s, tt[0] === s ? tt[1] : tt[0], x); else { const m = srcs.length > 1 ? near(srcs, tt[0]) : srcs[0]; bump(m, near(tt, m), x); } }
  }
  for (const [k, v] of ord) { if (Math.abs(v % 1) > 0.01) return { error: 'A bond is only half made or half broken. Fishhook arrows come in pairs.' }; const [a, b] = k.split('|'), id = bondBetween(d, a, b), now = id ? (d.bonds[id].s === 'dash' ? 0 : d.bonds[id].o) : 0; if (now + v < 0) return { error: 'An arrow takes electrons from a bond that is not there.' }; if (now + v > 3) return { error: 'An arrow makes a bond of order four.' }; }
  return { ord, nb, used };
}
/** Draw the product of the arrows to the right: copies the species, moves the electrons, adds the reaction arrow. */
export function nextStep(d, seed) {
  const grp = stepGroup(d, seed); if (!grp) return { error: 'Draw at least one curly arrow between atoms or bonds first.' };
  const mv = electronMoves(d, grp.arrows); if (mv.error) return mv;
  const g0 = buildScene(d), adj0 = g0.adj, h0 = {}; grp.atoms.forEach(i => { h0[i] = hCount(d, i, adj0); });
  const src = emptyBox(); g0.mols.filter(m => [...m.ids].some(i => grp.atoms.has(i))).forEach(m => growBox(src, m.box)); grp.arrows.forEach(i => growBox(src, g0.box['r' + i]));
  // copy atoms and bonds, keeping a map from old to new
  const before = new Set(Object.keys(d.atoms)), order = [...grp.atoms]; duplicate(d, { atoms: new Set(order), arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set(), skipPush: true }, 0, 0);
  const fresh = Object.keys(d.atoms).filter(i => !before.has(i)), m = Object.fromEntries(order.map((o, i) => [o, fresh[i]]));
  for (const id of Object.keys(d.brackets)) if (d.brackets[id].ids.some(i => fresh.includes(i))) delete d.brackets[id];
  const compOf = {}; { const adj = adjacency(d); fresh.forEach(i => { compOf[i] = [...component(d, i, adj)].sort()[0]; }); }
  const made = [];
  for (const { id, i, e } of mv.used.slice().sort((p, q) => q.i - p.i)) { const a = d.atoms[m[id]], k = a.marks[i]; if (!k) continue; if (k.k === 'lp' && e === 1) a.marks[i] = { k: 'rad', a: k.a }; else a.marks.splice(i, 1); }
  for (const [k, v] of mv.ord) { if (!v) continue; const [a, b] = k.split('|').map(x => m[x]), id = bondBetween(d, a, b), now = id && d.bonds[id].s !== 'dash' ? d.bonds[id].o : 0; if (now + v === 0) { if (id) delete d.bonds[id]; } else if (id) Object.assign(d.bonds[id], { o: now + v, side: null, s: d.bonds[id].s === 'dash' ? 'plain' : d.bonds[id].s }); else made.push([a, b, v]); }
  const dq = {}; for (const [k, v] of mv.ord) for (const x of k.split('|')) dq[x] = (dq[x] || 0) - v; for (const x in mv.nb) dq[x] = (dq[x] || 0) - mv.nb[x];
  for (const x of order) { const a = d.atoms[m[x]]; a.q += dq[x] || 0; if (dq[x]) a.qa = null; const gain = mv.nb[x] || 0; if (gain >= 2) a.marks.push({ k: 'lp', a: null }); if (gain === 1 || gain === 3) a.marks.push({ k: 'rad', a: null }); if (dq[x] || gain) a.marks.forEach(k => { k.a = null; }); if (count(a, 'rad') > 1) { a.marks = a.marks.filter(k => k.k !== 'rad'); a.marks.push({ k: 'lp', a: null }); } }
  // join the pieces: one new bond between two species brings them together rigidly, several are left to clean-up
  const links = {}; made.forEach(([a, b]) => { if (compOf[a] !== compOf[b]) { const k = [compOf[a], compOf[b]].sort().join(); links[k] = (links[k] || 0) + 1; } });
  const tidy = new Set();
  for (const [a, b, o] of made) {
    const adj = adjacency(d), cA = component(d, a, adj), same = cA.has(b), k = [compOf[a], compOf[b]].sort().join();
    if (!same && (links[k] || 1) === 1) {
      const cB = component(d, b, adj), [fix, mov, X, Y] = cA.size >= cB.size ? [a, b, cA, cB] : [b, a, cB, cA], dir = sproutAngles(d, fix, adj, o)[0], back = sproutAngles(d, mov, adj, o)[0], to = polar(d.atoms[fix], dir, L), r = { atoms: Y, arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set() };
      if (Y.size > 1) { const turn = dir + 180 - back; transform(d, r, rotator(d.atoms[mov], turn), { turn }); } const s = sub(to, d.atoms[mov]); transform(d, r, p => add(p, s));
    } else tidy.add(a);
    addBond(d, a, b, o);
    if (!same) { const g = buildScene(d); for (const x of [a, b]) { const ls = g.adj[x].map(n => g.labels[n.id]).filter(Boolean); if (ls.some((p, i) => ls.some((q, j) => j > i && boxesHit(pad(p.box, 1), q.box)))) { const off = n => { const r = ((angleOf(d.atoms[x], d.atoms[n.id]) % 90) + 90) % 90; return Math.min(r, 90 - r); }; crossOut(d, x, g.adj[x].slice().sort((p, q) => off(p) - off(q))[0].id); } } }
  }
  if (tidy.size) { const adj = adjacency(d); for (const a of tidy) cleanUp(d, component(d, a, adj)); }
  { const adj = adjacency(d); for (const x of order) if (hCount(d, m[x], adj) !== h0[x]) d.atoms[m[x]].h = h0[x] || (d.atoms[m[x]].t === 'C' ? null : 0); }
  // set the product species out in a row after a reaction arrow
  const g1 = buildScene(d), pieces = g1.mols.filter(x => [...x.ids].some(i => fresh.includes(i))).sort((p, q) => boxMid(p.box).x - boxMid(q.box).x), y = boxMid(src).y;
  let arrow = Object.keys(d.arrows).find(i => { const a = d.arrows[i]; return a.k === 'rxn' && Math.abs(a.y - y) < 40 && a.x - a.len / 2 > src.x1 - 4 && a.x - a.len / 2 < src.x1 + 50; });
  if (!arrow) arrow = addArrow(d, { k: 'rxn', t: 'fwd', x: src.x1 + 12 + TEMPLATE.arrow.len / 2, y, len: TEMPLATE.arrow.len, ang: 0, above: '', below: '' });
  let x = d.arrows[arrow].x + d.arrows[arrow].len / 2 + 12; const sel = new Set(), y0 = d.arrows[arrow].y, plain = { arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set() };
  pieces.forEach((p, i) => { if (i) { addText(d, x + 3, y0, '+'); x += 14; } const c = boxMid(p.box), s = P(x - p.box.x0, y0 - c.y); transform(d, { atoms: p.ids, ...plain }, q => add(q, s)); x += p.box.x1 - p.box.x0 + 8; p.ids.forEach(j => sel.add('a' + j)); });
  dropAnchors(d); return { sel, arrow };
}

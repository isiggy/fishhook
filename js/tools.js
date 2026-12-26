// What each tool does with a tap, a drag and a stroke. Everything is previewed live and committed on release.
import { S, attempt, commit, cancel, edit, geo, touch, draw, emit, reachPt, fit } from './app.js';
import { TEMPLATE } from './template.js';
import * as M from './model.js';
import { L } from './model.js';
import { P, add, sub, mul, mix, dist, polar, angleOf, angDiff, norm180, segDist, inPoly, boxDist, inBox, boxMid, pad, sampleCurve, emptyBox, growBox, isBox, curveAt, segCount, dot, carry, rad, perp } from './geom.js';
import { snapAnchor, electronSource, autoArrow, strokeArrow, facePair } from './push.js';
import { anchorPoint, slotPoint, slotAngle, buildScene, rxnEnds } from './scene.js';
import { bowOf } from './geom.js';
import { splitCharge, units } from './chem.js';

export const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms || 8); } catch { /* not supported */ } };
export const RINGS = { r3: { n: 3 }, r4: { n: 4 }, r5: { n: 5 }, r6: { n: 6 }, benzene: { n: 6, arom: true }, cp: { n: 5, dbl: [1, 3] }, r7: { n: 7 }, r8: { n: 8 }, chair: { n: 6, chair: true } };
export const BONDS = { single: [1, 'plain'], double: [2, 'plain'], triple: [3, 'plain'], wedge: [1, 'wedge'], hash: [1, 'hash'], partial: [1, 'dash'], partial2: [2, 'dash'], dative: [1, 'dative'], bold: [1, 'bold'], wavy: [1, 'wavy'] };
const plain = () => ({ arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set() });

// ---------------------------------------------------------------- Grid
const HX = L * Math.cos(rad(30));
export function gridPoint(p) {
  if (S.set.grid === 'square') { const k = L / 2; return P(Math.round(p.x / k) * k, Math.round(p.y / k) * k); }
  if (S.set.grid === 'hex') { let b = null, bd = 1e9; const c = Math.round(p.x / HX); for (let i = c - 1; i <= c + 1; i++) { const o = i % 2 ? L / 2 : 0, y = Math.round((p.y - o) / L) * L + o, q = P(i * HX, y), r = dist(p, q); if (r < bd) { bd = r; b = q; } } return b; }
  return p;
}

// ---------------------------------------------------------------- Finding what is under a finger
export function pick(p, R = reachPt(), want = 'mabrtky') {
  const d = S.doc, g = geo(), c = [], put = (ref, r, w) => { if (r / w < R) c.push({ ref, k: ref[0], id: ref.slice(1).split(':')[0], r: r / w }); };
  if (want.includes('m')) for (const id in g.marks) for (const m of g.marks[id]) put(m.ref, Math.max(0, dist(p, m) - 1), 0.62);
  if (want.includes('a')) for (const id in d.atoms) { const lab = g.labels[id]; put('a' + id, lab ? Math.min(dist(p, d.atoms[id]), ...lab.rects.map(b => Math.max(0, boxDist(p, b)) + 1.2)) : dist(p, d.atoms[id]), 1); }
  if (want.includes('b')) for (const id in d.bonds) { const b = d.bonds[id], A = d.atoms[b.a], B = d.atoms[b.b]; put('b' + id, segDist(p, mix(A, B, 0.2), mix(A, B, 0.8)) + 1.6, 0.9); }
  if (want.includes('r')) for (const id in d.arrows) { const a = d.arrows[id]; if (a.k === 'push') { if (g.curve[id]) put('r' + id, Math.min(...sampleCurve(g.curve[id], 16).map(q => dist(p, q))), 0.7); } else { const [t, h] = rxnEnds(a); let r = segDist(p, t, h); for (const k of ['A', 'B']) { const b = g.capBox[`r${id}${k}`]; if (b) r = Math.min(r, Math.max(0, boxDist(p, b))); } put('r' + id, r, 0.9); } }
  if (want.includes('t')) for (const id in d.texts) put('t' + id, Math.max(0, boxDist(p, g.box['t' + id])), 0.8);
  if (want.includes('k')) for (const id in d.brackets) { const b = g.brk[id], r = Math.min(segDist(p, P(b.x0, b.y0), P(b.x0, b.y1)), segDist(p, P(b.x1, b.y0), P(b.x1, b.y1)), Math.max(0, boxDist(p, { x0: b.x1, x1: g.box['k' + id].x1, y0: b.y0 - 3, y1: b.y0 + 9 }))); put('k' + id, r, 0.7); }
  if (want.includes('y')) for (const id in d.cycles) { let r = 1e9; for (const a of g.arcs[id] || []) { r = Math.min(r, ...sampleCurve(a.pts, 10).map(q => dist(p, q)), segDist(p, a.M, a.PI) + 2, segDist(p, a.M, a.PO) + 2); } put('y' + id, r, 0.7); }
  c.sort((x, y) => x.r - y.r); return c[0] || null;
}
export const pickAtom = (p, R) => { const h = pick(p, R, 'a'); return h ? h.id : null; };
export function selectedAtoms() { return M.reach(S.doc, S.sel).atoms; }
export function molOf(id) { return [...M.component(S.doc, id)]; }

/** What a click here would act on with the current tool, so that it can be lit up under the cursor. */
export function hoverRef(p) {
  const R = reachPt(false), near = want => pick(p, R, want), ref = h => h && h.ref, rxnOnly = h => h && h.k === 'r' && S.doc.arrows[h.id].k !== 'rxn' ? null : ref(h);
  if (handles().some(h => dist(p, h.p) < 24 / S.view.s)) return null;
  switch (S.tool) {
    case 'select': return ref(near('mabrtky'));
    case 'chain': case 'atom': return ref(near('a'));
    case 'text': return rxnOnly(near('atry'));
    case 'rxn': return S.opt.rxn === 'plus' ? null : rxnOnly(near('r'));
    case 'erase': return ref(pick(p, R * 0.6) || pick(p, R));
    case 'pair': case 'charge': case 'ox': { const { near: m, id } = markUnder(p, R); return m ? m.ref : id ? 'a' + id : S.tool === 'charge' ? ref(near('k')) : null; }
    case 'cycle': return slotUnder(p, R) ? null : ref(near('yat'));
    case 'push': { const to = S.pending, e = S.opt.push || 2, cap = to ? null : speciesUnder(p, R), s = snapAnchor(S.doc, geo(), p, R, to ? 'to' : 'from', e, to ? to.from : null); if (cap) return 't' + cap; if (!s || s.a.t === 'gap') return null; return s.a.t === 'mark' ? `m${s.a.id}:${s.a.i}` : s.a.t[0] + s.a.id; }
    default: return ref(near('ab'));
  }
}

// ---------------------------------------------------------------- Shared marks on the overlay
const px = n => n / S.view.s;
export const ring = (p, r = 9, cls = 'snap') => `<circle class="${cls}" cx="${p.x}" cy="${p.y}" r="${px(r)}"/>`;
const seg = (a, b, cls) => `<path class="${cls}" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`;
const poly = (pts, cls) => `<path class="${cls}" d="M${pts.map(p => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L')}"/>`;
let lastSnap = ''; const click = k => { if (k !== lastSnap) { lastSnap = k; if (k) buzz(6); } };
const over = s => { S.over = s; };
export const say = t => emit('hint', t);

export function selectOnly(...refs) { S.sel = new Set(refs.filter(Boolean)); S.opt.add = false; emit('sel'); draw(); }
export function clearSel() { if (S.sel.size) { S.sel.clear(); S.opt.add = false; emit('sel'); draw(); } }

// ---------------------------------------------------------------- Moving things
function occupantsWith(r) { const g = geo(); for (const id of r.cycles) for (const o of g.occ[id] || []) { o.atoms.forEach(a => r.atoms.add(a)); o.texts.forEach(t => r.texts.add(t)); } return r; }
function boxOf(d, g, r) { const b = emptyBox(); r.atoms.forEach(i => growBox(b, g.atomBox[i])); r.arrows.forEach(i => growBox(b, d.arrows[i].k === 'push' ? g.box['r' + i] : g.shaft['r' + i])); r.texts.forEach(i => growBox(b, g.box['t' + i])); r.brackets.forEach(i => growBox(b, g.box['k' + i])); r.cycles.forEach(i => { const c = d.cycles[i]; growBox(b, { x0: c.x - c.r, x1: c.x + c.r, y0: c.y - c.r, y1: c.y + c.r }); }); return b; }
export const selBox = () => { const r = M.reach(S.doc, S.sel), b = boxOf(S.doc, geo(), r); for (const s of S.sel) if (s[0] === 'm') { const [id] = s.slice(1).split(':'), m = (geo().marks[id] || []).find(m => m.ref === s); if (m) growBox(b, m.box); } return isBox(b) ? b : null; };
/** One atom (or a fragment) hanging from a single bond swings around that bond instead of stretching it. */
function hinge(d, atoms) { if (!S.set.lock || !atoms.size) return null; const out = Object.values(d.bonds).filter(b => atoms.has(b.a) !== atoms.has(b.b)); return out.length === 1 ? (atoms.has(out[0].a) ? { in: out[0].a, at: out[0].b } : { in: out[0].b, at: out[0].a }) : out.length ? { locked: true } : null; }
function dragSel(from) {
  const d0 = S.base, g0 = geo(), r0 = occupantsWith(M.reach(d0, S.sel)), piv = hinge(d0, r0.atoms), box0 = boxOf(d0, g0, r0), c0 = boxMid(box0), R = reachPt() * 0.4;
  const first = r0.atoms.size ? d0.atoms[[...r0.atoms][0]] : c0, whole = !piv && r0.atoms.size > 0;
  const lines = []; if (!piv) { for (const m of g0.mols) if (![...m.ids].some(i => r0.atoms.has(i))) lines.push(boxMid(m.box).y); for (const id in d0.arrows) if (d0.arrows[id].k === 'rxn' && !r0.arrows.has(id)) lines.push(d0.arrows[id].y); }
  let landed = false;
  return {
    move(p) {
      let s = sub(p, from), guide = null, seat = null; landed = false;
      if (piv && !piv.locked) {
        const c = d0.atoms[piv.at], a = d0.atoms[piv.in], want = norm180(angleOf(c, add(a, s))), turn = Math.round((want - angleOf(c, a)) / 15) * 15; click('t' + turn);
        attempt(d => M.transform(d, r0, M.rotator(c, turn), { turn })); over(ring(S.doc.atoms[piv.in])); return;
      }
      if (S.set.grid !== 'off') { const t = gridPoint(add(first, s)); s = sub(t, first); }
      else if (whole || r0.texts.size || r0.arrows.size || r0.cycles.size) { const y = lines.map(y => [Math.abs(c0.y + s.y - y), y]).sort((a, b) => a[0] - b[0])[0]; if (y && y[0] < R) { s = P(s.x, y[1] - c0.y); guide = y[1]; } }
      if (whole) { let bd = R * 1.6; for (const i of r0.atoms) { const q = add(d0.atoms[i], s), o = M.atomAt(d0, q, bd, r0.atoms); if (o) { bd = dist(q, d0.atoms[o]); seat = { o, s: sub(d0.atoms[o], d0.atoms[i]) }; } } if (seat) { s = seat.s; landed = true; guide = null; } }
      click(seat ? 'm' + seat.o : guide != null ? 'g' + guide : '');
      attempt(d => { M.transform(d, r0, p => add(p, s)); });
      over((seat ? ring(d0.atoms[seat.o]) : '') + (guide != null ? seg(P(box0.x0 + s.x - 60, guide), P(box0.x1 + s.x + 60, guide), 'guide') : ''));
    },
    up() { if (landed) { attempt2(d => M.mergeOverlaps(d, [...r0.atoms])); } commit(); },
  };
}
/** Continue editing the tentative document. */
function attempt2(fn) { const r = fn(S.doc); touch(); return r; }

// ---------------------------------------------------------------- Handles shown on a selected object
export function handles() {
  const d = S.doc, g = geo(), out = []; if (S.tool !== 'select' && S.tool !== 'cycle') return out;
  if (S.sel.size === 1) {
    const s = [...S.sel][0], id = s.slice(1);
    if (s[0] === 'r' && d.arrows[id]) { const a = d.arrows[id]; if (a.k === 'push' && g.curve[id]) { const c = g.curve[id], u = segCount(c); out.push({ k: 'from', id, p: c[0] }, { k: 'to', id, p: c[c.length - 1] }, ...(sampleCurve(c, 8).reduce((l, q, i, z) => i ? l + dist(q, z[i - 1]) : 0, 0) * S.view.s < 105 ? [0.5] : [0.33, 0.67]).map(t => ({ k: 'bend', id, p: curveAt(c, u * t), t }))); } else if (a.k === 'rxn' && !S.set.lock) { const [t, h] = rxnEnds(a); out.push({ k: 'tail', id, p: t }, { k: 'head', id, p: h }); } }
    if (s[0] === 'y' && d.cycles[id]) { const c = d.cycles[id]; out.push({ k: 'radius', id, p: polar(c, slotAngle(c, 0) + 180 / c.n * c.dir, c.r) }) }
    if (s[0] === 'k' && d.brackets[id] && d.brackets[id].r && !d.brackets[id].ids.length) { const r = d.brackets[id].r; out.push({ k: 'corner', id, p: P(r.x1, r.y1) }); }
  }
  const r = M.reach(d, S.sel); if (S.tool === 'select' && (r.atoms.size > 1 || (S.sel.size === 1 && [...S.sel][0][0] === 'r' && d.arrows[[...S.sel][0].slice(1)]?.k === 'rxn')) && !(hinge(d, r.atoms) || {}).locked) { const b = selBox(); if (b) out.push({ k: 'turn', p: P((b.x0 + b.x1) / 2, b.y0 - px(38)) }); }
  return out;
}
function dragHandle(h, from) {
  const d0 = S.base, g0 = geo();
  if (h.k === 'turn') { const r = occupantsWith(M.reach(d0, S.sel)), piv = hinge(d0, r.atoms), c = piv && !piv.locked ? P(d0.atoms[piv.at].x, d0.atoms[piv.at].y) : boxMid(selBox()), a0 = angleOf(c, from); return { move(p) { const t = Math.round((angleOf(c, p) - a0) / 15) * 15; click('t' + t); attempt(d => M.transform(d, r, M.rotator(c, t), { turn: t })); over(ring(c, 5) + `<text class="tag" x="${c.x}" y="${c.y - px(12)}" font-size="${px(13)}">${String(norm180(-t)).replace('-', '−')}°</text>`); }, up: commit }; }
  if (h.k === 'bend') { // keep the ends, pass the curve through the finger
    return { move(p) { attempt(d => { const a = d.arrows[h.id], full = g0.full[h.id].full; if (segCount(full) !== 1) { const A = full[0], B = full[full.length - 1]; a.c = strokeArrow(d, g0, [A, p, B], a.from, a.to, a.e, true).c; return; } const f = g0.full[h.id], u = f.u0 + (f.u1 - f.u0) * h.t, m = 1 - u, q = curveAt(full, u), dl = sub(p, q), b1 = 3 * m * m * u, b2 = 3 * m * u * u, w1 = h.t < 0.45 ? 0.75 : h.t > 0.55 ? 0.25 : 0.5, k = b1 * w1 + b2 * (1 - w1); a.c = [full[0], add(full[1], mul(dl, w1 / k)), add(full[2], mul(dl, (1 - w1) / k)), full[3]]; }); }, up: commit };
  }
  if (h.k === 'from' || h.k === 'to') return { move(p) { const a0 = d0.arrows[h.id], sn = snapAnchor(d0, g0, p, reachPt(), h.k, a0.e || 2, h.k === 'to' ? a0.from : null); click(sn ? JSON.stringify(sn.a) : ''); attempt(d => { const a = d.arrows[h.id], f = g0.full[h.id].full, tgt = sn ? sn.a : { t: 'pt', x: p.x, y: p.y }; a[h.k] = tgt; a.c = carry(f, f[0], f[f.length - 1], anchorPoint(d0, g0, a.from), anchorPoint(d0, g0, a.to)); }); over(sn ? ring(sn.q) : ''); S.loupe = p; }, up: commit };
  if (h.k === 'tail' || h.k === 'head') { const [t, hd] = rxnEnds(d0.arrows[h.id]), fx = h.k === 'head' ? t : hd; return { move(p) { const v = h.k === 'head' ? sub(p, fx) : sub(fx, p), ang = Math.round(angleOf(P(0, 0), v) / 15) * 15, l = Math.max(18, dist(p, fx)), u = polar(P(0, 0), ang, l / 2), c = h.k === 'head' ? add(fx, u) : sub(fx, u); attempt(d => Object.assign(d.arrows[h.id], { x: c.x, y: c.y, ang, len: l })); }, up: commit }; }
  if (h.k === 'radius') return resizeCycle(h.id);
  if (h.k === 'corner') return { move(p) { attempt(d => { const r = d.brackets[h.id].r; r.x1 = Math.max(r.x0 + 14, p.x); r.y1 = Math.max(r.y0 + 10, p.y); }); }, up: commit };
}
function resizeCycle(id) {
  const c0 = S.base.cycles[id], occ = geo().occ[id];
  return { move(p) { const r = Math.max(30, Math.round(dist(p, c0) / 2) * 2); attempt(d => setRadius(d, id, r, occ)); over(`<text class="tag" x="${c0.x}" y="${c0.y}" font-size="${px(13)}">r ${r} pt</text>`); }, up: commit };
}
export function setRadius(d, id, r, occ = geo().occ[id]) { const c = d.cycles[id], old = { ...c }; c.r = r; occ.forEach((o, i) => { const s = sub(slotPoint(c, i), slotPoint(old, i)); M.transform(d, { ...plain(), atoms: o.atoms, texts: o.texts }, p => add(p, s)); }); }

// ---------------------------------------------------------------- The tools
export const TOOLS = {};

TOOLS.select = {
  down(p, R) {
    const hs = handles().map(h => ({ h, r: dist(p, h.p) })).sort((a, b) => a.r - b.r)[0]; if (hs && hs.r < px(24)) return dragHandle(hs.h, p);
    const hit = pick(p, R), key = hit && hit.ref, inSel = hit && (S.sel.has(key) || (hit.k === 'a' && selectedAtoms().has(hit.id)) || (hit.k === 'b' && [S.doc.bonds[hit.id].a, S.doc.bonds[hit.id].b].every(x => selectedAtoms().has(x))));
    let go = null, lasso = [p]; const sb = selBox(), within = !hit && sb && S.sel.size && inBox(p, pad(sb, px(6))) && selectedAtoms().size > 2;
    return {
      move(q) {
        if (!go && (hit || within)) {
          if (hit && hit.k === 'm') go = dragMark(key); else {
            if (!inSel && !within) { S.sel = new Set(hit.k === 'a' || hit.k === 'b' ? molOf(hit.k === 'a' ? hit.id : S.doc.bonds[hit.id].a).map(i => 'a' + i) : [key]); emit('sel'); }
            const a = hit && hit.k === 'r' && S.doc.arrows[hit.id]; go = a && a.k === 'push' && S.sel.size === 1 ? dragHandle({ k: 'bend', id: hit.id, t: nearT(hit.id, p) }, p) : dragSel(p);
          }
        }
        if (go) return go.move(q); lasso.push(q); over(`<path class="lasso" d="M${lasso.map(a => a.x.toFixed(1) + ' ' + a.y.toFixed(1)).join('L')}Z"/>`);
      },
      up(q, moved) {
        if (go) return go.up(q);
        if (moved) { const s = lassoed(lasso); if (S.opt.add) S.sel.forEach(x => s.add(x)); S.sel = s; emit('sel'); return; }
        if (!hit) { if (!within) clearSel(); return; }
        if (S.opt.add) { S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); emit('sel'); return; }
        if (inSel && (hit.k === 'a' || hit.k === 'b')) { const m = molOf(hit.k === 'a' ? hit.id : S.doc.bonds[hit.id].a).map(i => 'a' + i); const all = m.every(x => S.sel.has(x)); S.sel = new Set(all && S.sel.size === m.length ? [key] : m); emit('sel'); return; }
        selectOnly(key);
      },
    };
  },
};
const nearT = (id, p) => { const s = sampleCurve(geo().curve[id], 24); let b = 0, bd = 1e9; s.forEach((q, i) => { const r = dist(p, q); if (r < bd) { bd = r; b = i / (s.length - 1); } }); return Math.max(0.25, Math.min(0.75, b)); };
function lassoed(poly) {
  const d = S.doc, g = geo(), s = new Set(); for (const id in d.atoms) if (inPoly(d.atoms[id], poly)) s.add('a' + id);
  for (const id in d.arrows) { const a = d.arrows[id]; if (inPoly(a.k === 'push' ? curveAt(g.curve[id], segCount(g.curve[id]) / 2) : a, poly)) s.add('r' + id); }
  for (const id in d.texts) if (inPoly(boxMid(g.box['t' + id]), poly)) s.add('t' + id);
  for (const id in d.brackets) { const b = g.brk[id]; if (inPoly(P(b.x0, b.y0), poly) && inPoly(P(b.x1, b.y1), poly)) s.add('k' + id); }
  for (const id in d.cycles) if (inPoly(d.cycles[id], poly)) s.add('y' + id); return s;
}
function dragMark(ref) {
  const [id, i] = ref.slice(1).split(':');
  return { move(p) { const a = Math.round(angleOf(S.base.atoms[id], p) / 15) * 15; click('a' + a); attempt(d => { const t = d.atoms[id]; if (i === 'q') t.qa = a; else if (i === 'ox') t.ox.a = a; else t.marks[+i].a = a; }); over(seg(S.base.atoms[id], polar(S.base.atoms[id], a, L * 1.3), 'guide')); }, up: commit };
}

// ---- Bonds
function bondDrag(p, R, make) {
  const id = pickAtom(p, R), start = id ? P(S.doc.atoms[id].x, S.doc.atoms[id].y) : gridPoint(p), adj = geo().adj; let ok = false;
  return {
    id, start,
    move(q) {
      S.loupe = q; const to = pickAtom(q, R * 0.8), far = dist(start, q); ok = false;
      if (to && to !== id) { ok = true; click('a' + to); attempt(d => { const a = id || M.addAtom(d, start.x, start.y); make(d, a, to, false); }); over(ring(S.base.atoms[to])); return; }
      if (far < L * 0.4) { cancel(); S.loupe = q; over(''); click(''); return; }
      const ang = S.set.lock || S.set.grid === 'off' ? M.snapAngle(S.base, id, angleOf(start, q), adj, BONDS[S.opt.bond][0]) : angleOf(start, q);
      let e = polar(start, ang, S.set.lock ? L : far); if (!S.set.lock && S.set.grid !== 'off') e = gridPoint(q); ok = true; click('g' + Math.round(ang));
      attempt(d => { const a = id || M.addAtom(d, start.x, start.y), near = M.atomAt(d, e), b = near && near !== a ? near : M.addAtom(d, e.x, e.y); make(d, a, b, !near); }); over(ring(e, 6));
    },
    up() { if (ok) commit(); else cancel(); return ok; },
  };
}
const bondWith = (d, a, b) => { const [o, s] = BONDS[S.opt.bond]; return M.addBond(d, a, b, o, s); };
export function changeBond(id, kind) {
  edit(d => {
    const b = d.bonds[id], [o, s] = BONDS[kind], adj = M.adjacency(d), swap = () => { [b.a, b.b] = [b.b, b.a]; if (b.side) b.side = -b.side; };
    if (kind === 'single') { if (b.s !== 'plain') Object.assign(b, { o: 1, s: 'plain', side: null }); else { b.o = b.o % 3 + 1; b.side = null; } }
    else if (kind === 'double' && b.s === 'plain' && b.o === 2) { const now = b.side ?? geo().side[id] ?? 1; b.side = now === 1 ? 0 : now === 0 ? -1 : 1; }
    else if (b.s === s && b.o === o && ['wedge', 'hash', 'dative'].includes(s)) swap();
    else { Object.assign(b, { o, s, side: null }); if ((s === 'wedge' || s === 'hash') && (adj[b.b].length > adj[b.a].length || (d.atoms[b.a].t !== 'C' && d.atoms[b.b].t === 'C'))) swap(); }
  });
}
TOOLS.bond = {
  down(p, R) {
    const hit = pick(p, R, 'ab'), drag = bondDrag(p, R, bondWith);
    return { move: q => drag.move(q), up(q, moved) {
      if (moved && drag.up()) return; cancel();
      if (hit && hit.k === 'b') return changeBond(hit.id, S.opt.bond);
      edit(d => { const a = hit ? hit.id : M.addAtom(d, ...Object.values(sub(gridPoint(p), S.set.grid === 'off' ? P(L * 0.43, -L * 0.25) : P(0, 0)))), ang = M.sproutAngles(d, a, M.adjacency(d), BONDS[S.opt.bond][0])[0], e = polar(d.atoms[a], ang, L); bondWith(d, a, M.atomAt(d, e) || M.addAtom(d, e.x, e.y)); });
    } };
  },
};
TOOLS.chain = {
  down(p, R) {
    const id = pickAtom(p, R), start = id ? S.doc.atoms[id] : gridPoint(p), adj = geo().adj; let ok = false;
    return { move(q) {
      if (dist(start, q) < L * 0.6) { cancel(); ok = false; return; } S.loupe = q; ok = true;
      const raw = angleOf(start, q); let ang = Math.round(raw / 30) * 30, side = dot(sub(q, start), perp(polar(P(0, 0), ang, 1))) > 0;
      if (id && adj[id].length === 1) { const f = angleOf(start, S.base.atoms[adj[id][0].id]); const fits = [false, true].map(s => ({ s, e: angDiff(angDiff(ang + (s ? 30 : -30), f), 120) })); if (Math.abs(fits[0].e - fits[1].e) > 5) side = fits[0].e < fits[1].e ? false : true; }
      const pts = M.chainPoints(start, q, ang, side); click('c' + pts.length + side + ang);
      attempt(d => { let a = id || M.addAtom(d, start.x, start.y); for (const x of pts) { const b = M.atomAt(d, x) || M.addAtom(d, x.x, x.y); if (b !== a) M.addBond(d, a, b); a = b; } });
      const e = pts[pts.length - 1]; over(ring(e, 6) + `<text class="tag" x="${e.x}" y="${e.y - px(22)}" font-size="${px(15)}">${pts.length}</text>`);
    }, up(q, moved) { if (moved && ok) commit(); else { cancel(); if (!moved) TOOLS.bond.down(p, R).up(p, false); } } };
  },
};
TOOLS.ring = {
  down(p, R) {
    const kind = RINGS[S.opt.ring], hit = pick(p, R, 'ab'), at = gridPoint(p);
    const put = q => {
      let pts; const adj = geo().adj;
      if (!hit) { const t = q ? Math.round((angleOf(at, q) + 90) / 30) * 30 : 0; let c = at; if (S.set.grid === 'hex' && kind.n === 6 && !kind.chair) c = add(at, P(0, 0)); pts = M.ringOnPoint(c, kind, t); }
      else if (hit.k === 'a') { let ang = q ? M.snapAngle(S.base, hit.id, angleOf(S.base.atoms[hit.id], q), adj, 1) : ringWay(hit.id, adj); pts = M.ringOnAtom(S.base, hit.id, kind, ang); }
      else if (kind.chair) pts = M.ringOnPoint(at, kind); else pts = M.ringOnBond(S.base, hit.id, kind, q);
      attempt(d => { M.placeRing(d, pts, kind); });
    };
    return { move(q) { if (dist(q, p) > px(14)) { put(q); S.loupe = null; } }, up(q, moved) { if (!moved) put(null); commit(); } };
  },
};
/** A ring on a terminal atom continues the chain direction; elsewhere it takes the widest gap. */
function ringWay(id, adj) { const a = S.base.atoms[id]; return adj[id].length === 1 ? angleOf(S.base.atoms[adj[id][0].id], a) : adj[id].length ? M.sproutAngles(S.base, id, adj)[0] : 90; }

export function setLabel(d, id, text) { const a = d.atoms[id], { text: t, q } = splitCharge(text.trim()); if (!t) return; const el = /^[A-Z][a-z]?$/.test(t); a.t = t; a.h = null; delete a.show; if (q) { a.q = q; a.qa = null; } else if (!el) a.q = 0; if (t === 'C') a.q = q; }
/** The atom a typed caption such as "I-", "HO-" or "Et3N" stands for: {t, q, h, pairs}, or null if it is not a species that can take part in arrows. */
export function speciesOf(s) {
  if (/\n/.test(s.trim())) return null; const typed = s.trim().replace(/[_{}]/g, ''), { text, q } = splitCharge(typed); if (!units(text) || /^SN[12]$/.test(text)) return null;
  const d = M.newDoc(), id = M.addAtom(d, 0, 0); setLabel(d, id, typed); const a = d.atoms[id]; if (/^[A-Z][a-z]?$/.test(a.t)) a.h = 0; // as typed: "I" is not HI
  const pairs = M.expectedPairs(d, id, M.adjacency(d)); return q || pairs ? { t: a.t, q: a.q, h: a.h, pairs } : null;
}
/** Swap a caption for the atom it stands for, in the same place. Curly arrows drawn next to it by hand are attached to it. */
export function textToAtom(d, tid) {
  const t = d.texts[tid], sp = t && speciesOf(t.s); if (!sp) return null; const was = buildScene(d).box['t' + tid];
  const id = M.addAtom(d, t.x, t.y, sp.t, { q: sp.q, h: sp.h, ...(t.col && { col: t.col }) }); delete d.texts[tid]; d.atoms[id].x += was.x0 - buildScene(d).labels[id].box.x0;
  for (const a of Object.values(d.arrows)) if (a.k === 'push') {
    const by = e => e.t === 'pt' && boxDist(e, was) < 7; if (by(a.from)) { const to = a.c[a.c.length - 1], g = finishPush(d, { from: { t: 'atom', id }, e: a.e }, to); a.from = electronSource(d, g, { t: 'atom', id }, a.e || 2, to); } else if (by(a.to)) a.to = { t: 'atom', id };
  }
  return id;
}
/** With "Add pair" on, a two-electron arrow may start on a caption that has a lone pair to give. */
function speciesUnder(p, R) { if (!S.opt.autoPair || S.opt.push !== 2) return null; const h = pick(p, R, 'at'); return h && h.k === 't' && (speciesOf(S.doc.texts[h.id].s) || {}).pairs > 0 ? h.id : null; }
TOOLS.atom = {
  down(p, R) {
    const lab = S.opt.atom, drag = bondDrag(p, R, (d, a, b, made) => { M.addBond(d, a, b); if (made) setLabel(d, b, lab); }), hit = drag.id;
    return { move(q) { if (hit) drag.move(q); }, up(q, moved) {
      if (hit && moved && drag.up()) return; cancel();
      if (hit) { const { text, q: ch } = splitCharge(lab), a = S.base.atoms[hit]; edit(d => setLabel(d, hit, a.t === text && a.q === ch && geo().adj[hit].length ? 'C' : lab)); return; }
      const g = gridPoint(p); edit(d => { const id = M.addAtom(d, g.x, g.y); setLabel(d, id, lab); });
    } };
  },
};
TOOLS.text = {
  down(p, R) { const hit = pick(p, R, 'atry'); return { move() {}, up(q, moved) { if (moved) return; if (hit && hit.k === 'r' && S.doc.arrows[hit.id].k === 'push') return emit('compose', { new: gridPoint(p) }); emit('compose', hit && hit.k !== 'y' ? { ref: hit.ref } : hit ? { ref: hit.ref, arc: nearestArc(hit.id, p) } : { new: gridPoint(p) }); } }; },
};
TOOLS.erase = {
  down(p, R) { const gone = new Set(), hitAt = q => { const h = pick(q, R * 0.6); if (h) gone.add(h.ref); }; hitAt(p); if (!gone.size) { const h = pick(p, R); if (h) gone.add(h.ref); } const path = [p];
    return { move(q) { const l = path[path.length - 1], n = Math.ceil(dist(l, q) / 2); for (let i = 1; i <= n; i++) hitAt(mix(l, q, i / n)); path.push(q); const refs = [...gone]; attempt(d => { wipe(d, refs); }); over(ring(q, 16, 'rub')); }, up() { const refs = [...gone]; if (refs.length) { attempt(d => { wipe(d, refs); }); buzz(); } commit(); } }; },
};
export function wipe(d, refs) { const had = M.adjacency(d), linked = new Set(Object.keys(had).filter(i => had[i].length)); const marks = refs.filter(r => r[0] === 'm').sort().reverse(); marks.forEach(m => M.removeMark(d, m)); M.removeSel(d, new Set(refs.filter(r => r[0] !== 'm'))); M.tidyStrays(d, linked); }

// ---- Electrons, charges, oxidation states: tap for automatic placement, drag for a direction
function markUnder(p, R) { const m = pick(p, R * 0.85, 'm'), id = pickAtom(p, R); return { id, near: m && (!id || dist(p, geo().marks[m.id].find(x => x.ref === m.ref)) < dist(p, S.doc.atoms[id]) * 0.8) ? m : null }; }
function markTool(apply, onMark) {
  return function (p, R) {
    const { id, near } = markUnder(p, R); let ang = null, mk = null;
    return { move(q) { if (near) { mk ||= dragMark(near.ref); return mk.move(q); } if (!id) return; const c = S.base.atoms[id]; if (dist(c, q) < L * 0.35) return; ang = Math.round(angleOf(c, q) / 15) * 15; click('a' + ang); attempt(d => apply(d, id, ang)); over(seg(c, polar(c, ang, L * 1.4), 'guide')); },
      up(q, moved) { if (mk) return mk.up(); if (near && !moved && onMark && onMark(near)) return; const t = near ? near.id : id; if (!t) { cancel(); const k = pick(p, R, 'k'); if (k && S.tool === 'charge' && 'q' in S.base.brackets[k.id] && /^[+-]$/.test(S.opt.charge)) edit(d => { d.brackets[k.id].q += S.opt.charge === '+' ? 1 : -1; }); else say('Tap on an atom.'); return; } if (ang == null) attempt(d => apply(d, t, null)); commit(); } };
  };
}
function pairTap(d, id, ang) {
  const a = d.atoms[id], adj = M.adjacency(d);
  if (S.opt.dots === 'rad') { if (ang == null && M.count(a, 'rad') > 1) a.marks = a.marks.filter(m => m.k !== 'rad'); else a.marks.push({ k: 'rad', a: ang }); return; }
  if (S.opt.dots === 'fill') { fillPairs(d, id, adj); return; }
  const have = M.count(a, 'lp'), max = Math.max(1, M.expectedPairs({ ...d, atoms: { ...d.atoms, [id]: { ...a } } }, id, adj)); if (ang == null && have >= Math.max(max, a.t === 'C' ? 1 : max)) { a.marks = a.marks.filter(m => m.k !== 'lp'); for (const r of Object.values(d.arrows)) if (r.k === 'push') for (const e of [r.from, r.to]) if (e.t === 'mark' && e.id === id) { e.t = 'atom'; delete e.i; } } else if (have < 4) a.marks.push({ k: 'lp', a: ang });
}
export function fillPairs(d, id, adj = M.adjacency(d)) { const a = d.atoms[id], n = M.expectedPairs(d, id, adj) - M.count(a, 'lp'); for (let i = 0; i < n; i++) a.marks.push({ k: 'lp', a: null }); return n; }
export function fillAll(ids) { let n = 0; edit(d => { const adj = M.adjacency(d); for (const id of ids || Object.keys(d.atoms)) if (d.atoms[id].t !== 'C') n += Math.max(0, fillPairs(d, id, adj)); }); return n; }
TOOLS.pair = { down: markTool(pairTap, m => { if (/:\d+$/.test(m.ref)) { edit(d => M.removeMark(d, m.ref)); return true; } return false; }) };
export function chargeTap(d, id, ang, what = S.opt.charge) {
  const a = d.atoms[id];
  if (what === '+' || what === '-') { a.q = Math.max(-6, Math.min(6, a.q + (what === '+' ? 1 : -1))); if (ang != null) a.qa = ang; else if (!a.q) a.qa = null; }
  else { const k = what === 'd+' ? 'dp' : 'dm', i = a.marks.findIndex(m => m.k === k), o = a.marks.findIndex(m => m.k === (k === 'dp' ? 'dm' : 'dp')); if (i >= 0 && ang == null) M.dropMark(d, id, i); else { if (o >= 0) M.dropMark(d, id, o); if (i >= 0) a.marks[i].a = ang; else a.marks.push({ k, a: ang }); } }
}
TOOLS.charge = { down: markTool((d, id, a) => chargeTap(d, id, a)) };
TOOLS.ox = { down: markTool((d, id, ang) => { const a = d.atoms[id], o = S.opt.ox; if (ang == null && a.ox && a.ox.v === o.v && a.ox.s === o.s) delete a.ox; else a.ox = { ...o, a: ang }; }) };

// ---- Curly arrows
export function finishPush(d, a, near) {
  const g = buildScene(d);
  if (S.opt.autoPair && a.e === 2 && a.from.t === 'atom') { const id = a.from.id, at = d.atoms[id]; if (!M.count(at, 'lp') && at.t !== 'C' && at.t !== 'H' && M.expectedPairs(d, id, g.adj) > 0) at.marks.push({ k: 'lp', a: null }); facePair(d, id, near); }
  return buildScene(d);
}
TOOLS.push = {
  down(p, R) {
    const e = S.opt.push, g0 = geo(), cap = S.pending ? null : speciesUnder(p, R), from = cap ? { a: { t: 'text', id: cap }, q: boxMid(g0.box['t' + cap]) } : snapAnchor(S.doc, g0, p, R, 'from', e || 2), raw = [p]; let to = null;
    const start = from && !cap ? from.a : { t: 'pt', x: p.x, y: p.y }, real = (d, a) => a.t === 'text' ? { t: 'atom', id: textToAtom(d, a.id) } : a; // a caption becomes an atom once the arrow is finished
    if (from) over(ring(from.q));
    return {
      trace(q) { raw.push(q); },
      move(q) {
        raw.push(q); S.loupe = q; const f = start; to = snapAnchor(S.base, g0, q, R, 'to', e || 2, from ? from.a : null); click(to ? JSON.stringify(to.a) : '');
        if (dist(p, q) < 5 && raw.length < 8) return; const t = to ? to.a : { t: 'pt', x: q.x, y: q.y };
        attempt(d => { M.addArrow(d, strokeArrow(d, g0, raw, f, t, e, S.opt.arc)); }); over((from ? ring(from.q) : '') + (to ? ring(to.q) : '') + poly(raw, 'trace'));
      },
      up(q, moved) {
        cancel();
        if (!moved) { // tap, tap
          if (!S.pending) { if (!from) return say('Tap a lone pair, bond or atom to start the arrow.'); S.pending = { from: from.a, e }; buzz(); emit('strip'); return; }
          const pf = S.pending.from, t = snapAnchor(S.doc, geo(), p, R, 'to', e || 2, pf); S.pending = null; emit('strip'); if (!t) { draw(); return say('Arrow cancelled.'); }
          edit(d => { const src = real(d, pf), g = finishPush(d, { from: src, e }, t.q); M.addArrow(d, autoArrow(d, g, src, t.a, e || 2)); if (!e) d.arrows[Object.keys(d.arrows).pop()].e = 0; }); buzz(); return;
        }
        const t = to ? to.a : { t: 'pt', x: q.x, y: q.y }; if (dist(p, q) < 4 && raw.length < 8) return;
        S.pending = null; edit(d => {
          const f = real(d, from ? from.a : start), g = finishPush(d, { from: f, e }, raw[Math.min(raw.length - 1, Math.ceil(raw.length * 0.3))]), src = electronSource(d, g, f, e || 2, raw[Math.min(raw.length - 1, Math.ceil(raw.length * 0.3))]);
          const straight = Math.abs(bowOf(raw, p, q)) < 0.07 && f.t !== 'pt' && t.t !== 'pt';
          const a = straight ? autoArrow(d, g, src, t, e || 2) : strokeArrow(d, g, raw, src, t, e, S.opt.arc); a.e = e; M.addArrow(d, a);
        }); buzz();
      },
    };
  },
};

// ---- Reaction arrows
export function placeRxn(p, opts = {}) {
  const g = geo(), d0 = S.base, len = TEMPLATE.arrow.len; let c = gridPoint(p); const R = 20;
  if (S.set.grid === 'off') { // sit level with the species on either side, a fixed step away from the one on the left
    const left = g.mols.filter(m => m.box.x1 < p.x + 4 && Math.abs(boxMid(m.box).y - p.y) < R).sort((a, b) => b.box.x1 - a.box.x1)[0]; if (left) { c = P(p.x, boxMid(left.box).y); if (p.x - len / 2 - left.box.x1 < 34) c.x = left.box.x1 + 12 + len / 2; }
    else { const o = Object.values(d0.arrows).find(a => a.k === 'rxn' && Math.abs(a.y - p.y) < R * 0.6 && !(a.ang % 180)); if (o) c = P(p.x, o.y); }
  }
  return edit(d => M.addArrow(d, { k: 'rxn', t: S.opt.rxn, x: c.x, y: c.y, len, ang: 0, above: '', below: '', ...opts }));
}
TOOLS.rxn = {
  down(p, R) {
    const hit = pick(p, R, 'r'), mine = hit && S.doc.arrows[hit.id].k === 'rxn' ? hit : null; let made = false;
    if (S.opt.rxn === 'plus') return { move() {}, up(q, moved) { if (moved) return; const g = gridPoint(p), row = S.set.grid === 'off' && geo().mols.map(m => boxMid(m.box).y).concat(Object.values(S.doc.arrows).filter(a => a.k === 'rxn').map(a => a.y)).find(y => Math.abs(y - p.y) < 14); edit(d => M.addText(d, g.x, row !== false && row != null ? row : g.y, '+')); } };
    return { move(q) { if (mine) return; const s = gridPoint(p), ang = Math.round(angleOf(s, q) / 15) * 15, l = S.set.lock ? TEMPLATE.arrow.len : Math.max(18, dist(s, q)); if (dist(s, q) < px(18)) { cancel(); made = false; return; } made = true; click('a' + ang); const c = add(s, polar(P(0, 0), ang, l / 2)); attempt(d => M.addArrow(d, { k: 'rxn', t: S.opt.rxn, x: c.x, y: c.y, len: l, ang, above: '', below: '' })); },
      up(q, moved) { if (made) { commit(); return; } cancel(); if (mine) { if (!moved) emit('compose', { ref: mine.ref }); return; } const id = placeRxn(p); S.lastRxn = id; emit('strip'); } };
  },
};

/** Reagents wider than the fixed-length arrow: move the arrow, and what follows it, far enough to clear its neighbours. */
export function makeRoom(d, id) {
  for (const side of ['left', 'right']) {
    const g = buildScene(d), a = d.arrows[id]; if (!a || Math.abs(a.ang % 180) > 1) return; const box = g.box['r' + id], row = [];
    for (const m of g.mols) row.push({ b: m.box, atoms: m.ids }); for (const t in d.texts) row.push({ b: g.box['t' + t], texts: new Set([t]) }); for (const r in d.arrows) if (r !== id && d.arrows[r].k === 'rxn') row.push({ b: g.box['r' + r], arrows: new Set([r]) });
    const near = row.filter(o => o.b.y0 < box.y1 + 4 && o.b.y1 > box.y0 - 4), after = near.filter(o => boxMid(o.b).x > a.x), before = near.filter(o => boxMid(o.b).x <= a.x);
    const need = side === 'left' ? Math.max(0, ...before.map(o => o.b.x1 + 6 - box.x0)) : Math.max(0, ...after.map(o => box.x1 + 6 - o.b.x0)); if (!need) continue;
    const move = p => P(p.x + need, p.y); if (side === 'left') M.transform(d, { ...plain(), atoms: new Set(), arrows: new Set([id]) }, move); for (const o of after) M.transform(d, { ...plain(), atoms: new Set(), ...(o.atoms && { atoms: o.atoms }), ...(o.texts && { texts: o.texts }), ...(o.arrows && { arrows: o.arrows }) }, move);
  }
}

// ---- Brackets
TOOLS.bracket = {
  down(p, R) {
    const mk = () => S.opt.bracket === 'ts' ? { t: 'ts', sup: '‡' } : S.opt.bracket === 'n' ? { t: 'par', sup: '', sub: 'n' } : { t: S.opt.bracket, sup: '' }; let box = null;
    return { move(q) { box = { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) }; const ids = Object.keys(S.doc.atoms).filter(i => inBox(S.doc.atoms[i], box)); over(`<rect class="lasso" x="${box.x0}" y="${box.y0}" width="${box.x1 - box.x0}" height="${box.y1 - box.y0}"/>` + ids.map(i => ring(S.doc.atoms[i], 5)).join('')); },
      up(q, moved) {
        if (moved && box) { const ids = Object.keys(S.base.atoms).filter(i => inBox(S.base.atoms[i], box)); if (!ids.length && (box.x1 - box.x0 < 10 || box.y1 - box.y0 < 8)) return; const id = edit(d => M.addBracket(d, { ...mk(), ids, r: ids.length ? null : box })); S.lastBr = id; emit('strip'); buzz(); return; }
        const old = pick(p, R, 'k'), hit = pick(p, R, 'ab'); if (!hit && old) { edit(d => { Object.assign(d.brackets[old.id], mk()); }); S.lastBr = old.id; emit('strip'); return; }
        const m = hit || (() => { const o = geo().mols.find(m => inBox(p, m.box)); return o && { k: 'a', id: [...o.ids][0] }; })(); if (!m) return say('Tap a molecule, or drag a box.');
        const at = m.k === 'a' ? m.id : S.base.bonds[m.id].a, comp = M.component(S.base, at), ex = Object.keys(S.base.brackets).find(i => S.base.brackets[i].ids.some(x => comp.has(x)));
        if (ex) { const same = S.base.brackets[ex].t === mk().t && S.base.brackets[ex].sup === mk().sup; edit(d => { if (same) delete d.brackets[ex]; else Object.assign(d.brackets[ex], { sub: '', ...mk() }); }); S.lastBr = same ? null : ex; } else S.lastBr = edit(d => M.addBracket(d, { ...mk(), ids: [at] })); emit('strip'); buzz();
      } };
  },
};

// ---- Catalytic cycles
const nearestArc = (id, p) => { const c = S.doc.cycles[id]; let b = 0, bd = 1e9; geo().arcs[id].forEach((a, i) => { const r = dist(p, polar(c, a.m, c.r * 1.05)); if (r < bd) { bd = r; b = i; } }); return b; };
export const cycleRadius = n => Math.max(58, 30 + n * 13);
export function slotUnder(p, R) { const g = geo(); for (const id in S.doc.cycles) { const c = S.doc.cycles[id]; for (let i = 0; i < c.n; i++) { const o = g.occ[id][i]; if (dist(p, slotPoint(c, i)) < Math.max(13, R) && !isBox(o.box)) return { id, i }; } } return null; }
TOOLS.cycle = {
  down(p, R) {
    const hs = handles().map(h => ({ h, r: dist(p, h.p) })).sort((a, b) => a.r - b.r)[0]; const grab = hs && hs.r < px(24) ? hs.h : null;
    const slot = slotUnder(p, R), hit = slot ? null : pick(p, R, 'yat'); let go = null;
    return { move(q) { if (grab) { go ||= dragHandle(grab, p); return go.move(q); } const y = slot ? slot.id : hit && hit.k === 'y' ? hit.id : null; if (!y && !hit) return; if (!go) { if (y) S.sel = new Set(['y' + y]); else S.sel = new Set(hit.k === 'a' ? molOf(hit.id).map(i => 'a' + i) : [hit.ref]); emit('sel'); go = dragSel(p); } go.move(q); },
      up(q, moved) {
        if (go) return go.up(); if (moved) return;
        if (slot) return emit('compose', { slot }); if (hit && hit.k === 'y') { selectOnly(hit.ref); return emit('compose', { ref: hit.ref, arc: nearestArc(hit.id, p) }); } if (hit) return emit('compose', { ref: hit.ref });
        const c = gridPoint(p), id = edit(d => M.addCycle(d, { x: c.x, y: c.y, n: S.opt.cycN, dir: S.opt.cycDir, r: cycleRadius(S.opt.cycN) })); selectOnly('y' + id); buzz(); requestAnimationFrame(() => fit());
      } };
  },
};

export const TOOL_LIST = [['select', 'Select'], ['bond', 'Bond'], ['chain', 'Chain'], ['ring', 'Ring'], ['atom', 'Atom'], ['text', 'Text'], ['erase', 'Erase'], ['pair', 'Lone pair'], ['charge', 'Charge'], ['ox', 'Oxidation'], ['push', 'Push'], ['rxn', 'Reaction'], ['bracket', 'Bracket'], ['cycle', 'Cycle']];

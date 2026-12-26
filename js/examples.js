// Worked examples, built with the same functions the tools use.
import { newDoc, addAtom, addBond, addArrow, addBracket, addCycle, addText, L } from './model.js';
import { P, polar } from './geom.js';
import { buildScene, slotPoint } from './scene.js';
import { autoArrow, facePair } from './push.js';
import { TEMPLATE } from './template.js';

const lp = (...a) => a.map(x => ({ k: 'lp', a: x }));
const lps = n => Array.from({ length: n }, () => ({ k: 'lp', a: null }));
export const push = (d, from, to, e = 2) => { if (from.t === 'atom' && e === 2) facePair(d, from.id, to.t === 'atom' ? d.atoms[to.id] : d.atoms[from.id]); return addArrow(d, autoArrow(d, buildScene(d), from, to, e)); };
/** Centre a one-label species on a point. */
export function seat(d, id, p) { const b = buildScene(d).labels[id].box; d.atoms[id].x += p.x - (b.x0 + b.x1) / 2; d.atoms[id].y += p.y - (b.y0 + b.y1) / 2; }
const rxn = (d, x, y, o = {}) => addArrow(d, { k: 'rxn', t: 'fwd', x, y, len: TEMPLATE.arrow.len, ang: 0, above: '', below: '', ...o });
const fan = (d, id, list) => list.forEach(([a, s]) => { const c = d.atoms[id], p = polar(P(c.x, c.y), a, L); addBond(d, id, addAtom(d, p.x, p.y, 'H'), 1, s); });

export function sn2() {
  const d = newDoc('SN2 through its transition state');
  const o = addAtom(d, 0, 0, 'O', { q: -1, marks: lp(-90, 90, 0) }), me = addAtom(d, 44, 0), br = addAtom(d, 44 + L, 0, 'Br', { marks: lp(-90, 0, 90) }), b = addBond(d, me, br);
  fan(d, me, [[-105, 'plain'], [150, 'wedge'], [105, 'hash']]);
  push(d, { t: 'mark', id: o, i: 2 }, { t: 'atom', id: me }); push(d, { t: 'bond', id: b }, { t: 'atom', id: br });
  rxn(d, 118, 0);
  const c = addAtom(d, 198, 0), oh = addAtom(d, 198 - L, 0, 'O', { marks: [{ k: 'dm', a: null }] }), b2 = addAtom(d, 198 + L, 0, 'Br', { marks: [{ k: 'dm', a: null }] });
  addBond(d, oh, c, 1, 'dash'); addBond(d, c, b2, 1, 'dash'); fan(d, c, [[-90, 'plain'], [120, 'wedge'], [75, 'hash']]);
  addBracket(d, { ids: [c], q: -1 });
  rxn(d, 283, 0);
  const o3 = addAtom(d, 336, 0, 'O', { marks: lps(2) }), m3 = addAtom(d, 336 + L, 0); addBond(d, o3, m3); fan(d, m3, [[-75, 'plain'], [30, 'wedge'], [75, 'hash']]);
  addText(d, 382, 0, '+'); addAtom(d, 402, 0, 'Br', { q: -1, marks: lps(4) });
  return d;
}
export function suzuki() {
  const d = newDoc('Suzuki–Miyaura cycle');
  const id = addCycle(d, { x: 0, y: 0, r: 82, n: 4, steps: [
    { i: 'Ar–X', o: '', l: 'oxidative\naddition' }, { i: 'HO^-', o: 'X^-', l: 'ligand\nexchange' },
    { i: "Ar'B(OH)2", o: 'B(OH)3', l: 'trans-\nmetalation' }, { i: '', o: "Ar–Ar'", l: 'reductive\nelimination' }] });
  const c = d.cycles[id], at = i => slotPoint(c, i);
  [['L2Pd', 0], ['L2Pd(Ar)(X)', 2], ['L2Pd(Ar)(OH)', 2], ["L2Pd(Ar)(Ar')", 2]].forEach(([t, v], i) => seat(d, addAtom(d, at(i).x, at(i).y, t, { ox: { v, s: 'sup' } }), at(i)));
  return d;
}
export function radical() {
  const d = newDoc('Homolysis and hydrogen abstraction');
  const a = addAtom(d, 0, 0, 'Br', { marks: lps(3) }), b = addAtom(d, L, 0, 'Br', { marks: lps(3) }), s = addBond(d, a, b);
  push(d, { t: 'bond', id: s }, { t: 'atom', id: a }, 1); push(d, { t: 'bond', id: s }, { t: 'atom', id: b }, 1);
  rxn(d, 70, 0, { above: 'hν' }); addText(d, 114, 0, '2'); addAtom(d, 130, 0, 'Br', { marks: [...lps(3), { k: 'rad', a: null }] });
  const y = 58, r = addAtom(d, 0, y, 'Br', { marks: [...lp(180, -90, 90), { k: 'rad', a: 0 }] }), h = addAtom(d, 40, y, 'H'), c = addAtom(d, 40 + L, y), hc = addBond(d, h, c), q = polar(P(40 + L, y), 60, L);
  addBond(d, c, addAtom(d, q.x, q.y, 'Ph'));
  push(d, { t: 'mark', id: r, i: 3 }, { t: 'gap', a: r, b: h }, 1); push(d, { t: 'bond', id: hc }, { t: 'gap', a: r, b: h }, 1); push(d, { t: 'bond', id: hc }, { t: 'atom', id: c }, 1);
  rxn(d, 122, y); const hb = addAtom(d, 176, y, 'Br', { h: 0, marks: lps(3) }); addBond(d, addAtom(d, 176 - L, y, 'H'), hb); addText(d, 194, y, '+');
  const e = addAtom(d, 218, y, 'C', { show: true, marks: [{ k: 'rad', a: -90 }] }), w = polar(P(218, y), 60, L); addBond(d, e, addAtom(d, w.x, w.y, 'Ph'));
  return d;
}
export const EXAMPLES = [{ name: 'SN2 with a bracketed transition state', make: sn2 }, { name: 'Suzuki–Miyaura cycle with oxidation states', make: suzuki }, { name: 'Radical steps with fishhook arrows', make: radical }];

// Everything around the paper: the dock, the options strip, sheets, the text composer and the on-canvas guides.
import { S, $, on, emit, edit, attempt, commit, cancel, undo, redo, canUndo, canRedo, geo, draw, painter, fit, flush, fresh, open, openById, touch, toScreen, toDoc, zoomAt } from './app.js';
import { TEMPLATE } from './template.js';
import * as M from './model.js';
import * as T from './tools.js';
import { TOOLS, TOOL_LIST, handles, ring, selBox, selectedAtoms, clearSel, buzz, fillAll, changeBond, setLabel, speciesOf, textToAtom, chargeTap, cycleRadius, wipe } from './tools.js';
import { buildScene, slotPoint, anchorPoint } from './scene.js';
import { toSVG, FONT } from './render.js';
import { P, add, sub as less, boxMid, isBox, growBox } from './geom.js';
import { nextStep, autoArrow } from './push.js';
import { roman, overValent, valences } from './chem.js';
import { EXAMPLES, seat } from './examples.js';
import * as X from './export.js';
import * as store from './store.js';
import { I } from './icons.js';

const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'html') n.innerHTML = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v); } kids.flat().forEach(k => k != null && n.append(k)); return n; };

// ---------------------------------------------------------------- Dock
export function buildDock() {
  const nav = $('#tools'); nav.innerHTML = '';
  TOOL_LIST.forEach(([id, name]) => nav.append(el('button', { 'data-t': id, 'aria-pressed': 'false', html: I[id === 'bracket' ? 'bracket' : id] + `<span>${name}</span>`, onclick: () => setTool(id) })));
  $('#b-menu').innerHTML = I.menu; $('#b-undo').innerHTML = I.undo; $('#b-redo').innerHTML = I.redo; $('#b-share').innerHTML = I.share; $('#b-fit').innerHTML = I.fit; $('#b-grid').innerHTML = I.grid;
  $('#b-menu').onclick = menuSheet; $('#b-name').onclick = rename; $('#b-undo').onclick = () => undo(); $('#b-redo').onclick = () => redo(); $('#b-share').onclick = exportSheet; $('#b-fit').onclick = () => fit(); $('#b-grid').onclick = cycleGrid;
  $('#veil').onclick = () => closeSheet(true);
}
export function setTool(id) {
  S.pending = S.hover = S.lastText = null; S.over = ''; if (id !== 'select' && !(id === 'cycle' && [...S.sel].every(s => s[0] === 'y'))) S.sel.clear(); S.tool = id; S.opt.add = false;
  document.querySelectorAll('#tools button').forEach(b => { const o = b.dataset.t === id; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o); }); strip(); draw();
}
function cycleGrid() { const o = ['off', 'hex', 'square']; S.set.grid = o[(o.indexOf(S.set.grid) + 1) % 3]; store.saveSettings(S.set); gridState(); toast({ off: 'Grid off', hex: 'Hexagonal grid, one bond length apart', square: 'Square grid, half a bond length apart' }[S.set.grid]); draw(); }
export function gridState() { $('#b-grid').classList.toggle('on', S.set.grid !== 'off'); $('#b-grid').setAttribute('aria-pressed', S.set.grid !== 'off'); $('#b-grid').innerHTML = S.set.grid === 'square' ? '<svg viewBox="0 0 24 24"><path d="M4 9.500h16M4 14.500h16M9.500 4v16M14.500 4v16"/></svg>' : I.grid; }

// ---------------------------------------------------------------- Options strip
const chip = (html, on, fn, title, cls = '') => el('button', { class: 'chip ' + cls + (on ? ' on' : ''), 'aria-pressed': on == null ? null : String(!!on), 'aria-label': title, html: /\bel\b/.test(cls) ? `<span>${html}</span>` : html, onclick: () => { fn(); strip(); } });
const word = (ic, w) => I[ic] + `<span>${w}</span>`, gap = () => el('i', { class: 'gap' });
const opt = (k, v) => () => { S.opt[k] = v; };
const QUICK = ['C', 'N', 'O', 'F', 'P', 'S', 'Cl', 'Br', 'I', 'H', 'B', 'Si', 'Li', 'Mg', 'Pd', 'R', 'X', 'OH', 'NH2', 'OMe', 'Ph', 'Ar', 'L'];
const sub = s => s.replace(/(\d+)/g, '<sub>$1</sub>');

export function strip() {
  const box = $('#strip'), at = box.scrollLeft, same = box.dataset.k === S.tool + (S.sel.size ? 's' : ''); box.innerHTML = ''; box.dataset.k = S.tool + (S.sel.size ? 's' : ''); const put = (...n) => box.append(...n.flat().filter(Boolean));
  const o = S.opt;
  if (S.sel.size && (S.tool === 'select' || S.tool === 'cycle')) put(selectionStrip());
  else switch (S.tool) {
    case 'select': put(chip(word('select', 'Select all'), null, () => { const d = S.doc; S.sel = new Set([...Object.keys(d.atoms).map(i => 'a' + i), ...Object.keys(d.arrows).map(i => 'r' + i), ...Object.keys(d.texts).map(i => 't' + i), ...Object.keys(d.brackets).map(i => 'k' + i), ...Object.keys(d.cycles).map(i => 'y' + i)]); draw(); }, 'Select everything'), chip(word('check', 'Default template check'), null, checkSheet, 'Check against the default template')); break;
    case 'bond': put(Object.keys({ single: 'Single', double: 'Double', triple: 'Triple', wedge: 'Wedge', hash: 'Hashed wedge', partial: 'Partial (dashed)', partial2: 'Double, one partial', dative: 'Dative', bold: 'Bold', wavy: 'Wavy' }).map(k => chip(I[k], o.bond === k, opt('bond', k), { single: 'Single', double: 'Double', triple: 'Triple', wedge: 'Wedge', hash: 'Hashed wedge', partial: 'Partial bond (dashed)', partial2: 'Double bond, one partial', dative: 'Dative', bold: 'Bold', wavy: 'Wavy' }[k], 'sq'))); break;
    case 'ring': put(Object.entries({ benzene: 'Benzene', r6: 'Cyclohexane', r5: 'Cyclopentane', cp: 'Cyclopentadiene', r3: 'Cyclopropane', r4: 'Cyclobutane', r7: 'Cycloheptane', r8: 'Cyclooctane', chair: 'Chair' }).map(([k, n]) => chip(I[k], o.ring === k, opt('ring', k), n, 'sq'))); break;
    case 'atom': { const known = QUICK.includes(o.atom); put(chip(I.edit, false, () => labelSheet(), 'Type a label', 'sq'), known ? null : chip(sub(o.atom), true, () => {}, o.atom, 'el'), QUICK.map(e => chip(sub(e), o.atom === e, opt('atom', e), e, 'el')), chip(I.more, false, elementSheet, 'More elements and groups', 'sq')); break; }
    case 'text': put(S.lastText ? toAtomChip(S.lastText) : null); break;
    case 'erase': put(chip(word('trash', 'Clear drawing'), null, () => { if (M.isEmpty(S.doc)) return; edit(d => { for (const k of ['atoms', 'bonds', 'arrows', 'texts', 'brackets', 'cycles']) d[k] = {}; }); toast('Cleared. Undo brings it back.'); }, 'Clear drawing')); break;
    case 'pair': put(chip(word('lp', 'Pair'), o.dots === 'lp', opt('dots', 'lp'), 'Lone pair'), chip(word('rad', 'Radical'), o.dots === 'rad', opt('dots', 'rad'), 'Radical electron'), chip(word('fill', 'Fill octet'), o.dots === 'fill', opt('dots', 'fill'), 'Tap an atom to add all its lone pairs'), gap(), chip('All atoms', null, () => { const n = fillAll(); toast(n ? `Added ${n} lone pair${n > 1 ? 's' : ''}.` : 'Every heteroatom already has its lone pairs.'); }, 'Add lone pairs to every heteroatom')); break;
    case 'charge': put(chip(I.pos, o.charge === '+', opt('charge', '+'), 'Positive charge', 'sq'), chip(I.neg, o.charge === '-', opt('charge', '-'), 'Negative charge', 'sq'), chip(I.dplus, o.charge === 'd+', opt('charge', 'd+'), 'Partial positive', 'sq'), chip(I.dminus, o.charge === 'd-', opt('charge', 'd-'), 'Partial negative', 'sq')); break;
    case 'ox': put([['sup', 'Pd<sup>II</sup>', 'Superscript numeral'], ['paren', 'Pd(II)', 'Numeral in brackets'], ['num', '<sup>+2</sup>', 'Number above the atom']].map(([k, h, n]) => chip(h, o.ox.s === k, () => { o.ox = { ...o.ox, s: k }; }, n, 'el')), gap(), [0, 1, 2, 3, 4, 5, 6, 7, 8, -1, -2, -3, -4].map(v => chip(o.ox.s === 'num' ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) : roman(v), o.ox.v === v, () => { o.ox = { ...o.ox, v }; }, 'Oxidation state ' + v, 'el'))); break;
    case 'push': if (S.pending) put(chip(word('close', 'Cancel arrow'), null, () => { S.pending = null; draw(); }, 'Cancel arrow')); else put(chip(word('full', 'Pair'), o.push === 2, opt('push', 2), 'Two-electron arrow'), chip(word('hook', 'Single'), o.push === 1, opt('push', 1), 'One-electron fishhook'), chip(word('flow', 'Large'), o.push === 0, opt('push', 0), 'Large curved arrow with a full-size head'), gap(), chip(word('next', 'Next step'), null, doNext, 'Draw the product these arrows give'), chip(word('arc', 'Even arc'), o.arc, () => { o.arc = !o.arc; }, 'Turn every stroke into a symmetric arc'), chip(word('auto', 'Add pair'), o.autoPair, () => { o.autoPair = !o.autoPair; }, 'Add the lone pair when an arrow starts on a bare heteroatom')); break;
    case 'rxn': { const last = S.lastRxn && S.doc.arrows[S.lastRxn]; put(last ? chip(word('text', 'Reagents'), null, () => compose({ ref: 'r' + S.lastRxn }), 'Add text to the last arrow', 'go') : null, [['fwd', 'Forward'], ['eq', 'Equilibrium'], ['eqf', 'Equilibrium favouring products'], ['res', 'Resonance'], ['retro', 'Retrosynthesis'], ['no', 'No reaction'], ['rdash', 'Dashed']].map(([k, n]) => { const t = k === 'rdash' ? 'dash' : k; return chip(I[k], o.rxn === t, () => { o.rxn = t; S.lastRxn = null; }, n, 'sq'); }), chip(I.plus, o.rxn === 'plus', () => { o.rxn = 'plus'; S.lastRxn = null; }, 'Plus sign', 'sq')); break; }
    case 'bracket': { const b = S.lastBr && S.doc.brackets[S.lastBr]; put([['ts', 'Transition state'], ['sq', 'Square brackets'], ['par', 'Round brackets'], ['n', 'Repeat unit']].map(([k, n]) => chip(k === 'ts' ? word('ts', 'TS') : I[k], o.bracket === k, opt('bracket', k), n, k === 'ts' ? '' : 'sq')), b ? [gap(), chip(I.neg, b.q < 0, () => edit(d => { d.brackets[S.lastBr].q -= 1; }), 'Lower the charge on the bracket', 'sq'), chip(I.pos, b.q > 0, () => edit(d => { d.brackets[S.lastBr].q += 1; }), 'Raise the charge on the bracket', 'sq')] : null); break; }
    case 'cycle': put(cycleStrip(null)); break;
  }
  if (same) box.scrollLeft = at; else box.scrollLeft = 0; requestAnimationFrame(() => { box.classList.toggle('more', box.scrollWidth - box.clientWidth - box.scrollLeft > 8); });
}
/** Offered on captions that read as an ion or a heteroatom species: makes them a real atom that curly arrows can start from. */
function toAtomChip(id) { const t = S.doc.texts[id]; return t && speciesOf(t.s) ? chip(word('atom', 'Convert to atom'), null, () => { const a = edit(d => textToAtom(d, id)); S.lastText = null; if (S.tool === 'select') S.sel = new Set(['a' + a]); buzz(); }, 'Convert this caption to an atom', 'go') : null; }
function stepper(label, val, dec, inc) { return el('span', { class: 'step' }, el('button', { 'aria-label': `Fewer ${label}`, html: I.minus, onclick: () => { dec(); strip(); } }), el('b', {}, `${val} ${label}`), el('button', { 'aria-label': `More ${label}`, html: I.plus, onclick: () => { inc(); strip(); } })); }
function cycleStrip(id) {
  const c = id ? S.doc.cycles[id] : { n: S.opt.cycN, dir: S.opt.cycDir };
  const setN = n => { n = Math.max(2, Math.min(10, n)); S.opt.cycN = n; if (id) { edit(d => { const y = d.cycles[id], occ = geo().occ[id], old = { ...y }; y.n = n; M.fixSteps(y); y.r = Math.max(y.r, cycleRadius(n)); occ.forEach((o, i) => { if (i < n) { const s = less(slotPoint(y, i), slotPoint(old, i)); M.transform(d, { atoms: o.atoms, texts: o.texts, arrows: new Set(), brackets: new Set(), cycles: new Set() }, p => add(p, s)); } }); }); } };
  return [stepper('steps', c.n, () => setN(c.n - 1), () => setN(c.n + 1)), chip(I.cwise, c.dir > 0, () => { S.opt.cycDir = 1; if (id) flipCycle(id, 1); }, 'Clockwise', 'sq'), chip(I.ccwise, c.dir < 0, () => { S.opt.cycDir = -1; if (id) flipCycle(id, -1); }, 'Anticlockwise', 'sq'),
    id ? [chip('Centre label', null, () => compose({ ref: 'y' + id, mid: true }), 'Write in the middle'), gap(), colourChips(), chip(I.trash, null, delSel, 'Delete cycle', 'sq')] : null].flat();
}

function flipCycle(id, dir) { if (S.doc.cycles[id].dir === dir) return; edit(d => { const y = d.cycles[id], occ = geo().occ[id], old = { ...y }; y.dir = dir; occ.forEach((o, i) => { const s = less(slotPoint(y, i), slotPoint(old, i)); M.transform(d, { atoms: o.atoms, texts: o.texts, arrows: new Set(), brackets: new Set(), cycles: new Set() }, p => add(p, s)); }); }); }

function colourChips() { const cur = colourOf(); return el('button', { class: 'chip sq', 'aria-label': 'Colour', html: `<span class="dot" style="background:${cur}"></span>`, onclick: colourSheet }); }
const KIND = { a: 'atoms', b: 'bonds', r: 'arrows', t: 'texts', k: 'brackets', y: 'cycles' };
function targets() { const d = S.doc, r = new Set(S.sel), at = new Set([...S.sel].filter(s => s[0] === 'a').map(s => s.slice(1))); if (at.size > 1) for (const id in d.bonds) if (at.has(d.bonds[id].a) && at.has(d.bonds[id].b)) r.add('b' + id); return [...r].map(s => s[0] === 'm' ? 'a' + s.slice(1).split(':')[0] : s); }
const colourOf = () => { const t = targets()[0]; return t ? S.doc[KIND[t[0]]][t.slice(1)]?.col || '#000000' : '#000000'; };
export function delSel() { const s = [...S.sel]; edit(d => wipe(d, s)); clearSel(); strip(); }

function selectionStrip() {
  const d = S.doc, s = [...S.sel], one = s.length === 1 ? s[0] : null, k = one && one[0], id = one && one.slice(1).split(':')[0], bin = () => chip(I.trash, null, delSel, 'Delete', 'sq');
  const addT = chip(word('plus', 'Add'), S.opt.add, () => { S.opt.add = !S.opt.add; }, 'Add to the selection');
  if (k === 'y') return cycleStrip(id);
  if (k === 'a') {
    const a = d.atoms[id], adj = geo().adj, std = !!valences(a.t, 0), tap = f => () => edit(x => f(x));
    return [chip(sub(a.t === 'C' ? 'C' : a.t), false, () => labelSheet(id), 'Change label', 'el go'), chip(I.neg, a.q < 0, tap(x => chargeTap(x, id, null, '-')), 'Lower charge', 'sq'), chip(I.pos, a.q > 0, tap(x => chargeTap(x, id, null, '+')), 'Raise charge', 'sq'), chip(I.lp, M.count(a, 'lp') > 0, tap(x => { const q = x.atoms[id]; if (M.count(q, 'lp') >= 4) q.marks = q.marks.filter(m => m.k !== 'lp'); else q.marks.push({ k: 'lp', a: null }); }), 'Add lone pair', 'sq'), chip(I.rad, M.count(a, 'rad') > 0, tap(x => { const q = x.atoms[id]; if (M.count(q, 'rad')) q.marks = q.marks.filter(m => m.k !== 'rad'); else q.marks.push({ k: 'rad', a: null }); }), 'Radical', 'sq'), chip(I.dplus, a.marks.some(m => m.k === 'dp'), tap(x => chargeTap(x, id, null, 'd+')), 'Partial positive', 'sq'), chip(I.dminus, a.marks.some(m => m.k === 'dm'), tap(x => chargeTap(x, id, null, 'd-')), 'Partial negative', 'sq'),
      std ? stepper('H', M.hCount(d, id, adj), () => edit(x => { x.atoms[id].h = Math.max(0, M.hCount(x, id, M.adjacency(x)) - 1); }), () => edit(x => { x.atoms[id].h = Math.min(6, M.hCount(x, id, M.adjacency(x)) + 1); })) : null, a.t === 'C' && adj[id].length ? chip('Show C', !!a.show, tap(x => { if (x.atoms[id].show) delete x.atoms[id].show; else x.atoms[id].show = true; }), 'Write the carbon out') : null, chip('Molecule', null, () => { S.sel = new Set(T.molOf(id).map(i => 'a' + i)); draw(); }, 'Select the whole molecule'), addT, colourChips(), bin()].filter(Boolean);
  }
  if (k === 'b') { const b = d.bonds[id], is = q => T.BONDS[q][0] === b.o && T.BONDS[q][1] === b.s; return [...['single', 'double', 'triple', 'wedge', 'hash', 'partial', 'partial2', 'dative', 'bold', 'wavy'].map(q => chip(I[q], is(q), () => { if (q === 'single' && !is(q)) edit(x => Object.assign(x.bonds[id], { o: 1, s: 'plain', side: null })); else if (q !== 'single') changeBond(id, q); }, q, 'sq')), addT, colourChips(), bin()]; }
  if (k === 'r') { const a = d.arrows[id];
    if (a.k === 'push') return [chip(word('full', 'Pair'), a.e === 2, () => edit(x => { x.arrows[id].e = 2; }), 'Two-electron arrow'), chip(word('hook', 'Single'), a.e === 1, () => edit(x => { x.arrows[id].e = 1; }), 'Fishhook'), chip(word('flow', 'Large'), a.e === 0, () => edit(x => { x.arrows[id].e = 0; }), 'Large'), gap(), chip(word('arc', 'Reshape'), null, () => { edit(x => { const z = x.arrows[id], g = buildScene({ ...x, arrows: Object.fromEntries(Object.entries(x.arrows).filter(([i]) => i !== id)) }); if (z.from.t === 'pt' || z.to.t === 'pt') z.c = T_arc(z.c); else z.c = autoArrow(x, g, z.from, z.to, z.e || 2).c; }); }, 'Give the arrow its automatic shape'), chip(word('flipV', 'Other side'), null, () => edit(x => { const z = x.arrows[id], A = z.c[0], B = z.c[z.c.length - 1], v = less(B, A), l2 = v.x * v.x + v.y * v.y || 1; z.c = z.c.map(p => { const w = less(p, A), t = (w.x * v.x + w.y * v.y) / l2; return P(2 * (A.x + v.x * t) - p.x, 2 * (A.y + v.y * t) - p.y); }); }), 'Bend it to the other side'), a.e === 1 ? chip(word('hook', 'Barb'), null, () => edit(x => { x.arrows[id].flip = !x.arrows[id].flip; }), 'Move the barb to the other side') : null, addT, colourChips(), bin()].filter(Boolean);
    return [chip(word('text', 'Reagents'), null, () => compose({ ref: 'r' + id }), 'Text above and below', 'go'), ...[['fwd', 'Forward'], ['eq', 'Equilibrium'], ['eqf', 'Favours products'], ['res', 'Resonance'], ['retro', 'Retrosynthesis'], ['no', 'No reaction'], ['rdash', 'Dashed']].map(([q, n]) => { const t = q === 'rdash' ? 'dash' : q; return chip(I[q], a.t === t, () => edit(x => { x.arrows[id].t = t; }), n, 'sq'); }), a.len !== TEMPLATE.arrow.len ? chip('61.94 pt', null, () => edit(x => { x.arrows[id].len = TEMPLATE.arrow.len; }), 'Reset to the template length') : null, addT, colourChips(), bin()].filter(Boolean); }
  if (k === 't') { const t = d.texts[id]; return [chip(word('edit', 'Edit'), null, () => compose({ ref: one }), 'Edit text', 'go'), toAtomChip(id), chip('<b>B</b>', t.b, () => edit(x => { x.texts[id].b = !t.b; }), 'Bold', 'sq'), chip('<i>I</i>', t.i, () => edit(x => { x.texts[id].i = !t.i; }), 'Italic', 'sq'), chip('X<sub>2</sub>', t.f !== false, () => edit(x => { x.texts[id].f = t.f === false; }), 'Automatic subscripts', 'sq'), addT, colourChips(), bin()].filter(Boolean); }
  if (k === 'k') { const b = d.brackets[id], ch = f => () => edit(x => f(x.brackets[id])); return [...[['ts', 'TS'], ['sq', 'Square'], ['par', 'Round']].map(([q, n]) => chip(I[q], b.t === q, ch(z => { z.t = q; if (q === 'ts') { z.sup = '‡'; z.sub = ''; } else if (z.sup === '‡') z.sup = ''; }), n, 'sq')), chip(I.neg, b.q < 0, ch(z => { z.q--; }), 'Lower charge', 'sq'), chip(I.pos, b.q > 0, ch(z => { z.q++; }), 'Raise charge', 'sq'), chip('Labels', null, () => compose({ ref: one }), 'Superscript and subscript'), addT, colourChips(), bin()]; }
  if (k === 'm') { const what = one.split(':')[1]; return [chip('Automatic position', null, () => edit(x => { const z = x.atoms[id]; if (what === 'q') z.qa = null; else if (what === 'ox') z.ox.a = null; else z.marks[+what].a = null; }), 'Let the app place it'), what === 'q' ? [chip(I.neg, null, () => edit(x => chargeTap(x, id, null, '-')), 'Lower', 'sq'), chip(I.pos, null, () => edit(x => chargeTap(x, id, null, '+')), 'Raise', 'sq')] : null, colourChips(), bin()].flat().filter(Boolean); }
  const at = selectedAtoms(), r = () => { const q = M.reach(S.doc, S.sel); return q; }, mid = () => boxMid(selBox()), turn = a => () => { const c = mid(), q = r(); edit(x => M.transform(x, q, M.rotator(c, a), { turn: a })); }, flip = ax => () => { const c = mid(), q = r(); edit(x => M.transform(x, q, p => ax === 'x' ? P(2 * c.x - p.x, p.y) : P(p.x, 2 * c.y - p.y), { mirror: ax })); };
  return [addT, at.size ? chip(word('ts', 'TS'), null, () => { const ids = [...at]; edit(x => M.addBracket(x, { ids })); }, 'Put in transition-state brackets') : null, chip(word('copy', 'Copy'), null, () => { const q = r(), b = selBox(); S.sel = edit(x => M.duplicate(x, q, b.x1 - b.x0 + 16, 0)); buzz(); }, 'Duplicate'), chip(I.ccw, null, turn(-30), 'Turn 30° left', 'sq'), chip(I.cw, null, turn(30), 'Turn 30° right', 'sq'), at.size ? [chip(I.flipH, null, flip('x'), 'Flip left to right', 'sq'), chip(I.flipV, null, flip('y'), 'Flip top to bottom', 'sq'), chip(word('clean', 'Clean up'), null, () => { edit(x => { const adj = M.adjacency(x), done = new Set(); for (const a of at) if (!done.has(a)) { const c = M.component(x, a, adj); c.forEach(i => done.add(i)); M.cleanUp(x, c); } }); }, 'Restore template bond lengths and angles')] : null, chip(word('align', 'Line up'), null, lineUp, 'Space species evenly in a row'), chip(word('centre', 'Centre'), null, centreUp, 'Centre on one vertical line'), chip(word('fill', 'Lone pairs'), null, () => { const n = fillAll([...at]); toast(n ? `Added ${n} lone pair${n > 1 ? 's' : ''}.` : 'Lone pairs are already complete.'); }, 'Complete the lone pairs'), colourChips(), bin()].flat().filter(Boolean);
}
const T_arc = c => { const A = c[0], B = c[c.length - 1], v = less(B, A), n = P(-v.y, v.x); return [A, P(A.x + v.x * 0.25 - n.x * 0.5, A.y + v.y * 0.25 - n.y * 0.5), P(A.x + v.x * 0.75 - n.x * 0.5, A.y + v.y * 0.75 - n.y * 0.5), B]; };

/** The selected species, reaction arrows and captions, each with its extent and what moves with it. */
function pieces() {
  const g = geo(), d0 = S.doc, r = M.reach(d0, S.sel), none = () => ({ atoms: new Set(), arrows: new Set(), texts: new Set(), brackets: new Set(), cycles: new Set() }), items = [];
  for (const m of g.mols) if ([...m.ids].some(i => r.atoms.has(i))) items.push({ box: m.box, r: { ...none(), atoms: m.ids } });
  for (const id of r.arrows) if (d0.arrows[id].k === 'rxn') { const b = g.box['r' + id]; items.push({ box: b, r: { ...none(), arrows: new Set([id]) } }); } for (const id of r.texts) items.push({ box: g.box['t' + id], r: { ...none(), texts: new Set([id]) }, small: true });
  return items;
}
/** Set the selection out in one row with even gaps. */
function lineUp() {
  const items = pieces(); if (items.length < 2) return toast('Select two or more things to line up.'); items.sort((a, b) => boxMid(a.box).x - boxMid(b.box).x); const y = boxMid(items[0].box).y; let x = items[0].box.x0;
  edit(d => items.forEach((it, i) => { const w = it.box.x1 - it.box.x0, s = P(x - it.box.x0, y - boxMid(it.box).y); M.transform(d, it.r, p => add(p, s)); x += w + (it.small || (items[i + 1] || {}).small ? 7 : 11); }));
}
/** Centre the selection on one vertical line: a caption over its arrow, a label under a structure. The reaction arrow stays put, or else the widest piece. */
function centreUp() {
  const g = geo(), items = [];
  for (const it of pieces()) { const k = Object.keys(g.wraps).find(k => [...it.r.atoms].some(a => g.wraps[k].has(a))), mate = k && items.find(o => o.k === k); if (mate) { it.r.atoms.forEach(a => mate.r.atoms.add(a)); growBox(mate.box, it.box); } else items.push({ ...it, k, box: { ...it.box }, r: { ...it.r, atoms: new Set(it.r.atoms) } }); } // species in one bracket stay together
  for (const it of items) for (const id of it.r.arrows) it.box = g.shaft['r' + id];
  if (items.length < 2) return toast('Select two or more things to centre.');
  const w = it => it.box.x1 - it.box.x0, h = it => it.box.y1 - it.box.y0, side = (a, b) => Math.min(a.box.y1, b.box.y1) - Math.max(a.box.y0, b.box.y0) > Math.min(h(a), h(b)) / 2;
  if (items.some((a, i) => items.some((b, j) => j > i && side(a, b)))) return toast('Some of these sit side by side, so centring would stack them on top of each other.');
  const fix = items.reduce((a, b) => (b.r.arrows.size - a.r.arrows.size || w(b) - w(a)) > 0 ? b : a), x = boxMid(fix.box).x;
  edit(d => items.forEach(it => { const s = P(x - boxMid(it.box).x, 0); M.transform(d, it.r, p => add(p, s)); }));
}
function doNext() {
  const seed = selectedAtoms(); let r; attempt(d => { r = nextStep(d, seed.size ? seed : null); }); if (r.error) { cancel(); return toast(r.error); }
  commit(); buzz(); fit(); toast('Product drawn. Check it, then carry on from there.');
}

// ---------------------------------------------------------------- Guides painted over and under the ink
let gridKey = '';
painter((g, v) => {
  const px = n => n / v.s, d = S.doc, HX = M.L * Math.cos(Math.PI / 6);
  const gk = S.set.grid + (S.set.grid === 'off' ? '' : v.s.toFixed(2)); if (gk !== gridKey) { gridKey = gk; const r = px(1.15); $('#defs').innerHTML = S.set.grid === 'hex' ? `<pattern id="pat" patternUnits="userSpaceOnUse" x="${-HX / 2}" y="${-M.L / 4}" width="${2 * HX}" height="${M.L}"><circle cx="${HX / 2}" cy="${M.L / 4}" r="${r}"/><circle cx="${HX * 1.5}" cy="${M.L * 0.75}" r="${r}"/></pattern>` : S.set.grid === 'square' ? `<pattern id="pat" patternUnits="userSpaceOnUse" x="${-M.L / 4}" y="${-M.L / 4}" width="${M.L / 2}" height="${M.L / 2}"><circle cx="${M.L / 4}" cy="${M.L / 4}" r="${r}"/></pattern>` : ''; }
  const a = toDoc(0, 0), b = toDoc(innerWidth, innerHeight); $('#grid').innerHTML = S.set.grid === 'off' || v.s < 0.8 ? '' : `<rect x="${a.x}" y="${a.y}" width="${b.x - a.x}" height="${b.y - a.y}" fill="url(#pat)"/>`;
  // halos and warnings
  let u = ''; const halo = (id) => { const A = d.atoms[id], lab = g.labels[id]; return lab ? `<rect class="halo" x="${lab.box.x0 - 2.5}" y="${lab.box.y0 - 2.5}" width="${lab.box.x1 - lab.box.x0 + 5}" height="${lab.box.y1 - lab.box.y0 + 5}" rx="4"/>` : `<circle class="halo" cx="${A.x}" cy="${A.y}" r="4.6"/>`; };
  const at = new Set([...S.sel].filter(s => s[0] === 'a').map(s => s.slice(1)));
  const shape = s => { let u = ''; const id = s.slice(1).split(':')[0]; if (s[0] === 'b' && d.bonds[id]) { const e = d.bonds[id], A = d.atoms[e.a], B = d.atoms[e.b]; u += `<path class="halo l" d="M${A.x} ${A.y}L${B.x} ${B.y}" stroke-width="9"/>`; } else if (s[0] === 'a' && d.atoms[id]) u += halo(id); else if (s[0] === 'r' && d.arrows[id] && g.box[s]) { const c = g.curve[id]; if (c) u += `<path class="halo l" d="M${c[0].x} ${c[0].y}${c.slice(1).reduce((q, p, i) => q + (i % 3 === 0 ? 'C' : ' ') + p.x + ' ' + p.y, '')}" stroke-width="7"/>`; else u += rect(g.box[s], 3); } else if (s[0] === 't' && g.box[s]) u += rect(g.box[s], 2.5); else if (s[0] === 'k' && g.box[s]) u += rect(g.box[s], 3); else if (s[0] === 'y' && d.cycles[id]) { const c = d.cycles[id]; u += `<circle class="halo l" cx="${c.x}" cy="${c.y}" r="${c.r}" stroke-width="9"/>`; } else if (s[0] === 'm') { const m = (g.marks[id] || []).find(m => m.ref === s); if (m) u += `<circle class="halo" cx="${m.x}" cy="${m.y}" r="5"/>`; } return u; };
  for (const s of S.sel) u += shape(s);
  if (at.size > 1) for (const id in d.bonds) { const e = d.bonds[id]; if (at.has(e.a) && at.has(e.b)) u += `<path class="halo l" d="M${d.atoms[e.a].x} ${d.atoms[e.a].y}L${d.atoms[e.b].x} ${d.atoms[e.b].y}" stroke-width="9"/>`; }
  if (u) u = `<g class="halos">${u}</g>`; if (S.hover) { const h = shape(S.hover); if (h) u += `<g class="hover">${h}</g>`; }
  for (const id in d.atoms) { const A = d.atoms[id]; if (overValent(A.t, A.q, M.orderAt(d, id, g.adj))) u += `<circle class="bad" cx="${A.x}" cy="${A.y}" r="6.5" stroke-width="${px(1.6)}"/>`; }
  for (const id in d.cycles) { const c = d.cycles[id]; (g.occ[id] || []).forEach((o, i) => { if (isBox(o.box)) return; const s = slotPoint(c, i); u += `<circle class="slot" cx="${s.x}" cy="${s.y}" r="10" stroke-width="${px(1.3)}"/><text class="slotn" x="${s.x}" y="${s.y + 3.2}" font-size="9">${i + 1}</text>`; }); }
  $('#under').innerHTML = u;
  let o = S.over || ''; if (S.pending) { try { o += ring(S.pending.from.t === 'text' ? boxMid(g.box['t' + S.pending.from.id]) : anchorPoint(d, g, S.pending.from), 11, 'snap pulse'); } catch { S.pending = null; } }
  for (const h of handles()) o += h.k === 'turn' ? `<g class="turn" transform="translate(${h.p.x} ${h.p.y}) scale(${1 / v.s})"><circle r="15"/><path d="M5.500-4.500A7 7 0 1 0 7 1M7.500-7v4h-4"/></g>` : `<circle class="handle ${h.k}" cx="${h.p.x}" cy="${h.p.y}" r="${px(h.k === 'bend' ? 7 : 8.500)}" stroke-width="${px(2)}"/>`;
  $('#over').innerHTML = o; $('#over').style.setProperty('--px', px(1));
  // magnifier above the fingertip
  const lp = $('#loupe'), q = S.set.loupe && S.touchy && S.loupe; lp.hidden = !q; if (q) { const c = toScreen(q), D = 108, k = Math.max(v.s * 1.35, 4), w = D / k, up = c.y > 178; lp.firstElementChild.setAttribute('viewBox', `${q.x - w / 2} ${q.y - w / 2} ${w} ${w}`); lp.style.transform = `translate(${Math.max(8, Math.min(innerWidth - D - 8, up ? c.x - D / 2 : c.x + (c.x > innerWidth / 2 ? -D - 56 : 56)))}px, ${up ? c.y - D - 62 : Math.max(60, c.y - D / 2)}px)`; }
  $('#dock').style.setProperty('--bond', `${v.s * M.L}px`);
});
const rect = (b, k) => `<rect class="halo" x="${b.x0 - k}" y="${b.y0 - k}" width="${b.x1 - b.x0 + 2 * k}" height="${b.y1 - b.y0 + 2 * k}" rx="4"/>`;

// ---------------------------------------------------------------- Messages
let tt, ht; export function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => n.classList.remove('on'), Math.max(1700, t.length * 55)); }
on('toast', toast); on('hint', t => { const n = $('#hint'); n.textContent = t; n.classList.add('on'); clearTimeout(ht); ht = setTimeout(() => n.classList.remove('on'), Math.max(2600, t.length * 62)); }); on('paper', () => { $('#hint').classList.remove('on'); });

// ---------------------------------------------------------------- Sheets
let onClose = null;
function sheet(title, body, { foot, cls = '', closed, act } = {}) {
  const s = $('#sheet'); s.innerHTML = ''; s.className = cls; s.setAttribute('aria-label', title); s.append(el('div', { class: 'head' }, el('h2', {}, title), act || '', el('button', { class: 'x', 'aria-label': 'Close', html: I.close, onclick: () => closeSheet(true) })), el('div', { class: 'body' }, body), foot ? el('div', { class: 'foot' }, foot) : ''); s.hidden = false; $('#veil').hidden = cls.includes('low'); onClose = closed || null; document.body.classList.toggle('low', cls.includes('low')); return s;
}
export function closeSheet(byUser) { const s = $('#sheet'); if (s.hidden) return; const f = onClose; onClose = null; s.hidden = true; $('#veil').hidden = true; document.body.classList.remove('low'); if (document.activeElement) document.activeElement.blur(); if (f) f(byUser); }
const row = (ic, name, note, fn, cls = '') => el('button', { class: 'row ' + cls, onclick: fn }, el('span', { class: 'ic', html: I[ic] || '' }), el('span', { class: 'tx' }, el('b', {}, name), note ? el('small', {}, note) : null));
const big = (name, fn, main, ic) => el('button', { class: 'big' + (main ? ' main' : ''), onclick: fn, html: (ic ? I[ic] : '') + `<span>${name}</span>` });

function thumb(d) { try { const m = X.measure(d); if (!m) return '<span class="blank">Empty</span>'; return `<svg viewBox="${m.x} ${m.y} ${m.w} ${m.h}" font-family="${FONT.replace(/"/g, '')}" preserveAspectRatio="xMidYMid meet">${toSVG(m.g.out)}</svg>`; } catch { return ''; } }
function menuSheet() {
  flush(); const docs = store.listDocs(), body = el('div');
  body.append(el('div', { class: 'pair' }, big('New drawing', () => { closeSheet(); fresh('Untitled'); setTool('bond'); }, true, 'plus'), big('Open file', openFile, false, 'folder')));
  if (docs.length) body.append(el('h3', {}, 'Drawings on this device'), el('ul', { class: 'docs' }, docs.map(x => { const d = store.loadDoc(x.id); if (!d) return null; return el('li', { class: x.id === S.base.id ? 'on' : '' }, el('button', { class: 'open', onclick: () => { closeSheet(); openById(x.id); }, html: `<span class="th">${thumb(d)}</span><b></b>` }), el('button', { class: 'del', 'aria-label': 'Delete ' + x.name, html: I.trash, onclick: e => askDelete(e.currentTarget.parentNode, x) })); }).filter(Boolean)));
  body.querySelectorAll('.docs b').forEach((b, i) => { b.textContent = docs.filter(x => store.loadDoc(x.id))[i].name; });
  body.append(el('h3', {}, 'Examples'), ...EXAMPLES.map(e => row('push', e.name, null, () => { closeSheet(); open(e.make()); setTool('select'); })));
  body.append(el('h3', {}, 'Drawing'), toggle('Lock to default template', 'Bonds stay 14.4 pt and reaction arrows 61.94 pt', 'lock'), toggle('Magnifier', 'Shows what is under your finger while you draw', 'loupe'), row('check', 'Check against default template', 'Lengths, angles, arrows and colours', checkSheet), row('help', 'Gestures and tips', null, helpSheet));
  sheet('Fishhook', body);
}
function askDelete(li, x) { li.innerHTML = ''; li.append(el('p', {}, `Delete “${x.name}”? This can't be undone.`), el('div', { class: 'pair' }, big('Keep', menuSheet), big('Delete', () => { store.deleteDoc(x.id); if (x.id === S.base.id) { S.base = { ...S.base }; const nx = store.listDocs()[0]; S.doc = S.base = M.newDoc(); if (!nx || !openById(nx.id)) fresh('Untitled'); } menuSheet(); }, true))); }
function toggle(name, note, key) { const b = el('button', { class: 'row sw', role: 'switch', 'aria-checked': String(S.set[key]), onclick: () => { S.set[key] = !S.set[key]; b.setAttribute('aria-checked', S.set[key]); store.saveSettings(S.set); strip(); draw(); } }, el('span', { class: 'tx' }, el('b', {}, name), el('small', {}, note)), el('span', { class: 'knob' })); return b; }
function openFile() { const i = el('input', { type: 'file', accept: '.fishhook,.json,application/json' }); i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const d = X.readAppFile(await f.text()); closeSheet(); open(d); } catch { toast('That file is not a Fishhook drawing. Choose a .fishhook file.'); } }; i.click(); }
function rename() { const i = el('input', { type: 'text', value: S.base.name, 'aria-label': 'Drawing name', maxlength: 80 }), done = () => { const v = i.value.trim(); if (v) edit(d => { d.name = v; }); closeSheet(); }; i.onkeydown = e => { if (e.key === 'Enter') done(); }; sheet('Rename drawing', i, { cls: 'low', act: big('Rename', done, true) }); i.focus(); i.select(); }
function helpSheet() {
  const li = t => el('li', {}, el('b', {}, t[0]), ' ' + t[1]);
  sheet('Gestures and tips', el('div', { class: 'help' }, el('h3', {}, 'Anywhere'), el('ul', {}, [['Two fingers', 'move and zoom the page.'], ['Two-finger tap', 'undoes. Three fingers redo.'], ['Press and hold', 'selects what is under your finger, whichever tool is active.']].map(li)), el('h3', {}, 'Drawing'), el('ul', {}, [['Bonds', 'Tap an atom to grow one, or drag it out. Tap a bond to change its order.'], ['Rings and chains', 'Tap an atom or bond to attach a ring. Drag to draw a chain.'], ['Selecting', 'Tap once for an atom, again for the whole molecule, or draw around several things.'], ['Line up and Centre', 'put the selection in one row, or on one vertical line.']].map(li)), el('h3', {}, 'Mechanisms'), el('ul', {}, [['Curly arrows', 'Draw one freehand and it is smoothed onto the nearest lone pair, bond or atom. Or tap the source, then the target.'], ['Next step', 'reads your curly arrows and draws the product after a reaction arrow.'], ['Lone pairs and charges', 'Tap for automatic placement. Drag outwards from the atom to choose the side.'], ['Transition states', 'Bracket tool: tap a structure, or drag a box around separate species. The brackets grow with the drawing.'], ['Cycles', 'Tap to place one, tap a number to add an intermediate, tap an arc for reagents, by-products and step names. Arrows make room for whatever sits on the ring. A numeral in brackets, as in Pd(II), becomes the oxidation state.']].map(li)), el('h3', {}, 'Text'), el('ul', {}, [['Formulas', 'K2CO3 becomes K₂CO₃ by itself. Type _ for subscript and ^ for superscript, as in X^- or R_{f}.'], ['Labels', 'Type groups as you would say them (OMe, CO2Me, NHBoc). They turn round when the bond comes from the right.'], ['Ions', 'Type I- or HO- as a caption, then Convert to atom. Starting a curly arrow on one converts it too.']].map(li))));
}
function checkSheet() {
  const f = X.templateCheck(S.doc), body = el('div'); if (M.isEmpty(S.doc)) body.append(el('p', {}, 'Nothing to check yet. Draw something first.')); else if (!f.length) body.append(el('p', { class: 'good', html: I.check + '<span>Bond lengths, angles, reaction arrows and colours all match the default template.</span>' }));
  else { body.append(el('p', {}, `${f.length} thing${f.length > 1 ? 's differ' : ' differs'} from the default template. Tap one to go to it.`), ...f.slice(0, 40).map(x => row('warn', x.t, null, () => { closeSheet(); setTool('select'); S.sel = new Set([x.ref]); emit('sel'); const b = selBox(); if (b) { const c = boxMid(b); fit({ x0: c.x - 55, x1: c.x + 55, y0: c.y - 55, y1: c.y + 55 }); } }))); if (f.some(x => x.ref[0] === 'r' && x.t.startsWith('Reaction'))) body.append(big('Set all reaction arrows to 61.94 pt', () => { edit(d => { for (const a of Object.values(d.arrows)) if (a.k === 'rxn') a.len = TEMPLATE.arrow.len; }); checkSheet(); })); }
  if (f.some(x => /^[ab]/.test(x.ref))) body.append(big('Clean up those structures', () => { edit(d => { const adj = M.adjacency(d), done = new Set(); for (const x of f) if (/^[ab]/.test(x.ref)) { const i = x.ref.slice(1), a = x.ref[0] === 'a' ? i : d.bonds[i].a; if (done.has(a)) continue; const c = M.component(d, a, adj); c.forEach(q => done.add(q)); M.cleanUp(d, c); } }); checkSheet(); }));
  sheet('Default template check', body);
}
function colourSheet() { const now = colourOf(); sheet('Colour', el('div', { class: 'swatches' }, TEMPLATE.palette.map(c => el('button', { 'aria-pressed': String(c.hex === now), onclick: () => { const t = targets(); edit(d => t.forEach(s => { const o = d[KIND[s[0]]][s.slice(1)]; if (o) { if (c.hex === '#000000') delete o.col; else o.col = c.hex; } })); closeSheet(); strip(); } }, el('span', { class: 'dot', style: `background:${c.hex}` }), c.name))), { cls: 'low' }); }
const TABLE = [['Main group', 'H D C N O F Si P S Cl Se Br I B Al Ge Sn As Sb Te Li Na K Mg Ca Cs Rb Zn'], ['Metals', 'Sc Ti V Cr Mn Fe Co Ni Cu Y Zr Nb Mo Ru Rh Pd Ag Cd Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi La Ce Nd Sm Eu Gd Yb M [M] [Pd]'], ['Alkyl and aryl', 'Me Et nPr iPr nBu sBu tBu Cy Ad Ph Bn Ar Mes Dipp PMP R R\' EWG EDG'], ['Functional groups', 'OH OMe OEt OAc OBn OTf OTs OMs OTBS NH2 NMe2 NHBoc NHR NO2 CN CHO CO2H CO2Me CO2Et CO2R CONH2 COCl CF3 SO2Ph SO2R SH SPh SF5 N3 B(OH)2 Bpin BF3K SnBu3 SiMe3 MgBr ZnCl PPh3 PR3'], ['Placeholders', 'X Y Z L Ln Nu E LG PG Base'], ['Species for cycles', 'L2Pd L2Pd(Ar)(X) LnNi LnCu LnRh LnIr Cp2Ti [Ru] [Ir] HX']];
function elementSheet(id) { const target = typeof id === 'string' ? id : null; sheet('Elements and groups', el('div', {}, big('Type a label', () => labelSheet(target), false, 'edit'), ...TABLE.map(([n, l]) => [el('h3', {}, n), el('div', { class: 'keys' }, l.split(' ').map(e => el('button', { html: sub(e), onclick: () => { if (target) edit(d => setLabel(d, target, e)); else { S.opt.atom = e; } closeSheet(); strip(); } })))]).flat())); }

// While text is being typed, keep the thing it belongs to in the strip of paper above the sheet and keyboard.
let spot = null, home = null;
function watch(at) { spot = at || null; home = { ...S.view }; if (spot && S.view.s < 1.7) { const c = toScreen(spot); zoomAt(c.x, c.y, 2 / S.view.s); } [60, 380].forEach(t => setTimeout(keepInSight, t)); }
function unwatch() { if (home && spot) { S.view = home; draw(); } spot = home = null; }
export function keepInSight() { if (!spot || $('#sheet').hidden) return; const top = 52, end = $('#sheet').getBoundingClientRect().top, c = toScreen(spot), m = Math.min(46, (end - top) / 3); let dx = 0, dy = 0; if (c.y > end - m || c.y < top + m) dy = (top + end) / 2 - c.y; if (c.x < 70 || c.x > innerWidth - 70) dx = innerWidth / 2 - c.x; if (dx || dy) { S.view.x += dx; S.view.y += dy; draw(); } }

// ---------------------------------------------------------------- Text composer: edits show on the page as you type
const KEYS = ['X₂', 'X²', '°C', 'Δ', 'hν', '→', '·', '–', '−', '±', '‡', 'α', 'β', 'γ', 'δ', 'σ', 'π', 'μ', 'λ', '′', '≈', 'mol%', 'equiv', 'rt'];
function composer(title, fields, { live, done, undoOnClose = true, at }) {
  let ok = false; watch(at); const ins = fields.map(f => { const n = el(f.multi ? 'textarea' : 'input', { type: f.multi ? null : 'text', rows: f.multi ? (f.rows || 1) : null, placeholder: f.hint, 'aria-label': f.label, autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: f.multi ? 'enter' : 'done' }); n.value = f.value || ''; const grow = () => { if (f.multi) { n.style.height = 'auto'; n.style.height = Math.min(110, n.scrollHeight + 3) + 'px'; } }; n.oninput = () => { grow(); live && live(vals()); }; requestAnimationFrame(grow); n.onkeydown = e => { if (e.key === 'Enter' && (!f.multi || e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(); } }; n.onfocus = () => { cur = n; }; return n; });
  let cur = ins[0]; const vals = () => ins.map(i => i.value), finish = () => { ok = true; done(vals()); closeSheet(); strip(); };
  const type = k => { const n = cur, a = n.selectionStart ?? n.value.length, b = n.selectionEnd ?? a, sel = n.value.slice(a, b), s = k === 'X₂' ? `_{${sel}}` : k === 'X²' ? `^{${sel}}` : k, back = k === 'X₂' || k === 'X²' ? 1 : 0; n.setRangeText(s, a, b, 'end'); if (back && !sel) n.setSelectionRange(a + s.length - 1, a + s.length - 1); n.focus(); live && live(vals()); };
  sheet(title, el('div', { class: 'fields' + (fields.length > 1 ? ' two' : '') }, ins.map((n, i) => el('label', {}, fields.length > 1 ? el('span', {}, fields[i].label) : null, n)), el('div', { class: 'sym' }, KEYS.map(k => el('button', { html: k, 'aria-label': k === 'X₂' ? 'Subscript' : k === 'X²' ? 'Superscript' : k, onpointerdown: e => { e.preventDefault(); type(k); } })))), { cls: 'low', act: big('Done', finish, true), closed: () => { unwatch(); if (!ok && undoOnClose) { cancel(); draw(); } } });
  ins[0].focus(); ins[0].setSelectionRange(ins[0].value.length, ins[0].value.length);
}
export function labelSheet(id) {
  const a = id && S.base.atoms[id], put = v => { if (!a) return; if (v.trim()) attempt(d => setLabel(d, id, v)); else { cancel(); } };
  composer(a ? 'Atom label' : 'Label to place', [{ label: 'Label', value: a ? (a.t === 'C' ? '' : a.t) : '', hint: 'OMe, NHBoc, L2Pd, Br-' }], { at: a ? P(a.x, a.y) : null, live: ([v]) => put(v), done: ([v]) => { if (a) { put(v); commit(); } else if (v.trim()) { S.opt.atom = v.trim(); if (S.tool !== 'atom') setTool('atom'); } } });
}
export function compose(sp) {
  const d0 = S.base;
  if (sp.slot) { const { id, i } = sp.slot, at = slotPoint(d0.cycles[id], i), put = v => { if (!v.trim()) return cancel(); attempt(d => { const [t, ox] = splitOx(v.trim()), a = M.addAtom(d, at.x, at.y); setLabel(d, a, t); if (ox != null) d.atoms[a].ox = { v: ox, s: 'sup' }; seat(d, a, at); }); };
    return composer(`Intermediate ${i + 1}`, [{ label: 'Species', hint: 'L2Pd(0), ArPd(II)L2' }], { at, live: ([v]) => put(v), done: ([v]) => { put(v); commit(); }}); }
  if (sp.new) { let made = null; const put = v => { if (!v.trim()) { made = null; return cancel(); } made = attempt(d => M.addText(d, sp.new.x, sp.new.y, v)); }; return composer('Caption', [{ label: 'Text', multi: true, hint: 'Pd(OAc)2, K2CO3' }], { at: sp.new, live: ([v]) => put(v), done: ([v]) => { put(v); commit(); S.lastText = made; } }); }
  const k = sp.ref[0], id = sp.ref.slice(1);
  if (k === 'a') return labelSheet(id);
  if (k === 't') { const put = v => attempt(d => { if (v.trim()) d.texts[id].s = v; else delete d.texts[id]; }); return composer('Caption', [{ label: 'Text', multi: true, value: d0.texts[id].s }], { at: P(d0.texts[id].x, d0.texts[id].y), live: ([v]) => put(v), done: ([v]) => { put(v); commit(); S.lastText = id; } }); }
  if (k === 'r' && d0.arrows[id].k === 'rxn') { const put = ([a, b]) => attempt(d => Object.assign(d.arrows[id], { above: a.trimEnd(), below: b.trimEnd() })); return composer('Reagents and conditions', [{ label: 'Above', multi: true, value: d0.arrows[id].above, hint: 'Pd(OAc)2, K2CO3' }, { label: 'Below', multi: true, value: d0.arrows[id].below, hint: 'THF, 80 °C' }], { at: P(d0.arrows[id].x, d0.arrows[id].y), live: put, done: v => { put(v); T.makeRoom(S.doc, id); touch(); commit(); } }); }
  if (k === 'k') { const b = d0.brackets[id], put = ([p, q]) => attempt(d => Object.assign(d.brackets[id], { sup: p, sub: q })); return composer('Bracket labels', [{ label: 'Top right', value: b.sup, hint: '‡' }, { label: 'Bottom right', value: b.sub, hint: 'n' }], { at: P(geo().brk[id].x1, geo().brk[id].y0), live: put, done: v => { put(v); commit(); } }); }
  if (k === 'y' && sp.mid) { const put = ([v]) => attempt(d => { d.cycles[id].mid = v.trimEnd(); }); return composer('Centre of the cycle', [{ label: 'Text', multi: true, value: d0.cycles[id].mid, hint: 'Pd cycle' }], { at: P(d0.cycles[id].x, d0.cycles[id].y), live: put, done: v => { put(v); commit(); } }); }
  if (k === 'y') { const i = sp.arc, s = d0.cycles[id].steps[i], put = ([a, b, c]) => attempt(d => { d.cycles[id].steps[i] = { i: a.trim(), o: b.trim(), l: c.trimEnd() }; }); return composer(`Step ${i + 1}`, [{ label: 'Goes in', value: s.i, hint: 'Ar–X' }, { label: 'Comes out', value: s.o, hint: 'X^-' }, { label: 'Step name', value: s.l, hint: 'oxidative addition', multi: true }], { at: geo().arcs[id][i].M, live: put, done: v => { put(v); commit(); } }); }
}
on('compose', compose);
/** "L2Pd(0)" -> ["L2Pd", 0] */
function splitOx(t) { const m = /\((0|[-−]?(?:I{1,3}|IV|VI{0,3}))\)/.exec(t); if (!m) return [t, null]; const v = { 0: 0, I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 }[m[1].replace(/[-−]/, '')]; return [t.replace(m[0], ''), /[-−]/.test(m[1]) ? -v : v]; }

// ---------------------------------------------------------------- Export
let form = 'png', white = true, onlySel = false;
function exportSheet() {
  if (M.isEmpty(S.base)) return toast('Draw something first, then export it.'); const hasSel = S.sel.size > 0 && S.tool === 'select'; if (!hasSel) onlySel = false;
  const doc = onlySel ? X.subset(S.base, S.sel) : S.base, plan = X.pngPlan(doc); if (!plan) return toast('There is nothing visible to export.'); const { m, dpi, px, py } = plan, cm = v => (v / 72 * 2.54).toFixed(1), name = X.safeName(doc.name);
  const F = { png: ['PNG', `For Word, PowerPoint and messages. ${px} × ${py} px at ${dpi} dpi${dpi < TEMPLATE.dpi ? ' (reduced so that a phone can render it)' : ''}.`], svg: ['SVG', 'Vector, true size in points.'], cdxml: ['ChemDraw', 'Editable CDXML with the default template document settings. Cycles arrive as separate curves and captions.'], fishhook: ['Fishhook', 'Reopens here with everything editable.'] };
  const make = async () => { if (form === 'png') return new File([await X.pngFile(doc, white)], name + '.png', { type: 'image/png' }); if (form === 'svg') return new File([X.svgFile(doc, white)], name + '.svg', { type: 'image/svg+xml' }); if (form === 'cdxml') return new File([X.cdxmlFile(doc)], name + '.cdxml', { type: 'chemical/x-cdxml' }); return new File([X.appFile(doc)], name + '.fishhook', { type: 'application/json' }); };
  const ready = make().catch(() => null), file = async () => (await ready) || make();
  const save = f => { const a = el('a', { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); };
  const guard = fn => async () => { try { await fn(); } catch (e) { if (e && e.name === 'AbortError') return; toast('That did not work in this browser. Try Save file instead.'); } };
  const shareable = !!navigator.canShare && (() => { try { return navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; } })();
  const n = X.templateCheck(doc).length, body = el('div', {}, el('div', { class: 'preview', html: thumb(doc) }), el('p', { class: 'size' }, `${m.w.toFixed(0)} × ${m.h.toFixed(0)} pt (${cm(m.w)} × ${cm(m.h)} cm) at template size`), n ? row('warn', `${n} thing${n > 1 ? 's differ' : ' differs'} from the default template`, 'Tap to review', checkSheet) : null,
    el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Format' }, Object.keys(F).map(k => el('button', { role: 'radio', 'aria-checked': String(form === k), onclick: () => { form = k; exportSheet(); } }, F[k][0]))), el('p', { class: 'about' }, F[form][1]),
    form === 'png' || form === 'svg' ? el('button', { class: 'row sw', role: 'switch', 'aria-checked': String(white), onclick: () => { white = !white; exportSheet(); } }, el('span', { class: 'tx' }, el('b', {}, 'White background')), el('span', { class: 'knob' })) : null, hasSel ? el('button', { class: 'row sw', role: 'switch', 'aria-checked': String(onlySel), onclick: () => { onlySel = !onlySel; exportSheet(); } }, el('span', { class: 'tx' }, el('b', {}, 'Selection only')), el('span', { class: 'knob' })) : null);
  const foot = [shareable ? big('Share', guard(async () => { const f = await file(); if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: doc.name }); else { save(f); toast(`${f.name} saved. This browser can't share this file type directly.`); } }), true, 'share') : null, big('Save file', guard(async () => { const f = await file(); save(f); toast(`Saved ${f.name}`); }), !shareable), form === 'png' && navigator.clipboard && window.ClipboardItem ? big('Copy', guard(async () => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': X.pngFile(doc, white) })]); toast('Image copied'); })) : null];
  sheet('Export', body, { foot: foot.filter(Boolean) });
}

// ---------------------------------------------------------------- Keep the frame in step with the state
export function refresh() { $('#b-undo').disabled = !canUndo(); $('#b-redo').disabled = !canRedo(); $('#b-name').textContent = S.base.name; }
on('change', () => { refresh(); if ($('#sheet').hidden) strip(); }); on('sel', strip); on('strip', strip); on('tool', setTool); on('open', () => { S.lastRxn = S.lastBr = S.lastText = null; refresh(); strip(); });

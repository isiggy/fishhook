// Shared state, history, view and drawing loop.
import { newDoc, clone, isEmpty, L } from './model.js';
import { buildScene, inkBox } from './scene.js';
import { toSVG } from './render.js';
import { emptyBox, growBox, isBox, P } from './geom.js';
import * as store from './store.js';

export const S = {
  doc: null, base: null, g: null, sel: new Set(), tool: 'bond', pending: null, over: '', under: '', loupe: null, hover: null,
  opt: { bond: 'single', ring: 'benzene', atom: 'O', dots: 'lp', charge: '+', ox: { v: 2, s: 'sup' }, push: 2, arc: false, autoPair: true, rxn: 'fwd', bracket: 'ts', cycN: 4, cycDir: 1, add: false },
  set: { lock: true, grid: 'off', loupe: true, last: null, seen: false },
  view: { s: 2.7, x: 0, y: 0 },
};
S.set = store.loadSettings(S.set);
export const $ = q => document.querySelector(q);

const subs = {}; export const on = (e, f) => { (subs[e] ||= []).push(f); }; export const emit = (e, a) => (subs[e] || []).forEach(f => f(a));

// ---------------------------------------------------------------- History
const past = [], future = [];
export const canUndo = () => past.length > 0, canRedo = () => future.length > 0;
/** Try an edit on top of the last committed state; nothing is final until commit(). */
export function attempt(fn) { S.doc = clone(S.base); const r = fn(S.doc); touch(); return r; }
/** Back to the committed drawing before the next preview step; g is its geometry, if known. */
export function rewind(g) { if (S.doc !== S.base) { S.doc = S.base; S.g = g || null; dirty = true; } }
export function cancel() { if (S.doc !== S.base) { S.doc = S.base; touch(); } S.loupe = null; }
export function commit() {
  const a = JSON.stringify(S.base), b = JSON.stringify(S.doc); if (a === b) { S.doc = S.base; return false; }
  past.push(a); if (past.length > 200) past.shift(); future.length = 0; S.base = S.doc; keep(); prune(); emit('change'); return true;
}
export const edit = fn => { const r = attempt(fn); commit(); return r; };
function swap(from, to) { if (!from.length) return false; to.push(JSON.stringify(S.base)); S.doc = S.base = JSON.parse(from.pop()); S.pending = null; keep(); prune(); touch(); emit('change'); return true; }
export const undo = () => swap(past, future), redo = () => swap(future, past);
let timer; function keep() { clearTimeout(timer); timer = setTimeout(flush, 250); }
let warned = false;
export function flush() { clearTimeout(timer); if (!S.base) return; if (!isEmpty(S.base) || store.loadDoc(S.base.id)) { const ok = store.saveDoc(S.base); if (!ok && !warned) { warned = true; emit('toast', 'This browser is not letting the app save. Export the drawing before you close it.'); } } S.set.last = S.base.id; store.saveSettings(S.set); }
/** Drop selected items that no longer exist. */
function prune() { const d = S.doc, map = { a: 'atoms', b: 'bonds', r: 'arrows', t: 'texts', k: 'brackets', y: 'cycles' }; for (const s of [...S.sel]) { if (s[0] === 'm') { const [id, i] = s.slice(1).split(':'), a = d.atoms[id]; if (!a || (i === 'q' ? !a.q : i === 'ox' ? !a.ox : !a.marks[+i])) S.sel.delete(s); } else if (!d[map[s[0]]][s.slice(1)]) S.sel.delete(s); } }

export function open(d) { flush(); past.length = future.length = 0; S.doc = S.base = d; S.sel = new Set(); S.pending = null; S.over = S.under = ''; S.set.last = d.id; store.saveSettings(S.set); touch(true); fit(); emit('change'); emit('open'); }
export function openById(id) { const d = store.loadDoc(id); if (d) open(d); return !!d; }
export const fresh = name => open(newDoc(name));

// ---------------------------------------------------------------- View
export const toDoc = (x, y) => P((x - S.view.x) / S.view.s, (y - S.view.y) / S.view.s);
export const toScreen = p => P(p.x * S.view.s + S.view.x, p.y * S.view.s + S.view.y);
/** Finger reach in points: generous when zoomed in, never wider than most of a bond. */
export const reachPt = (touchy = true) => Math.min((touchy ? 25 : 11) / S.view.s, L * 0.66);
export function openArea() { const r = $('#paper').getBoundingClientRect(), t = $('#bar').getBoundingClientRect(), d = $('#dock').getBoundingClientRect(), side = d.height > d.width; return side ? { x0: d.right, x1: r.width - (r.height < 520 ? 60 : 0), y0: t.bottom, y1: $('#strip').getBoundingClientRect().top - 22 } : { x0: 0, x1: r.width, y0: t.bottom, y1: d.top - 46 }; }
export function fit(box) {
  const a = openArea(), g = geo(), b = box || (g.out.length ? inkBox(g.out) : isEmpty(S.doc) ? null : emptyBox()); if (b) for (const id in S.doc.cycles) if (!box) { const c = S.doc.cycles[id]; growBox(b, { x0: c.x - c.r - 14, x1: c.x + c.r + 14, y0: c.y - c.r - 14, y1: c.y + c.r + 14 }); }
  const w = a.x1 - a.x0, h = a.y1 - a.y0;
  if (!b || !isBox(b)) { S.view = { s: 2.7, x: a.x0 + w / 2, y: a.y0 + h / 2 }; } else { const s = Math.max(0.35, Math.min(3.2, (w - 36) / (b.x1 - b.x0), (h - 36) / (b.y1 - b.y0))); S.view = { s, x: a.x0 + w / 2 - s * (b.x0 + b.x1) / 2, y: a.y0 + h / 2 - s * (b.y0 + b.y1) / 2 }; }
  draw(); emit('view');
}
export function zoomAt(x, y, k) { const v = S.view, s = Math.max(0.3, Math.min(14, v.s * k)), r = s / v.s; S.view = { s, x: x - (x - v.x) * r, y: y - (y - v.y) * r }; draw(); emit('view'); }

// ---------------------------------------------------------------- Drawing loop
let dirty = true, queued = false;
export function touch(now) { dirty = true; S.g = null; if (now) render(); else draw(); }
export function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render(); }); } }
/** Geometry for the current document, built when first needed. */
export const geo = () => S.g || (S.g = buildScene(S.doc));
const painters = []; export const painter = f => painters.push(f);
function render() {
  const g = geo(), v = S.view;
  if (dirty) { $('#ink').innerHTML = toSVG(g.out); dirty = false; }
  $('#world').setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.s})`);
  painters.forEach(f => f(g, v));
}

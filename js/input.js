// Fingers, pen and mouse on the paper. One pointer draws, two pan and zoom, a two-finger tap undoes.
import { S, $, toDoc, reachPt, cancel, rewind, geo, draw, zoomAt, undo, redo, emit, fit } from './app.js';
import { TOOLS, pick, selectOnly, buzz, hoverRef } from './tools.js';

const pts = new Map(); let act = null, pinch = null, hold = 0, peak = 0, t0 = 0, strayed = false, penSeen = 0;
const paper = () => $('#paper');

function end() { clearTimeout(hold); act = null; S.loupe = null; S.over = ''; }
function drop() { if (act) { try { cancel(); } finally { end(); draw(); } } }

/** Light up what a click would act on. Fingers do not hover, so this is for a mouse, trackpad or pen. */
function hover(ev) { const r = !ev || ev.pointerType === 'touch' || pts.size ? null : hoverRef(toDoc(ev.clientX, ev.clientY)); if (r !== S.hover) { S.hover = r; draw(); } }

function down(ev) {
  if (ev.pointerType === 'mouse' && ev.button > 1) return; ev.preventDefault();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (ev.pointerType === 'pen') penSeen = Date.now(); else if (ev.pointerType === 'touch' && Date.now() - penSeen < 600) return; // resting palm
  try { paper().setPointerCapture(ev.pointerId); } catch { /* synthetic event */ }
  pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY });
  S.hover = null;
  if (pts.size === 1) {
    peak = 1; t0 = performance.now(); strayed = false; emit('paper');
    if (ev.pointerType === 'mouse' && ev.button === 1) { act = { pan: true }; return; }
    const touchy = ev.pointerType !== 'mouse', p = toDoc(ev.clientX, ev.clientY), R = reachPt(touchy);
    const g = geo(); act = { h: TOOLS[S.tool].down(p, R), g, p, moved: false, touchy, slop: touchy ? 7 : 3 }; S.touchy = touchy; draw();
    hold = setTimeout(() => { if (!act || act.moved) return; const hit = pick(p, R); if (!hit) return; cancel(); end(); S.pending = null; selectOnly(hit.ref); buzz(18); emit('tool', 'select'); }, 480);
  } else { peak = Math.max(peak, pts.size); drop(); S.pending = null; const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
}
function move(ev) {
  const q = pts.get(ev.pointerId); if (!q) return hover(ev); const px = q.x, py = q.y; q.x = ev.clientX; q.y = ev.clientY; if (Math.hypot(q.x - q.x0, q.y - q.y0) > 12) strayed = true;
  if (pts.size > 1) { if (!pinch) return; const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; if (Math.abs(d - pinch.d) > 8 || Math.hypot(x - pinch.x, y - pinch.y) > 3) { S.view.x += x - pinch.x; S.view.y += y - pinch.y; zoomAt(x, y, d / (pinch.d || 1)); pinch = { d, x, y }; } return; }
  if (!act) return; if (act.pan) { S.view.x += q.x - px; S.view.y += q.y - py; draw(); emit('view'); return; }
  if (!act.moved) { if (Math.hypot(q.x - q.x0, q.y - q.y0) < act.slop) return; act.moved = true; clearTimeout(hold); }
  if (act.h.trace && ev.getCoalescedEvents) { const c = ev.getCoalescedEvents(); for (let i = 0; i < c.length - 1; i++) act.h.trace(toDoc(c[i].clientX, c[i].clientY)); }
  rewind(act.g); act.h.move(toDoc(q.x, q.y)); draw();
}
function up(ev) {
  const q = pts.get(ev.pointerId); if (!q) return; pts.delete(ev.pointerId); clearTimeout(hold);
  if (peak > 1) {
    if (pts.size === 1) pinch = null; if (pts.size) return; pinch = null;
    if (!strayed && performance.now() - t0 < 420 && ev.type === 'pointerup') { if (peak === 2) { emit('toast', undo() ? 'Undone' : 'Nothing to undo'); } else { emit('toast', redo() ? 'Redone' : 'Nothing to redo'); } } return;
  }
  if (!act) return; const a = act; if (a.pan) { act = null; return; }
  if (ev.type === 'pointercancel') { drop(); return; }
  try { a.h.up(toDoc(q.x, q.y), a.moved); } finally { end(); draw(); }
  if (ev.target === paper()) hover(ev);
}
/** Browsers occasionally swallow the click of a tap that follows a fast stroke. If a button was tapped and no click came, send it. */
function sureTaps() {
  let btn = null, x = 0, y = 0, timer = 0, sent = null, at = 0;
  document.addEventListener('pointerdown', e => { btn = e.pointerType === 'mouse' ? null : e.target.closest?.('button'); x = e.clientX; y = e.clientY; }, true);
  document.addEventListener('pointercancel', () => { btn = null; }, true);
  document.addEventListener('pointerup', e => { const b = btn; btn = null; if (!b || b !== e.target.closest?.('button') || Math.hypot(e.clientX - x, e.clientY - y) > 12) return; clearTimeout(timer); timer = setTimeout(() => { if (!b.isConnected || b.disabled) return; sent = b; at = performance.now(); b.click(); }, 110); }, true);
  document.addEventListener('click', e => { if (!e.isTrusted) return; clearTimeout(timer); if (sent && performance.now() - at < 450 && e.target.closest?.('button') === sent) { e.stopImmediatePropagation(); e.preventDefault(); } sent = null; }, true);
}
export function attach() {
  sureTaps();
  const el = paper(); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => hover(null));
  el.addEventListener('wheel', ev => { ev.preventDefault(); if (ev.ctrlKey || ev.metaKey || !ev.deltaX && Math.abs(ev.deltaY) >= 50 && !ev.shiftKey) zoomAt(ev.clientX, ev.clientY, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0016))); else { S.view.x -= ev.deltaX; S.view.y -= ev.deltaY; draw(); emit('view'); } }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, ev => ev.preventDefault(), { passive: false });
  document.addEventListener('touchmove', ev => { if (ev.touches.length > 1 || ev.target.closest('#paper')) ev.preventDefault(); }, { passive: false });
  el.addEventListener('contextmenu', ev => ev.preventDefault());
  addEventListener('resize', () => fitLater()); addEventListener('orientationchange', () => fitLater());
}
let w = 0; const fitLater = () => { if (innerWidth === w) return; w = innerWidth; setTimeout(() => fit(), 120); };
export const setWidth = () => { w = innerWidth; };

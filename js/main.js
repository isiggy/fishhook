import { S, $, fresh, openById, undo, redo, draw, fit, flush, cancel, open, touch } from './app.js';
import { attach, setWidth } from './input.js';
import { buildDock, setTool, gridState, closeSheet, delSel, refresh, strip, keepInSight } from './ui.js';
import { clearSel } from './tools.js';

buildDock(); gridState(); attach(); setWidth();
if (!(S.set.last && openById(S.set.last))) fresh('Untitled');
setTool('bond'); refresh();

// keep sheets above the on-screen keyboard (iOS does not resize the page)
const vv = window.visualViewport, kb = () => document.documentElement.style.setProperty('--kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`), kbMove = () => { kb(); keepInSight(); }; if (vv) { vv.addEventListener('resize', kbMove); vv.addEventListener('scroll', kb); }
addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
$('#strip').addEventListener('scroll', e => e.target.classList.toggle('more', e.target.scrollWidth - e.target.clientWidth - e.target.scrollLeft > 8), { passive: true });

addEventListener('keydown', e => {
  if (e.target.closest('input,textarea')) { if (e.key === 'Escape') closeSheet(true); return; } const m = e.metaKey || e.ctrlKey;
  if (m && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (m && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (e.key === 'Escape') { if (!$('#sheet').hidden) closeSheet(true); else { S.pending = null; cancel(); clearSel(); strip(); draw(); } } else if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel.size) { e.preventDefault(); delSel(); }
  else if (!m && !e.altKey) { const t = { v: 'select', b: 'bond', c: 'chain', r: 'ring', a: 'atom', t: 'text', e: 'erase', l: 'pair', q: 'charge', o: 'ox', p: 'push', w: 'rxn', k: 'bracket', y: 'cycle' }[e.key]; if (t) setTool(t); else if (e.key === '0') fit(); }
});
document.fonts?.ready.then(() => { touch(); });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* offline use is optional */ }));
if (matchMedia('(display-mode: standalone)').matches) navigator.storage?.persist?.().catch(() => { /* the browser decides */ });
window.fishhook = { S, open, draw }; // handy in the console

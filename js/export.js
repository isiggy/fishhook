// SVG (true size in points), PNG at 600 dpi with its size recorded, ChemDraw CDXML, and the app's own file.
import { TEMPLATE } from './template.js';
import { buildScene, inkBox, rxnEnds } from './scene.js';
import { toSVG, paint, FONT } from './render.js';
import { Z_OF, valences, captionRuns } from './chem.js';
import { hCount, reach, newDoc, clone } from './model.js';
import { P, add, sub, mul, dist } from './geom.js';

const EDGE = 2;
/** Only the selected items, as a document of their own. */
export function subset(d, sel) { const c = clone(d), r = reach(c, sel); for (const id in c.atoms) if (!r.atoms.has(id)) delete c.atoms[id]; for (const id in c.bonds) if (!c.atoms[c.bonds[id].a] || !c.atoms[c.bonds[id].b]) delete c.bonds[id]; const ok = e => e.t === 'pt' || (e.t === 'bond' ? c.bonds[e.id] : e.t === 'gap' ? c.atoms[e.a] && c.atoms[e.b] : c.atoms[e.id]); for (const id in c.arrows) { const a = c.arrows[id]; if (a.k === 'push' ? !(ok(a.from) && ok(a.to) && (r.arrows.has(id) || a.from.t !== 'pt')) : !r.arrows.has(id)) delete c.arrows[id]; } for (const [k, s] of [['texts', r.texts], ['cycles', r.cycles]]) for (const id in c[k]) if (!s.has(id)) delete c[k][id]; for (const id in c.brackets) if (!r.brackets.has(id) && !(c.brackets[id].ids.length && c.brackets[id].ids.every(i => c.atoms[i]))) delete c.brackets[id]; return c; }
export function measure(d) { const g = buildScene(d), b = inkBox(g.out); if (!(b.x1 >= b.x0)) return null; const x = b.x0 - EDGE, y = b.y0 - EDGE; return { g, x, y, w: Math.ceil((b.x1 + EDGE - x) * 100) / 100, h: Math.ceil((b.y1 + EDGE - y) * 100) / 100 }; }

export function svgFile(d, white) {
  const m = measure(d), f = n => +n.toFixed(3); if (!m) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${m.w}pt" height="${m.h}pt" viewBox="${f(m.x)} ${f(m.y)} ${m.w} ${m.h}" font-family="${FONT}">\n<title>${d.name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>\n${white ? `<rect x="${f(m.x)}" y="${f(m.y)}" width="${m.w}" height="${m.h}" fill="#FFFFFF"/>\n` : ''}${toSVG(m.g.out)}\n</svg>\n`;
}

const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
/** Record the resolution in the PNG so Word and PowerPoint insert it at true size. */
export function stampDpi(buf, dpi) {
  const src = new Uint8Array(buf), ch = new Uint8Array(21), v = new DataView(ch.buffer), ppm = Math.round(dpi / 0.0254);
  v.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); ch[16] = 1; v.setUint32(17, CRC(ch.subarray(4, 17)));
  const parts = [src.subarray(0, 33), ch]; for (let p = 33; p < src.length;) { const n = new DataView(src.buffer, src.byteOffset + p, 4).getUint32(0) + 12; if (String.fromCharCode(...src.subarray(p + 4, p + 8)) !== 'pHYs') parts.push(src.subarray(p, p + n)); p += n; }
  return new Blob(parts, { type: 'image/png' });
}
/** Phones cap canvas area at about 16.7 million pixels; past that, step down and report the resolution used. */
export function pngPlan(d) { const m = measure(d); if (!m) return null; let dpi = TEMPLATE.dpi; const area = q => Math.ceil(m.w * q / 72) * Math.ceil(m.h * q / 72); for (const q of [600, 450, 300, 200, 150]) { dpi = q; if (area(q) <= 16.5e6 && Math.max(m.w, m.h) * q / 72 <= 16000) break; } return { m, dpi, px: Math.ceil(m.w * dpi / 72), py: Math.ceil(m.h * dpi / 72) }; }
export async function pngFile(d, white) {
  const p = pngPlan(d); if (!p) return null; try { await Promise.all(['700 10px Arimo', '400 10px Arimo', '700 10px Arial', '400 10px Arial'].map(f => document.fonts.load(f, 'AaδνΔ'))); } catch { /* system Arial is used */ }
  const c = document.createElement('canvas'); c.width = p.px; c.height = p.py; const x = c.getContext('2d'), k = p.dpi / 72; if (!x) return null;
  if (white) { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height); } x.setTransform(k, 0, 0, k, -p.m.x * k, -p.m.y * k); paint(x, p.m.g.out);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); c.width = c.height = 0; return blob ? stampDpi(await blob.arrayBuffer(), p.dpi) : null;
}

// ---------------------------------------------------------------- CDXML
const X = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function cdxmlFile(d) {
  const m = measure(d); if (!m) return null; const g = m.g, ox = 36 - m.x, oy = 36 - m.y, n2 = v => (Math.round(v * 100) / 100).toString(), pt = p => `${n2(p.x + ox)} ${n2(p.y + oy)}`, bx = b => `${n2(b.x0 + ox)} ${n2(b.y0 + oy)} ${n2(b.x1 + ox)} ${n2(b.y1 + oy)}`;
  let id = 10; const nx = () => ++id, colours = TEMPLATE.palette.map(c => c.hex), col = c => 3 + Math.max(0, colours.indexOf(c || '#000000')); // 0 fg, 1 bg are reserved; table starts at 2
  const face = (r, b) => (b ? 1 : 0) + (r.italic ? 2 : 0) + (r.v === 'sub' ? 32 : r.v === 'sup' ? 64 : 0);
  const spans = (runs, b, c, size = 10) => runs.map(r => `<s font="3" size="${size}" face="${face(r, b)}" color="${col(c)}">${X(r.s)}</s>`).join('');
  const lines = (runs, b, c, size) => { let out = '', ln = 0; for (const r of runs) { const s = { ...r, s: (r.line > ln ? '\n'.repeat(r.line - ln) : '') + r.s }; ln = r.line || 0; out += spans([s], b, c, size); } return out; };
  const text = (runs, box, al, b, c, size) => { if (!runs.length) return ''; const j = { c: 'Center', r: 'Right', l: 'Left' }[al], x = al === 'c' ? (box.x0 + box.x1) / 2 : al === 'r' ? box.x1 : box.x0; return `<t id="${nx()}" p="${pt(P(x, runs[0].y))}" BoundingBox="${bx(box)}" CaptionJustification="${j}" Justification="${j}" InterpretChemically="no">${lines(runs, b, c, size)}</t>`; };
  const HEAD = (h, w, k = 'Full') => `ArrowheadType="Solid" ArrowheadHead="${k}" HeadSize="${Math.round(h / TEMPLATE.line * 100)}" ArrowheadCenterSize="${Math.round(h / TEMPLATE.line * 87.5)}" ArrowheadWidth="${Math.round(w / TEMPLATE.line * 100)}"`;
  const curve = (c, head, colr) => { const q = []; for (let i = 0; i < c.length; i += 3) q.push(c[i - 1] || c[i], c[i], c[i + 1] || c[i]); return `<curve id="${nx()}" ${head} FillType="None" LineType="Solid" color="${col(colr)}" CurvePoints="${q.map(pt).join(' ')}"/>`; };
  const sym = (type, c, to, rep, colr) => `<graphic id="${nx()}" GraphicType="Symbol" SymbolType="${type}" BoundingBox="${pt(c)} ${pt(to)}"${colr ? ` color="${col(colr)}"` : ''}>${rep ? `<represent attribute="${rep[0]}" object="${rep[1]}"/>` : ''}</graphic>`;
  const nid = {}; let body = '', loose = '';
  for (const mol of g.mols) {
    let frag = ''; for (const a of mol.ids) nid[a] = nx();
    for (const i of mol.ids) {
      const a = d.atoms[i], lab = g.labels[i], std = valences(a.t, 0), z = Z_OF[a.t], hang = lab && lab.side === 'free' ? P(lab.runs[0].x + lab.runs[0].w / 2, a.y) : a; let at = `id="${nid[i]}" p="${pt(hang)}"`;
      if (z && a.t !== 'C') at += ` Element="${z}"`; if (!z) at += ' NodeType="Unspecified"'; if (std) at += ` NumHydrogens="${hCount(d, i, g.adj)}"`; if (a.q && z) at += ` Charge="${a.q}"`; if (z && a.marks.filter(k => k.k === 'rad').length === 1) at += ' Radical="Doublet"';
      const row = lab ? lab.runs.filter(r => !r.stacked) : [], side = lab && lab.side === 'left' ? 'Right' : 'Left', x = lab && (side === 'Right' ? Math.max(...row.map(r => r.box.x1)) : Math.min(...row.map(r => r.box.x0)));
      const stacked = lab ? lab.runs.filter(r => r.stacked) : [], lj = stacked.length ? (lab.stack === 'up' ? 'Above' : 'Below') : side;
      frag += lab ? `<n ${at}><t p="${pt(P(x, a.y + 3.5))}" BoundingBox="${bx(lab.box)}" LabelJustification="${side}" LabelAlignment="${lj}">${spans(row, true, a.col)}${stacked.length ? spans(stacked, true, a.col) : ''}</t></n>` : `<n ${at}/>`;
    }
    for (const b of Object.values(d.bonds)) { if (!nid[b.a] || !mol.ids.has(b.a)) continue;
      const disp = { wedge: 'WedgeBegin', hash: 'WedgedHashBegin', bold: 'Bold', wavy: 'Wavy' }[b.s], w = Object.keys(d.bonds).find(k => d.bonds[k] === b), s = g.side[w]; let at = `id="${nx()}" B="${nid[b.a]}" E="${nid[b.b]}"`;
      if (b.s === 'dative') at += ' Order="dative"'; else if (b.o > 1) at += ` Order="${b.o}"`; if (disp) at += ` Display="${disp}"`; if (b.s === 'dash') at += b.o > 1 ? ' Display2="Dash"' : ' Display="Dash"'; if (b.o === 2 && s != null) at += ` DoublePosition="${s === 0 ? 'Center' : s > 0 ? 'Right' : 'Left'}"`; if (b.col) at += ` color="${col(b.col)}"`; frag += `<b ${at}/>`; }
    for (const i of mol.ids) for (const k of g.marks[i]) {
      const a = d.atoms[i], c = P(k.x, k.y), n = P(-k.u.y, k.u.x);
      if (k.k === 'lp') frag += sym('LonePair', add(c, mul(n, 1.875)), sub(c, mul(n, 1.875)), null, a.col); else if (k.k === 'rad') frag += sym('Electron', c, add(c, P(-3.75, 0)), Z_OF[a.t] ? ['Radical', nid[i]] : null, a.col);
      else if (k.k === 'q' && Math.abs(a.q) === 1) frag += sym(a.q > 0 ? 'CirclePlus' : 'CircleMinus', c, add(c, P(-TEMPLATE.mark.size, 0)), Z_OF[a.t] ? ['Charge', nid[i]] : null, a.col);
      else loose += text(k.k === 'q' ? [{ s: Math.abs(a.q) + (a.q > 0 ? '+' : '−'), v: 'n', y: c.y + 2.6 }] : k.runs, k.box, 'c', k.k === 'q' || k.k === 'rom', a.col, 7.5);
    }
    body += `<fragment id="${nx()}">${frag}</fragment>`;
  }
  for (const i in d.texts) { const t = d.texts[i], runs = []; let ln = 0; for (const s of t.s.split('\n')) { captionRuns(s, t.f !== false).forEach(r => runs.push({ ...r, italic: t.i, line: ln })); ln++; } if (runs.length) { runs[0].y = g.baseY['t' + i]; body += text(runs, g.box['t' + i], t.al, t.b, t.col); } }
  const cap = (s, box, c, key) => { if (!s || !box) return ''; const runs = []; s.split('\n').forEach((l, i) => captionRuns(l).forEach(r => runs.push({ ...r, line: i }))); runs[0].y = g.baseY[key]; return text(runs, box, 'c', false, c); };
  for (const i in d.arrows) {
    const a = d.arrows[i], c = col(a.col);
    if (a.k === 'push') { const cv = g.curve[i], p0 = cv[0], pe = cv[cv.length - 1], mid = cv[Math.floor(cv.length / 2)], left = (pe.x - p0.x) * (mid.y - p0.y) - (pe.y - p0.y) * (mid.x - p0.x) > 0; const flip = !!a.flip; body += curve(cv, a.e === 0 ? HEAD(TEMPLATE.arrow.head, TEMPLATE.arrow.half) : HEAD(TEMPLATE.curly.head, TEMPLATE.curly.half, a.e === 1 ? (left !== flip ? 'HalfRight' : 'HalfLeft') : 'Full'), a.col); continue; }
    const [t, h] = rxnEnds(a), extra = { eq: 'ArrowheadTail="HalfLeft" ArrowShaftSpacing="352"', eqf: 'ArrowheadTail="HalfLeft" ArrowShaftSpacing="352" ArrowEquilibriumRatio="150"', eqb: 'ArrowheadTail="HalfLeft" ArrowShaftSpacing="352" ArrowEquilibriumRatio="67"', res: 'ArrowheadTail="Full"', no: 'NoGo="Cross"' }[a.t] || '', eq = /^eq/.test(a.t);
    const hd = a.t === 'retro' ? 'ArrowheadType="Angle" ArrowheadHead="Full" HeadSize="520" ArrowheadWidth="460" ArrowShaftSpacing="352"' : HEAD(TEMPLATE.arrow.head, TEMPLATE.arrow.half, eq ? 'HalfLeft' : 'Full');
    body += `<arrow id="${nx()}" BoundingBox="${bx(g.shaft['r' + i])}" FillType="None" ${hd} ${extra} LineType="${a.t === 'dash' ? 'Dashed' : 'Solid'}" color="${c}" Head3D="${pt(h)} 0" Tail3D="${pt(t)} 0"/>` + cap(a.above, g.capBox[`r${i}A`], a.col, `r${i}A`) + cap(a.below, g.capBox[`r${i}B`], a.col, `r${i}B`);
  }
  for (const i in d.brackets) { const b = d.brackets[i], r = g.brk[i], full = g.box['k' + i]; body += `<graphic id="${nx()}" GraphicType="Bracket" BracketType="${b.t === 'par' ? 'RoundPair' : 'SquarePair'}" BoundingBox="${bx(r)}" color="${col(b.col)}"/>`; if (b.sup) body += text([{ ...{ s: b.sup, v: 'n' }, y: r.y0 + 7 }], { x0: r.x1 + 2.6, x1: full.x1, y0: r.y0, y1: r.y0 + 8 }, 'l', true, b.col); if (Math.abs(b.q) === 1) { const k = P(r.x1 + (b.sup ? 11.2 : 6), r.y0 + 2.6); body += sym(b.q > 0 ? 'CirclePlus' : 'CircleMinus', k, add(k, P(-7.5, 0)), null, b.col); } if (b.sub) body += text([{ s: b.sub, v: 'n', y: r.y1 }], { x0: r.x1 + 2, x1: r.x1 + 10, y0: r.y1 - 6, y1: r.y1 }, 'l', true, b.col, 8); }
  // cycles become plain curves and captions
  const cyc = g.out.filter(p => p.ref[0] === 'y'); for (const i in d.cycles) { const c = d.cycles[i]; for (const [k, a] of g.arcs[i].entries()) {
    body += curve(a.pts, HEAD(TEMPLATE.arrow.head * 0.8, TEMPLATE.arrow.half * 0.85), c.col); const st = c.steps[k], w = dist(a.PI, a.PO) / 2, T = a.T, M = a.M, cI = add(add(M, mul(a.nOut, -1.02)), mul(T, -w * 0.62)), cO = add(add(M, mul(a.nOut, -1.02)), mul(T, w * 0.62)), hd = HEAD(TEMPLATE.curly.head, TEMPLATE.curly.half), no = 'ArrowheadType="Solid" ArrowheadHead="None"';
    if (st.i && st.o) body += curve([a.PI, cI, sub(M, mul(T, w * 0.3)), M, add(M, mul(T, w * 0.3)), cO, a.PO], hd, c.col); else if (st.i) body += curve([a.PI, cI, sub(M, mul(T, w * 0.4)), M], no, c.col); else if (st.o) body += curve([M, add(M, mul(T, w * 0.4)), cO, a.PO], hd, c.col); } }
  let row = null; for (const p of cyc) { if (p.k !== 'text') { continue; } const big = p.size === 10 || p.size === 8; if (row && Math.abs(p.x - row.x1) < 0.05) { row.runs.push({ s: p.s, v: big ? 'n' : p.y > row.y ? 'sub' : 'sup' }); row.x1 = p.x + p.w; } else { if (row) body += text(row.runs, row.box(), 'l', row.b, row.c, row.size); const r = { runs: [{ s: p.s, v: 'n', y: p.y }], x0: p.x, x1: p.x + p.w, y: p.y, size: p.size, b: p.bold, c: p.col }; r.box = () => ({ x0: r.x0, x1: r.x1, y0: r.y - 7, y1: r.y + 1 }); row = r; } } if (row) body += text(row.runs, row.box(), 'l', row.b, row.c, row.size);
  const rgb = h => [1, 3, 5].map(k => (parseInt(h.slice(k, k + 2), 16) / 255).toFixed(4)), W = Math.max(540, Math.ceil(m.w + 72)), H = Math.max(720, Math.ceil(m.h + 72));
  return `<?xml version="1.0" encoding="UTF-8" ?>\n<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >\n<CDXML CreationProgram="Fishhook" Name="${X(d.name)}" BondLength="${TEMPLATE.bond}" LineWidth="${TEMPLATE.line}" BoldWidth="${TEMPLATE.bold}" HashSpacing="${TEMPLATE.hash}" MarginWidth="${TEMPLATE.margin}" BondSpacing="${TEMPLATE.spacing * 100}" ChainAngle="120" LabelFont="3" LabelSize="10" LabelFace="97" CaptionFont="3" CaptionSize="10" CaptionFace="0" ShowTerminalCarbonLabels="no" ShowNonTerminalCarbonLabels="no" HideImplicitHydrogens="no" color="0" bgcolor="1"><colortable><color r="1" g="1" b="1"/>${colours.map(c => { const [r, q, b] = rgb(c); return `<color r="${r}" g="${q}" b="${b}"/>`; }).join('')}</colortable><fonttable><font id="3" charset="iso-8859-1" name="Arial"/></fonttable><page id="1" BoundingBox="0 0 ${W} ${H}" Width="${W}" Height="${H}">${body}${loose}</page></CDXML>\n`;
}
export const appFile = d => JSON.stringify({ app: 'fishhook', ...d }, null, 1);
export function readAppFile(text) { const o = JSON.parse(text); if (o.app !== 'fishhook' || !o.atoms || !o.bonds) throw new Error('not a Fishhook file'); delete o.app; return { ...newDoc(o.name), ...o, id: newDoc().id }; }
export const safeName = s => (s.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'mechanism').slice(0, 60);

// ---------------------------------------------------------------- Template check
export function templateCheck(d) {
  const g = buildScene(d), out = [], L = TEMPLATE.bond, near = (a, b) => Math.abs(a - b);
  for (const id in d.bonds) { const b = d.bonds[id], l = dist(d.atoms[b.a], d.atoms[b.b]); if (near(l, L) > 0.15) out.push({ ref: 'b' + id, t: `Bond is ${l.toFixed(1)} pt long; the template uses ${L} pt.` }); }
  for (const id in d.atoms) {
    const a = d.atoms[id], ns = g.adj[id]; if (ns.length < 2) continue; const dir = ns.map(n => Math.atan2(d.atoms[n.id].y - a.y, d.atoms[n.id].x - a.x) * 180 / Math.PI).sort((p, q) => p - q), gaps = dir.map((x, i) => ((dir[(i + 1) % dir.length] - x) + 360) % 360 || 360), small = Math.min(...gaps);
    const ring = g.rings.some(r => r.includes(id)), chair = ring; if (small < 40) out.push({ ref: 'a' + id, t: `Two bonds are only ${small.toFixed(0)}° apart.` });
    else if (ns.length === 2 && !chair && !d.bonds[ns[0].bond].s.startsWith('da') && !d.bonds[ns[1].bond].s.startsWith('da') && [90, 120, 180].every(x => near(small, x) > 3)) out.push({ ref: 'a' + id, t: `Bond angle is ${small.toFixed(0)}°; chains should be 120°.` });
  }
  const c = TEMPLATE.palette.map(x => x.hex); for (const [k, r] of [['atoms', 'a'], ['bonds', 'b'], ['arrows', 'r'], ['texts', 't'], ['brackets', 'k'], ['cycles', 'y']]) for (const id in d[k]) if (d[k][id].col && !c.includes(d[k][id].col)) out.push({ ref: r + id, t: `Colour ${d[k][id].col} is not in the default template palette.` });
  for (const id in d.arrows) { const a = d.arrows[id]; if (a.k === 'rxn' && near(a.len, TEMPLATE.arrow.len) > 0.05) out.push({ ref: 'r' + id, t: `Reaction arrow is ${a.len.toFixed(1)} pt long; the template uses ${TEMPLATE.arrow.len} pt.` }); }
  return out;
}

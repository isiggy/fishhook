// Writes the primitives as SVG markup or paints them on a 2D canvas.
const f = n => (Math.round(n * 1000) / 1000).toString();
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const FONT = "Arial, Arimo, 'Liberation Sans', Helvetica, sans-serif";
const pathD = d => d.map(c => c[0] === 'Z' ? 'Z' : c[0] + c.slice(1).map(p => f(p.x) + ' ' + f(p.y)).join(' ')).join('');

export function primSVG(p, tint) {
  const col = tint || p.col || p.fill || p.stroke;
  if (p.k === 'text') return `<text x="${f(p.x)}" y="${f(p.y)}" font-size="${p.size}"${p.bold ? ' font-weight="700"' : ''}${p.italic ? ' font-style="italic"' : ''} fill="${col}" xml:space="preserve">${esc(p.s)}</text>`;
  const ink = (p.fill ? ` fill="${tint || p.fill}"` : ' fill="none"') + (p.stroke ? ` stroke="${tint || p.stroke}" stroke-width="${f(p.w)}"${p.dash ? ` stroke-dasharray="${p.dash.map(f).join(' ')}"` : ''}${p.join ? ` stroke-linejoin="${p.join}"` : ''}` : '');
  return p.k === 'circ' ? `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(p.r)}"${ink}/>` : `<path d="${pathD(p.d)}"${ink}/>`;
}
export const toSVG = (prims, tintOf) => prims.map(p => primSVG(p, tintOf && tintOf(p))).join('');

export function paint(ctx, prims) {
  for (const p of prims) {
    if (p.k === 'text') { ctx.font = `${p.italic ? 'italic ' : ''}${p.bold ? '700' : '400'} ${p.size}px ${FONT}`; ctx.fillStyle = p.col; ctx.textBaseline = 'alphabetic'; ctx.fillText(p.s, p.x, p.y); continue; }
    ctx.beginPath();
    if (p.k === 'circ') ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    else for (const c of p.d) { if (c[0] === 'M') ctx.moveTo(c[1].x, c[1].y); else if (c[0] === 'L') ctx.lineTo(c[1].x, c[1].y); else if (c[0] === 'C') ctx.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y); else ctx.closePath(); }
    if (p.fill) { ctx.fillStyle = p.fill; ctx.fill(); }
    if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.w; ctx.lineJoin = p.join || 'miter'; ctx.miterLimit = 6; ctx.lineCap = 'butt'; ctx.setLineDash(p.dash || []); ctx.stroke(); ctx.setLineDash([]); }
  }
}

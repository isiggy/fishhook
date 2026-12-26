// Plane geometry, Bezier curves and the spline fit behind hand-drawn arrows.
export const TAU = Math.PI * 2;
export const rad = d => d * Math.PI / 180;
export const deg = r => r * 180 / Math.PI;
export const P = (x, y) => ({ x, y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = a => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const unit = a => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
export const perp = a => ({ x: -a.y, y: a.x });
export const polar = (c, angDeg, r) => ({ x: c.x + r * Math.cos(rad(angDeg)), y: c.y + r * Math.sin(rad(angDeg)) });
export const angleOf = (a, b) => deg(Math.atan2(b.y - a.y, b.x - a.x));
export const norm180 = a => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };
export const angDiff = (a, b) => Math.abs(norm180(a - b));

export function segDist(p, a, b) {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, mix(a, b, t));
}
export function lineCross(p, d, q, e) {           // p + t d meets q + s e; returns t or null
  const k = cross(d, e);
  return Math.abs(k) < 1e-9 ? null : cross(sub(q, p), e) / k;
}
export function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

// boxes: {x0,y0,x1,y1}
export const emptyBox = () => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
export const isBox = b => b && b.x1 >= b.x0;
export const growPt = (b, p, r = 0) => { b.x0 = Math.min(b.x0, p.x - r); b.y0 = Math.min(b.y0, p.y - r); b.x1 = Math.max(b.x1, p.x + r); b.y1 = Math.max(b.y1, p.y + r); return b; };
export const growBox = (b, c) => { if (isBox(c)) { b.x0 = Math.min(b.x0, c.x0); b.y0 = Math.min(b.y0, c.y0); b.x1 = Math.max(b.x1, c.x1); b.y1 = Math.max(b.y1, c.y1); } return b; };
export const pad = (b, k) => ({ x0: b.x0 - k, y0: b.y0 - k, x1: b.x1 + k, y1: b.y1 + k });
export const boxMid = b => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
export const inBox = (p, b) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
export const boxesHit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
/** Signed distance from p to a box: negative inside. */
export function boxDist(p, b) {
  const dx = Math.max(b.x0 - p.x, p.x - b.x1), dy = Math.max(b.y0 - p.y, p.y - b.y1);
  return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
}

// ---------------------------------------------------------------- Beziers
// A curve is an array of points: [k0, c, c, k1, c, c, k2, ...]
export function cubicAt(a, b, c, d, t) {
  const m = 1 - t, A = m * m * m, B = 3 * m * m * t, C = 3 * m * t * t, D = t * t * t;
  return { x: A * a.x + B * b.x + C * c.x + D * d.x, y: A * a.y + B * b.y + C * c.y + D * d.y };
}
export function splitCubic(a, b, c, d, t) {
  const ab = mix(a, b, t), bc = mix(b, c, t), cd = mix(c, d, t), abc = mix(ab, bc, t), bcd = mix(bc, cd, t), m = mix(abc, bcd, t);
  return [[a, ab, abc, m], [m, bcd, cd, d]];
}
export const segCount = pts => (pts.length - 1) / 3;
export function curveAt(pts, u) {                 // u runs 0..segments
  const n = segCount(pts), i = Math.min(n - 1, Math.max(0, Math.floor(u))), k = i * 3;
  return cubicAt(pts[k], pts[k + 1], pts[k + 2], pts[k + 3], u - i);
}
export function sampleCurve(pts, per = 32) {
  const n = segCount(pts) * per, out = [];
  for (let i = 0; i <= n; i++) { const p = curveAt(pts, i / per); p.u = i / per; out.push(p); }
  return out;
}
/** The part of the curve between parameters u0 and u1. */
export function subCurve(pts, u0, u1) {
  const n = segCount(pts); let out = null;
  for (let i = 0; i < n; i++) {
    const lo = Math.max(u0, i) - i, hi = Math.min(u1, i + 1) - i;
    if (hi - lo <= 1e-6) continue;
    let s = pts.slice(i * 3, i * 3 + 4);
    if (hi < 1) s = splitCubic(...s, hi)[0];
    if (lo > 0) s = splitCubic(...s, lo / hi)[1];
    out = out ? out.concat(s.slice(1)) : s;
  }
  return out;
}
/** Parameter reached by walking `d` back from the end of the curve. */
export function backFromEnd(pts, d) {
  const s = sampleCurve(pts, 40); let run = 0;
  for (let i = s.length - 1; i > 0; i--) {
    const l = dist(s[i], s[i - 1]);
    if (run + l >= d) return s[i].u + (s[i - 1].u - s[i].u) * ((d - run) / l);
    run += l;
  }
  return 0;
}

// ---------------------------------------------------------------- Smoothing a hand-drawn stroke
export function resample(pts, n) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i], pts[i - 1]));
  const L = acc[acc.length - 1]; if (!L) return [pts[0], pts[pts.length - 1]];
  const out = []; let j = 1;
  for (let i = 0; i < n; i++) {
    const want = L * i / (n - 1);
    while (j < acc.length - 1 && acc[j] < want) j++;
    const l = acc[j] - acc[j - 1] || 1;
    out.push(mix(pts[j - 1], pts[j], Math.max(0, Math.min(1, (want - acc[j - 1]) / l))));
  }
  return out;
}
function relax(pts, rounds) {                     // removes finger tremor, keeps both ends
  let q = pts;
  for (let r = 0; r < rounds; r++) q = q.map((p, i) => i === 0 || i === q.length - 1 ? p
    : { x: (q[i - 1].x + 2 * p.x + q[i + 1].x) / 4, y: (q[i - 1].y + 2 * p.y + q[i + 1].y) / 4 });
  return q;
}
function chord(pts) {
  const u = [0]; for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + dist(pts[i], pts[i - 1]));
  const L = u[u.length - 1] || 1; return u.map(x => x / L);
}
/** Least-squares cubic through fixed ends. t0/t1: optional unit tangents to hold (for joins). */
function lsq(pts, u, t0, t1) {
  const a = pts[0], d = pts[pts.length - 1];
  let A = 0, B = 0, C = 0, X0 = 0, X1 = 0; const V0 = { x: 0, y: 0 }, V1 = { x: 0, y: 0 };
  const held = t0 || t1;
  const T0 = t0, T1 = t1;
  for (let i = 0; i < pts.length; i++) {
    const t = u[i], m = 1 - t, b0 = m * m * m, b1 = 3 * m * m * t, b2 = 3 * m * t * t, b3 = t * t * t;
    if (!held) {
      const r = { x: pts[i].x - b0 * a.x - b3 * d.x, y: pts[i].y - b0 * a.y - b3 * d.y };
      A += b1 * b1; B += b1 * b2; C += b2 * b2;
      V0.x += b1 * r.x; V0.y += b1 * r.y; V1.x += b2 * r.x; V1.y += b2 * r.y;
    }
  }
  if (!held) {
    const D = A * C - B * B;
    if (Math.abs(D) < 1e-9) return [a, mix(a, d, 1 / 3), mix(a, d, 2 / 3), d];
    return [a, { x: (C * V0.x - B * V1.x) / D, y: (C * V0.y - B * V1.y) / D }, { x: (A * V1.x - B * V0.x) / D, y: (A * V1.y - B * V0.y) / D }, d];
  }
  // held tangents (Schneider): solve for the two handle lengths
  const s0 = T0 || unit(sub(pts[Math.min(3, pts.length - 1)], a)), s1 = T1 || unit(sub(pts[Math.max(0, pts.length - 4)], d));
  A = B = C = 0;
  for (let i = 0; i < pts.length; i++) {
    const t = u[i], m = 1 - t, b0 = m * m * m, b1 = 3 * m * m * t, b2 = 3 * m * t * t, b3 = t * t * t;
    const r = { x: pts[i].x - (b0 + b1) * a.x - (b2 + b3) * d.x, y: pts[i].y - (b0 + b1) * a.y - (b2 + b3) * d.y };
    A += b1 * b1; B += b1 * b2 * dot(s0, s1); C += b2 * b2; X0 += b1 * dot(s0, r); X1 += b2 * dot(s1, r);
  }
  const D = A * C - B * B, L = dist(a, d);
  let l0 = D ? (X0 * C - X1 * B) / D : L / 3, l1 = D ? (A * X1 - B * X0) / D : L / 3;
  if (!(l0 > L * 0.02)) l0 = L / 3; if (!(l1 > L * 0.02)) l1 = L / 3;
  return [a, add(a, mul(s0, l0)), add(d, mul(s1, l1)), d];
}
function refineU(c, pts, u) {                     // one Newton step per sample
  return u.map((t, i) => {
    if (i === 0 || i === u.length - 1) return t;
    const [a, b, e, d] = c, m = 1 - t, q = sub(cubicAt(a, b, e, d, t), pts[i]);
    const d1 = { x: 3 * (m * m * (b.x - a.x) + 2 * m * t * (e.x - b.x) + t * t * (d.x - e.x)), y: 3 * (m * m * (b.y - a.y) + 2 * m * t * (e.y - b.y) + t * t * (d.y - e.y)) };
    const d2 = { x: 6 * (m * (e.x - 2 * b.x + a.x) + t * (d.x - 2 * e.x + b.x)), y: 6 * (m * (e.y - 2 * b.y + a.y) + t * (d.y - 2 * e.y + b.y)) };
    const den = dot(d1, d1) + dot(q, d2); if (Math.abs(den) < 1e-9) return t;
    return Math.max(0, Math.min(1, t - dot(q, d1) / den));
  });
}
function fitOne(pts, t0, t1) {
  let u = chord(pts), c = lsq(pts, u, t0, t1);
  for (let k = 0; k < 5; k++) { u = refineU(c, pts, u); c = lsq(pts, u, t0, t1); }
  let err = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) { const e = dist(cubicAt(...c, u[i]), pts[i]); if (e > err) { err = e; at = i; } }
  return { c, err, at };
}
/**
 * Turn a finger stroke into a smooth cubic spline that starts exactly at `a` and ends exactly at `b`.
 * One cubic covers nearly every curly arrow; a wandering stroke gets up to four, joined with matching tangents.
 */
export function smoothStroke(raw, a, b, { arc = false } = {}) {
  let pts = raw.length > 2 ? resample(raw, Math.min(48, Math.max(12, raw.length))) : [a, b];
  const s = pts[0], e = pts[pts.length - 1], n = pts.length - 1;
  pts = pts.map((p, i) => { const t = i / n; return { x: p.x + (1 - t) * (a.x - s.x) + t * (b.x - e.x), y: p.y + (1 - t) * (a.y - s.y) + t * (b.y - e.y) }; });
  pts = relax(pts, 4);
  if (arc) return arcCurve(a, b, bowOf(pts, a, b));
  const L = pts.reduce((q, p, i) => i ? q + dist(p, pts[i - 1]) : 0, 0);
  const tol = Math.max(0.9, L * 0.045);
  const go = (q, t0, t1, depth) => {
    const f = fitOne(q, t0, t1);
    if (f.err <= tol || depth >= 2 || q.length < 9) return f.c;
    const k = Math.max(4, Math.min(q.length - 5, f.at)), t = unit(sub(q[k + 2], q[k - 2]));
    return go(q.slice(0, k + 1), t0, mul(t, -1), depth + 1).concat(go(q.slice(k), t, t1, depth + 1).slice(1));
  };
  return tame(go(pts, null, null, 0), L);
}
function tame(c, L) {                             // keep handles from overshooting into cusps
  for (let i = 0; i + 3 < c.length; i += 3) {
    const lim = Math.max(dist(c[i], c[i + 3]) * 1.6, L * 0.75);
    for (const [k, h] of [[i, i + 1], [i + 3, i + 2]]) { const v = sub(c[h], c[k]), l = len(v); if (l > lim) c[h] = add(c[k], mul(v, lim / l)); }
  }
  return c;
}
/** Signed height of a stroke over its chord, as a fraction of the chord length. */
export function bowOf(pts, a, b) {
  const d = sub(b, a), l = len(d) || 1, n = perp(mul(d, 1 / l)); let best = 0;
  for (const p of pts) { const h = dot(sub(p, a), n) / l; if (Math.abs(h) > Math.abs(best)) best = h; }
  return best;
}
/** A symmetric curly arrow between a and b; bow is its height over the chord length (+ = left-hand side in screen axes). */
export function arcCurve(a, b, bow) {
  const d = sub(b, a), n = perp(d), h = bow * 4 / 3, k = Math.min(0.32, 0.06 + Math.abs(bow) * 0.35);
  return [a, add(add(a, mul(d, 0.28 - k * 0.5 + 0.04)), mul(n, h)), add(add(a, mul(d, 0.72 + k * 0.5 - 0.04)), mul(n, h)), b];
}
/** Carry points from the frame (p0,p1) to (q0,q1) by the similarity that maps one onto the other. */
export function carry(pts, p0, p1, q0, q1) {
  const u = sub(p1, p0), v = sub(q1, q0), l2 = dot(u, u);
  if (l2 < 4 || dot(v, v) < 4) return pts.map(p => add(p, sub(q0, p0)));
  const a = dot(u, v) / l2, b = cross(u, v) / l2;
  return pts.map(p => { const w = sub(p, p0); return { x: q0.x + a * w.x - b * w.y, y: q0.y + b * w.x + a * w.y }; });
}
/** Cubic pieces for a circular arc, angles in degrees, either direction. */
export function arcPts(c, r, a0, a1) {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / 60)), st = (a1 - a0) / n, k = 4 / 3 * Math.tan(rad(st) / 4) * r, out = [polar(c, a0, r)];
  for (let i = 0; i < n; i++) {
    const s = a0 + i * st, e = s + st, A = polar(c, s, r), B = polar(c, e, r);
    const ta = { x: -Math.sin(rad(s)), y: Math.cos(rad(s)) }, tb = { x: -Math.sin(rad(e)), y: Math.cos(rad(e)) };
    out.push(add(A, mul(ta, k)), sub(B, mul(tb, k)), B);
  }
  return out;
}

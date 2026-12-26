// Elements, valences and how labels are read, reversed and subscripted.
const VAL = { H: [1], B: [3], C: [4], N: [3], O: [2], F: [1], Si: [4], P: [3, 5], S: [2, 4, 6], Cl: [1, 3, 5, 7], Ge: [4], As: [3, 5], Se: [2, 4, 6], Br: [1, 3, 5, 7], Sn: [4], Sb: [3, 5], Te: [2, 4, 6], I: [1, 3, 5, 7] };
const GROUP = { H: 1, B: 13, C: 14, Si: 14, Ge: 14, Sn: 14, N: 15, P: 15, As: 15, Sb: 15, O: 16, S: 16, Se: 16, Te: 16, F: 17, Cl: 17, Br: 17, I: 17 };
export const ELEMENTS = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
export const Z_OF = Object.fromEntries(ELEMENTS.map((e, i) => [e, i + 1]));
const NONMETAL = new Set('H He B C N O F Ne Si P S Cl Ar Ge As Se Br Kr Sb Te I Xe At Rn'.split(' '));
export const isMetal = e => e === 'M' || (e in Z_OF && !NONMETAL.has(e) && !['Ac', 'Pr', 'Ts', 'Cn'].includes(e));

const GROUPS = ('Me Et Pr iPr nPr i-Pr n-Pr c-Pr cPr Bu tBu t-Bu nBu n-Bu sBu s-Bu iBu i-Bu Ph Bn Bz Ac Ts Ms Tf Ns Piv Boc Cbz Fmoc Alloc Troc Trt Tr DMTr '
  + 'TMS TES TBS TIPS TBDPS PMB PMP MOM MEM SEM THP Ar R X Y Z L Nu E EWG EDG Cy Cp Mes Dipp Ad Bpin Bdan pin dppe dppp dppf bpy dtbbpy phen ppy acac dba cod nbd LG PG Ln Nuc Base '
  + 'PCy XPhos SPhos RuPhos BrettPhos BINAP TEMPO TFA DMAP DMF DMSO THF DCM NHC IPr IMes SIMes BHT HAT SET hv').split(' ');
const PLACEHOLDER = new Set(['R', 'X', 'Y', 'Z', 'L', 'Ar', 'M', 'E', 'Nu', 'A', 'B', 'C', 'D']);
const MONO = new Set('H D Me Et Pr iPr nPr i-Pr n-Pr c-Pr cPr Bu tBu t-Bu nBu n-Bu sBu s-Bu iBu i-Bu Ph Bn Bz Ac Ts Ms Tf Ns Piv Boc Cbz Fmoc Alloc Troc Trt Tr TMS TES TBS TIPS TBDPS PMB PMP MOM MEM SEM THP Ar R Cy F Cl Br I Mes Dipp Ad'.split(' '));
const CENTRE = new Set('O N S C P B Si Se Sn Te'.split(' '));
const SYMBOLS = [...new Set([...GROUPS, 'D', 'M', ...ELEMENTS])].sort((a, b) => b.length - a.length);

/** Allowed valences for an element at a charge, or null when nothing is implied (metals, groups). */
export function valences(el, q) {
  const base = VAL[el]; if (!base) return null;
  const g = GROUP[el];
  if (g === 1) return q ? [0] : [1];
  if (g === 13) return [Math.max(0, 3 - q)];
  if (g === 14) return [4 - Math.abs(q)];
  if (q > 0) return base.map(v => v + q);
  return base.map(v => v + q).filter(v => v >= 0).slice(0, base.length > 1 && q < 0 ? undefined : 1);
}
export function implicitH(el, q, order, radicals, extraPairs) {
  const v = valences(el, q); if (!v) return 0;
  const used = order + radicals + 2 * extraPairs;
  const pick = v.find(x => x >= used - 1e-6);
  return pick === undefined ? 0 : Math.floor(pick - used + 1e-6);
}
export const overValent = (el, q, order) => { const v = valences(el, q); return !!v && order > Math.max(...v) + 0.01; };
/** Lone pairs an atom has left over: valence electrons minus those in bonds, radicals and charge. */
export function lonePairs(el, q, order, h, radicals) {
  const g = GROUP[el]; if (!g || g === 1) return 0;
  return Math.max(0, Math.floor((g - 10 - q - order - h - radicals) / 2 + 1e-6));
}

// ---------------------------------------------------------------- Labels
/** Split "NHBoc" into units [{s:'N'},{s:'H'},{s:'Boc'}]; null if a piece is not a known symbol. */
export function units(str) {
  const out = []; let i = 0;
  while (i < str.length) {
    if (str[i] === '(' || str[i] === '[') {
      const shut = str[i] === '(' ? ')' : ']'; let d = 0, j = i;
      for (; j < str.length; j++) { if (str[j] === str[i]) d++; else if (str[j] === shut && --d === 0) break; }
      if (j >= str.length) return null;
      const body = str.slice(i + 1, j), roman = /^(0|[+\-−]?[IV]+)$/.test(body);
      const n = /^(\d+|n|m)?/.exec(str.slice(j + 1))[0];
      if (roman && out.length) { out[out.length - 1].ox = `(${body})`; i = j + 1; continue; }
      const inner = units(body); if (!inner) return null;
      out.push({ open: str[i], inner, shut, n }); i = j + 1 + n.length; continue;
    }
    const iso = i === 0 && /^\d+(?=[A-Z])/.exec(str);
    if (iso) { i += iso[0].length; }
    const sym = SYMBOLS.find(s => str.startsWith(s, i)); if (!sym) return null;
    i += sym.length;
    let post = ''; while (str[i] === '*' || str[i] === "'" || str[i] === '′') post += str[i++];
    const n = /^(\d+|n(?![a-zA-Z]))?/.exec(str.slice(i))[0]; i += n.length;
    out.push({ s: sym + post, n, iso: iso ? iso[0] : '' });
  }
  return out;
}
const isCentre = u => u && (CENTRE.has(u.s) || isMetal(u.s));
/** Which end of the label is the attachment atom: 'first' or 'last'. "MeO" and "HO2C" attach at the end. */
export function attachEnd(us) {
  if (!us || us.length < 2) return 'first';
  const a = us[0], b = us[us.length - 1];
  const aMono = a.inner || MONO.has(a.s) || a.s === 'L' || a.s === 'X';
  if (aMono && isCentre(b) && !b.n) return 'last';
  if (a.s === 'O' && isCentre(b) && !b.n) return 'last';
  return 'first';
}
const flip = us => us.slice().reverse().map(u => u.inner ? { ...u, inner: isCentre(u.inner[0]) ? flip(u.inner) : u.inner } : u);

/** Lay units out as runs. Returns {runs:[{s,v:'n'|'sub'|'sup', key}], at: index of the attachment run}. */
function runsOf(us, atUnit, extra) {
  const runs = []; let at = 0;
  const put = (u, key) => {
    if (u.inner) { runs.push({ s: u.open, v: 'n' }); u.inner.forEach(x => put(x)); runs.push({ s: u.shut, v: 'n' }); }
    else { if (u.iso) runs.push({ s: u.iso, v: 'sup' }); if (key) at = runs.length; runs.push({ s: u.s, v: 'n', key }); }
    if (u.ox) runs.push({ s: u.ox, v: 'n' });
    if (key && extra) runs.push(extra);
    if (u.n) runs.push({ s: u.n, v: 'sub' });
  };
  us.forEach((u, i) => put(u, i === atUnit));
  return { runs, at };
}
/**
 * Runs for an atom label. side: 'right' (text runs away to the right), 'left', or 'free' (no bonds, as typed).
 * extra: an oxidation-state run set straight after the attachment atom.
 */
export function labelRuns(text, side, extra) {
  const us = units(text);
  if (!us) {
    const runs = captionRuns(text); let at = runs.findIndex(r => r.v === 'n'); if (at < 0) at = 0;
    if (extra) runs.splice(at + 1, 0, extra);
    return { runs, at, side };
  }
  let end = attachEnd(us), list = us;
  if (side === 'free') return { ...runsOf(us, focus(us, end), extra), side };
  if (side === 'right' && end === 'last') { list = flip(us); end = 'first'; }
  if (side === 'left' && end === 'first') { list = flip(us); end = 'last'; }
  return { ...runsOf(list, end === 'first' ? 0 : list.length - 1, extra), side };
}
/** For an unbonded species the interesting atom is the metal if there is one. */
function focus(us, end) {
  const m = us.findIndex(u => u.s && isMetal(u.s)); if (m >= 0) return m;
  const c = us.findIndex(u => u.s && CENTRE.has(u.s) && !['C'].includes(u.s));
  return c >= 0 ? c : end === 'first' ? 0 : us.length - 1;
}
/** The element an atom label stands for at its attachment point ("CO2Me" -> C, "L2Pd" -> Pd). */
export function coreElement(text) {
  const us = units(text); if (!us) return null;
  const end = attachEnd(us), u = us[us.length > 1 ? focus(us, end) : 0];
  return u && u.s && u.s.replace(/['*′]/g, '') in Z_OF ? u.s.replace(/['*′]/g, '') : null;
}

// ---------------------------------------------------------------- Captions
/** Explicit markup: X_2, X_{12}, X^+, X^{2+}. */
export function markup(str) {
  const runs = []; const push = (s, v) => { if (!s) return; const l = runs[runs.length - 1]; if (l && l.v === v) l.s += s; else runs.push({ s, v }); };
  let i = 0;
  while (i < str.length) {
    const c = str[i];
    if ((c === '_' || c === '^') && i + 1 < str.length) {
      const v = c === '_' ? 'sub' : 'sup';
      if (str[i + 1] === '{') { const j = str.indexOf('}', i); if (j > 0) { push(str.slice(i + 2, j), v); i = j + 1; continue; } }
      push(str[i + 1], v); i += 2; continue;
    }
    push(c, 'n'); i++;
  }
  return runs;
}
/** A caption line: explicit markup, plus automatic subscripts in words that read as a formula (K2CO3, Pd(OAc)2). */
export function captionRuns(line, auto = true) {
  if (!auto) return markup(line);
  const out = [];
  for (const part of line.split(/(\s+|[,;/·=])/)) {
    if (!part) continue;
    const m = /^([([]?)(.*?)([.:)\]]?)$/.exec(part); let body = part, pre = '', post = '';
    const ion = part.length > 1 && /[+\-−]$/.test(part) && !/[_^]/.test(part) ? splitCharge(part) : null;
    if (ion && ion.q && units(ion.text)) { out.push(...runsOf(units(ion.text), -1).runs, { s: (Math.abs(ion.q) > 1 ? Math.abs(ion.q) : '') + (ion.q > 0 ? '+' : '−'), v: 'sup' }); continue; }
    if (!/[_^]/.test(part) && /\d/.test(part)) {
      let us = units(body);
      if (!us && m) { pre = m[1]; body = m[2]; post = m[3]; us = units(body); }
      const lone = us && us.length === 1 && us[0].s && PLACEHOLDER.has(us[0].s);
      if (us && !lone && !/^\d/.test(body)) { if (pre) out.push({ s: pre, v: 'n' }); out.push(...runsOf(us, -1).runs); if (post) out.push({ s: post, v: 'n' }); continue; }
    }
    out.push(...markup(part));
  }
  const runs = []; for (const r of out) { const l = runs[runs.length - 1]; if (l && l.v === r.v) l.s += r.s; else runs.push({ s: r.s, v: r.v }); }
  return runs;
}

export const roman = n => { const a = Math.abs(n), s = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][a]; return (n < 0 ? '−' : '') + s; };
/** "Br-", "NH4+", "Mg2+" typed as a label: split off a trailing charge. */
export function splitCharge(text) {
  const m = /^(.*?[A-Za-z\d)\]*])(\^?\{?(\d?)([+\-−])\}?)$/.exec(text); if (!m) return { text, q: 0 };
  let [, body, , n, s] = m;
  if (n && !/\d$/.test(body) && !/\^/.test(text) && units(body + n) && !(body in Z_OF && isMetal(body))) { body += n; n = ''; }
  return { text: body, q: (s === '+' ? 1 : -1) * (n ? +n : 1) };
}

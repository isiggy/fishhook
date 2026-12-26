// The default template as numbers. Everything is in points.
// Change a value here and the canvas, the exports and the template check all follow.
export const TEMPLATE = {
  name: 'Default template',
  bond: 14.4,            // fixed bond length
  line: 1.08,            // bonds, arrows, brackets
  bold: 1.8,             // ChemDraw "Bold Width"
  wedge: 1.8 * 1.5,      // ChemDraw draws the wide end of a wedge at 1.5 x Bold Width
  hash: 2.5,             // hash spacing
  margin: 1.6,           // clear space around atom labels
  spacing: 0.18,         // double-bond spacing, fraction of bond length
  label: { size: 10, sub: 7.5, bold: true },
  caption: { size: 10, sub: 7.5, bold: false },
  mark: { size: 7.5, circle: 3.1, stroke: 0.75 },   // circled charges, delta, numerals
  arrow: { len: 61.94, head: 10.8, half: 2.7, notch: 0.125 },
  curly: { head: 6.48, half: 1.62, notch: 0.125 },  // same 4:1 head, at ChemDraw's small size
  dpi: 600,
  palette: [
    { name: 'Black', hex: '#000000' },
    { name: 'Red', hex: '#FF0000' },
    { name: 'Blue', hex: '#0080FF' },
    { name: 'Green', hex: '#008000' },
    { name: 'Navy', hex: '#0000A0' },
    { name: 'Purple', hex: '#6F006F' },
    { name: 'Grey', hex: '#7D7D7D' },
  ],
};
export const PX_PER_PT = TEMPLATE.dpi / 72;

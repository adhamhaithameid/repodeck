// Original artwork for Repodeck, MIT. The names are the common names of these patterns.
// FG is the foreground colour and AC is the accent colour. Every tile repeats without a seam.

/** @typedef {{ id: string, name: string, width: number, height: number, viewBox: string, body: string }} Pattern */

const stroke = (width, d, extra = '') => `<path fill="none" stroke="FG" stroke-width="${width}" ${extra} d="${d}"/>`;
const fill = (d, opacity = 1, colour = 'FG') => `<path fill="${colour}" fill-opacity="${opacity}" d="${d}"/>`;
const dots = (list, colour = 'FG') => list.map(([x, y, r]) => `<circle fill="${colour}" cx="${x}" cy="${y}" r="${r}"/>`).join('');
const rings = (list, width = 1) => list.map(([x, y, r]) => `<circle fill="none" stroke="FG" stroke-width="${width}" cx="${x}" cy="${y}" r="${r}"/>`).join('');
const bar = (x, y, w, h, opacity = 1, colour = 'FG') => `<rect fill="${colour}" fill-opacity="${opacity}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
/** A 45 degree line through a square tile, offset along x, with its two wrapped copies. */
const diagonal = (size, width, offset = 0, colour = 'FG', opacity = 1) => [-size, 0, size]
  .map((shift) => `<path stroke="${colour}" stroke-opacity="${opacity}" stroke-width="${width}" d="M${shift + offset - size} ${size * 2}L${shift + offset + size * 2} ${-size}"/>`).join('');
const spin = (count, shape, cx, cy) => Array.from({ length: count }, (_, i) => `<g transform="rotate(${(360 / count) * i} ${cx} ${cy})">${shape}</g>`).join('');

const HEX = 'M13.86 0V8L27.71 16V32L13.86 40V48M13.86 8L0 16V32L13.86 40';
const hexagon = (x, y) => `M${x} ${y - 13}L${x + 11.26} ${y - 6.5}V${y + 6.5}L${x} ${y + 13}L${x - 11.26} ${y + 6.5}V${y - 6.5}z`;
const WAVE = 'M-20 10Q-10 0 0 10T20 10T40 10T60 10';
const WAVE_VERTICAL = 'M10 -20Q0 -10 10 0T10 20T10 40T10 60';
const RAINBOW = ['#e5484d', '#f76b15', '#ffc53d', '#46a758', '#0090ff', '#3e63dd', '#ab4aba'];

/** @type {[string, number, number, string][]} */
const tiles = [
  ['Polka Pin', 16, 16, dots([[4, 4, 1], [12, 12, 1]])],
  ['Polka Halftone', 24, 24, dots([[6, 6, 3.5], [18, 18, 3.5], [18, 6, 1.5], [6, 18, 1.5]])],
  ['Dots Grid', 20, 20, dots([[10, 10, 1.2]])],
  ['Carbon Fiber', 16, 16, bar(0, 0, 8, 4, 0.9) + bar(0, 4, 8, 4, 0.55) + bar(8, 8, 8, 4, 0.9) + bar(8, 12, 8, 4, 0.55) + bar(8, 0, 8, 8, 0.2) + bar(0, 8, 8, 8, 0.2)],
  ['Diamond Grid', 24, 40, stroke(1, 'M12 0L24 20 12 40 0 20z')],
  ['Honeycomb', 27.71, 48, stroke(1.5, HEX)],
  ['Honeycomb Filled', 27.71, 48, fill([[13.86, 24], [0, 0], [27.71, 0], [0, 48], [27.71, 48]].map(([x, y]) => hexagon(x, y)).join(''))],
  ['Paper', 100, 100, stroke(2, 'M0 50H100M50 0V100') + stroke(1, 'M0 10H100M0 30H100M0 70H100M0 90H100M10 0V100M30 0V100M70 0V100M90 0V100', 'stroke-opacity=".5"')],
  ['Paper Thin', 100, 100, stroke(1, 'M0 50H100M50 0V100') + stroke(0.5, 'M0 10H100M0 30H100M0 70H100M0 90H100M10 0V100M30 0V100M70 0V100M90 0V100', 'stroke-opacity=".6"')],
  ['Graph Paper', 24, 24, stroke(1, 'M0 12H24M12 0V24')],
  ['Graph Paper Dashed', 24, 24, stroke(1, 'M0 12H24M12 0V24', 'stroke-dasharray="4" stroke-dashoffset="2"')],
  ['Graph Paper Dotted', 24, 24, stroke(1.5, 'M0 12H24M12 0V24', 'stroke-dasharray="0 4" stroke-dashoffset="2" stroke-linecap="round"')],
  ['Graph Paper 45°', 24, 24, stroke(1, 'M-1 -1L25 25M25 -1L-1 25')],
  ['Circuit Grid', 80, 80, stroke(1.5, 'M0 20H22L34 32V52M80 20H58M40 0V12M40 80V66L52 54H66M12 80V60') + rings([[34, 56, 4], [54, 20, 4], [40, 16, 4], [70, 54, 4], [12, 56, 4]], 1.5)],
  ['Cross', 24, 24, stroke(1.5, 'M12 8V16M8 12H16')],
  ['Rhombus', 20, 34, fill('M10 0L20 17 10 34 0 17z')],
  ['ZigZag', 24, 16, stroke(2, 'M-3 14L12 4 27 14')],
  ['ZigZag 3D', 40, 40, fill('M0 20L20 0V20L0 40z') + fill('M20 0L40 20V40L20 20z', 0.5)],
  ['Isometric', 27.71, 16, stroke(1, 'M0 0L27.71 16M27.71 0L0 16M0 0V16M27.71 0V16M13.86 0V16')],
  ['Triangle', 24, 21, fill('M12 0L24 21H0z')],
  ['Triangle 2', 24, 42, fill('M12 0L24 21H0z') + fill('M0 21L12 42H-12zM24 21L36 42H12z', 0.5)],
  ['X-Cross Pattern', 20, 20, stroke(1.5, 'M6 6L14 14M14 6L6 14')],
  ['Chevron', 32, 24, fill('M0 14L16 2 32 14V22L16 10 0 22z')],
  ['Checkerboard', 32, 32, bar(0, 0, 16, 16) + bar(16, 16, 16, 16)],
  ['Diamond', 24, 24, fill('M12 3L21 12 12 21 3 12z')],
  ['Tartan', 80, 80, bar(0, 8, 80, 24, 0.35) + bar(8, 0, 24, 80, 0.35) + bar(0, 52, 80, 4, 0.7) + bar(52, 0, 4, 80, 0.7) + bar(0, 64, 80, 2, 1, 'AC') + bar(64, 0, 2, 80, 1, 'AC')],
  ['Flower Pattern', 48, 48, spin(6, '<ellipse fill="FG" cx="24" cy="14" rx="4" ry="7.5"/>', 24, 24) + dots([[24, 24, 2.5], [0, 0, 2.5], [48, 0, 2.5], [0, 48, 2.5], [48, 48, 2.5]])],
  ['Tiled Rosette', 64, 64, spin(8, '<ellipse fill="none" stroke="FG" cx="32" cy="16" rx="8" ry="16"/>', 32, 32) + stroke(1, 'M0 16A16 16 0 0 0 16 0M48 0A16 16 0 0 0 64 16M64 48A16 16 0 0 0 48 64M16 64A16 16 0 0 0 0 48')],
  ['Abstract Wave', 120, 80, fill('M0 20C30 0 30 0 60 20S90 40 120 20V40C90 60 90 60 60 40S30 20 0 40z') + fill('M0 50C30 30 30 30 60 50S90 70 120 50V60C90 80 90 80 60 60S30 40 0 60z', 0.5)],
  ['Moon', 48, 48, fill('M22 10a12 12 0 1 0 14 17 11 11 0 0 1-14-17z')],
  ['Triple-Axis Overlay', 40, 69.28, bar(0, 8, 40, 9, 0.35) + bar(0, 42.64, 40, 9, 0.35) + ['M-20 -34.64L60 103.92M-60 -34.64L20 103.92M20 -34.64L100 103.92', 'M60 -34.64L-20 103.92M100 -34.64L20 103.92M20 -34.64L-60 103.92'].map((d) => stroke(9, d, 'stroke-opacity=".35"')).join('')],
  ['Diagonal', 12, 12, diagonal(12, 1)],
  ['Diagonal v2', 12, 12, `<g transform="matrix(-1 0 0 1 12 0)">${diagonal(12, 1)}</g>`],
  ['Diagonal v3', 24, 24, diagonal(24, 5) + diagonal(24, 1, 11)],
  ['Lines', 12, 12, bar(0, 5.5, 12, 1)],
  ['Lines v2', 12, 12, bar(5.5, 0, 1, 12)],
  ['Lines v3', 24, 24, bar(0, 11, 24, 2)],
  ['Lines v4', 24, 24, bar(11, 0, 2, 24)],
  ['Lines v3 Dashed', 24, 24, bar(4, 11, 16, 2)],
  ['Lines v3 Dotted', 8, 24, dots([[4, 12, 1.4]])],
  ['Lines v4 Dashed', 24, 24, bar(11, 4, 2, 16)],
  ['Lines v4 Dotted', 24, 8, dots([[12, 4, 1.4]])],
  ['Wide Diagonal', 48, 48, diagonal(48, 16.97)],
  ['Classic Candy Stripe', 28, 28, diagonal(28, 9.9)],
  ['Dark Triple Band', 48, 48, bar(0, 8, 48, 5) + bar(0, 18, 48, 5) + bar(0, 28, 48, 5)],
  ['Pinstripe Accent', 48, 48, [6, 18, 30].map((x) => bar(x, 0, 1, 48)).join('') + bar(42, 0, 1.5, 48, 1, 'AC')],
  ['Dual Color Dashes', 32, 24, bar(2, 5, 12, 2) + bar(18, 17, 12, 2, 1, 'AC')],
  ['Retro Sport Stripe', 96, 96, bar(24, 0, 8, 96) + bar(36, 0, 16, 96, 1, 'AC') + bar(56, 0, 8, 96)],
  ['Rainbow Micro Stripes', 28, 28, RAINBOW.map((colour, i) => bar(i * 4, 0, 2, 28, 1, colour)).join('')],
  ['Dual Accent Ruling', 32, 32, bar(0, 7, 32, 1) + bar(0, 23, 32, 1.5, 1, 'AC')],
  ['Barber Pole', 60, 60, diagonal(60, 12, 0) + diagonal(60, 12, 30, 'AC')],
  ['Monochrome Escalator', 48, 56, [1, 2, 3, 4, 5, 6, 7].map((h, i) => bar(0, i * 8, 48, h)).join('')],
  ['Light Notebook Lines', 320, 28, bar(0, 27, 320, 1) + bar(40, 0, 1.5, 28, 1, 'AC')],
  ['Scanlines', 4, 4, bar(0, 0, 4, 2)],
  ['Circles', 40, 40, rings([[20, 20, 12]], 1.5)],
  ['Wavy', 40, 20, stroke(3, WAVE)],
  ['Ripple', 80, 80, rings([[40, 40, 6], [40, 40, 14], [40, 40, 22], [40, 40, 30], [40, 40, 38]])],
  ['Interlocking Arcs', 40, 40, rings([[20, 20, 20], [0, 0, 20], [40, 0, 20], [0, 40, 20], [40, 40, 20]], 3)],
  ['Interlocking Arcs Thin', 40, 40, rings([[20, 20, 20], [0, 0, 20], [40, 0, 20], [0, 40, 20], [40, 40, 20]])],
  ['Wave Lines', 40, 12, `<g transform="translate(0 -4)">${stroke(1, WAVE)}${stroke(1, WAVE, 'transform="translate(0 12)"')}${stroke(1, WAVE, 'transform="translate(0 -12)"')}</g>`],
  ['Wave Lines Vertical', 12, 40, `<g transform="translate(-4 0)">${stroke(1, WAVE_VERTICAL)}${stroke(1, WAVE_VERTICAL, 'transform="translate(12 0)"')}${stroke(1, WAVE_VERTICAL, 'transform="translate(-12 0)"')}</g>`],
  ['Scalloped', 40, 40, stroke(1.5, 'M0 20a20 20 0 0 0 40 0M-20 0a20 20 0 0 0 40 0M20 0a20 20 0 0 0 40 0M-20 40a20 20 0 0 0 40 0M20 40a20 20 0 0 0 40 0')],
];

/** @type {Pattern[]} */
export default tiles.map(([name, width, height, body]) => ({
  id: `css/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}`,
  name, width, height, viewBox: `0 0 ${width} ${height}`, body,
}));

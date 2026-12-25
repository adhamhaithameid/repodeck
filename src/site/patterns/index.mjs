import hero from './hero.mjs';
import css from './css.mjs';

/** @typedef {import('./css.mjs').Pattern} Pattern */

/** @type {Pattern[]} */
export const patterns = [...hero, ...css];
const byId = new Map(patterns.map((pattern) => [pattern.id, pattern]));

function find(/** @type {string} */ id) {
  const pattern = byId.get(id);
  if (!pattern) throw new Error(`Unknown pattern "${id}"`);
  return pattern;
}

export const hasPattern = (/** @type {string} */ id) => byId.has(id);

/** An SVG layer that repeats the pattern. Its colours come from CSS, so light and dark share one copy. */
export function patternLayer(id, { scale = 1, rotation = 0 }) {
  const { width, height, viewBox, body } = find(id);
  const tile = body.replaceAll('"FG"', '"var(--pattern-ink)"').replaceAll('"AC"', '"var(--pattern-accent)"');
  return `<svg width="100%" height="100%"><defs><pattern id="backdrop" width="${width}" height="${height}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rotation}) scale(${scale})" viewBox="${viewBox}" preserveAspectRatio="none">${tile}</pattern></defs><rect width="100%" height="100%" fill="url(#backdrop)"/></svg>`;
}

/**
 * Colours a tile and returns the CSS that paints it.
 * @param {string} id
 * @param {{ foreground: string, accent?: string, scale?: number }} paint
 */
export function paintPattern(id, { foreground, accent = foreground, scale = 1 }) {
  const pattern = find(id);
  const round = (/** @type {number} */ n) => Math.round(n * 100) / 100;
  const width = round(pattern.width * scale);
  const height = round(pattern.height * scale);
  const body = pattern.body.replaceAll('"FG"', `"${foreground}"`).replaceAll('"AC"', `"${accent}"`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${pattern.viewBox}" preserveAspectRatio="none">${body}</svg>`;
  const encoded = encodeURIComponent(svg).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%22/g, "'").replace(/%2C/g, ',').replace(/%3B/g, ';').replace(/\(/g, '%28').replace(/\)/g, '%29');
  return { image: `url("data:image/svg+xml,${encoded}")`, size: `${width}px ${height}px` };
}

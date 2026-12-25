// Checks a config against schema.json. Runs in Node and in the browser, so it has no imports from Node.
import icons from '../site/icons.mjs';
import { hasPattern } from '../site/patterns/index.mjs';

const formats = {
  href: (/** @type {string} */ value) => isSafeHref(value) || 'must be http, https, mailto, tel, map: or a relative link',
  pattern: (/** @type {string} */ value) => hasPattern(value) || 'is not a known pattern',
  icon: (/** @type {string} */ value) => value in icons || 'is not a known icon',
};

/** Blocks script links. A browser ignores control characters inside a scheme, so refuse them. */
export function isSafeHref(/** @type {string} */ value) {
  if (/[\u0000-\u0020\u007f]/.test(value.trim()) || value.trim() !== value) return false;
  const scheme = value.match(/^([^/?#]*?):/)?.[1];
  return scheme === undefined || ['http', 'https', 'mailto', 'tel', 'map'].includes(scheme.toLowerCase());
}

const typeOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

/** @returns {string[]} */
function check(rule, value, /** @type {string} */ path, root) {
  if (rule.$ref) {
    const target = rule.$ref.split('/').slice(1).reduce((node, /** @type {string} */ key) => node[key], root);
    return check(target, value, path, root);
  }
  if (rule.anyOf) {
    const results = rule.anyOf.map((option) => check(option, value, path, root));
    return results.some((/** @type {string[]} */ errors) => errors.length === 0) ? [] : results[0];
  }
  const fail = (/** @type {string} */ message) => [`${path || 'config'} ${message}`];
  if ('const' in rule && value !== rule.const) return fail(`must be ${JSON.stringify(rule.const)}`);
  if (rule.enum && !rule.enum.includes(value)) return fail(`must be one of ${rule.enum.join(', ')}`);
  const type = typeOf(value);
  if (rule.type === 'integer' ? !Number.isInteger(value) : rule.type && rule.type !== type) return fail(`must be ${/^[aio]/.test(rule.type) ? 'an' : 'a'} ${rule.type}`);

  if (type === 'string') {
    if (value.length < (rule.minLength ?? 0)) return fail('must not be empty');
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) return fail(`has an invalid value ${JSON.stringify(value)}`);
    const result = rule.format ? formats[/** @type {keyof typeof formats} */ (rule.format)](value) : true;
    return result === true ? [] : fail(`${result}: ${JSON.stringify(value)}`);
  }
  if (type === 'number') {
    if (value < (rule.minimum ?? -Infinity) || value > (rule.maximum ?? Infinity) || !Number.isFinite(value)) return fail(`must be from ${rule.minimum} to ${rule.maximum}`);
    return [];
  }
  if (type === 'array') {
    if (value.length < (rule.minItems ?? 0)) return fail(`must have at least ${rule.minItems} item`);
    return rule.items ? value.flatMap((item, /** @type {number} */ index) => check(rule.items, item, `${path}[${index}]`, root)) : [];
  }
  if (type === 'object') {
    const errors = (rule.required ?? []).filter((/** @type {string} */ key) => value[key] === undefined).map((/** @type {string} */ key) => `${path || 'config'} needs "${key}"`);
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;
      const known = rule.properties && Object.hasOwn(rule.properties, key) ? rule.properties[key] : undefined;
      const next = known ?? rule.additionalProperties;
      if (next === false) errors.push(`${path ? `${path}.` : ''}${key} is not a known setting`);
      else if (next && next !== true) errors.push(...check(next, item, path ? `${path}.${key}` : key, root));
    }
    return errors;
  }
  return [];
}

/** Checks any value against a schema of its own. */
export const checkShape = (schema, value) => check(schema, value, '', schema);

/**
 * @param {any} schema
 * @param {any} config
 * @returns {string[]} One readable line for each problem. Empty when the config is valid.
 */
export function validate(schema, config) {
  const errors = check(schema, config, '', schema);
  if (errors.length) return errors;
  const unique = (/** @type {string} */ what, /** @type {string[]} */ ids) => ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => errors.push(`${what} "${id}" is used twice`));
  unique('section id', config.sections.map((s) => s.id));
  unique('card id', config.sections.flatMap((s) => s.cards.map((c) => c.id)));
  unique('language', (config.languages ?? []).map((l) => l.code));
  unique('add-on id', (config.addons ?? []).map((t) => t.id));
  // These names are folders on the built page.
  for (const { code } of (config.languages ?? []).slice(1)) if (['maps', 'manager', 'assets'].includes(code)) errors.push(`language "${code}" is a reserved name`);
  if (config.background?.type === 'pattern' && !config.background.pattern) errors.push('background needs "pattern"');
  if (config.background?.type === 'image' && !config.background.image) errors.push('background needs "image"');
  for (const addon of config.addons ?? []) if (addon.source && Boolean(addon.source.github) === Boolean(addon.source.path)) errors.push(`add-on "${addon.id}" needs source.github or source.path, not both`);
  return errors;
}

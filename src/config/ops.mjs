// Every edit to a config, as plain functions. The manager and the MCP server share them.
// Each one changes the config it receives. The caller validates and saves.

/** @typedef {any} Config */

/** RFC 7396 merge: null deletes a key, objects merge, everything else replaces. */
export function merge(target, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const result = target !== null && typeof target === 'object' && !Array.isArray(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === '__proto__') continue;
    if (value === null) delete result[key];
    else result[key] = merge(result[key], value);
  }
  return result;
}

export function uniqueId(/** @type {string} */ text, /** @type {string[]} */ taken) {
  const base = text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'item';
  let id = base;
  for (let n = 2; taken.includes(id); n += 1) id = `${base}-${n}`;
  return id;
}

export const plainText = (text) => (typeof text === 'string' ? text : Object.values(text ?? {})[0] ?? '');
export const allCards = (/** @type {Config} */ config) => config.sections.flatMap((section) => section.cards);

export function findSection(/** @type {Config} */ config, /** @type {string} */ id) {
  const section = config.sections.find((item) => item.id === id);
  if (!section) throw new Error(`No section "${id}". Sections: ${config.sections.map((s) => s.id).join(', ') || 'none'}`);
  return section;
}

function locateCard(/** @type {Config} */ config, /** @type {string} */ id) {
  for (const section of config.sections) {
    const index = section.cards.findIndex((card) => card.id === id);
    if (index >= 0) return { section, index };
  }
  throw new Error(`No card "${id}". Cards: ${allCards(config).map((c) => c.id).join(', ') || 'none'}`);
}

export function addSection(/** @type {Config} */ config, input, position = config.sections.length) {
  const id = input.id ?? uniqueId(plainText(input.title) || 'section', config.sections.map((s) => s.id));
  const section = { cards: [], ...input, id };
  config.sections.splice(position, 0, section);
  return section;
}

export function addCard(/** @type {Config} */ config, /** @type {string} */ sectionId, input, /** @type {number} */ position = Infinity) {
  const id = input.id ?? uniqueId(plainText(input.title) || 'card', allCards(config).map((c) => c.id));
  const card = { size: 'square', ...input, id };
  findSection(config, sectionId).cards.splice(position, 0, card);
  return card;
}

export function updateCard(/** @type {Config} */ config, /** @type {string} */ id, patch) {
  const { section, index } = locateCard(config, id);
  section.cards[index] = merge(section.cards[index], patch);
  return section.cards[index];
}

export function removeCard(/** @type {Config} */ config, /** @type {string} */ id) {
  const { section, index } = locateCard(config, id);
  return section.cards.splice(index, 1)[0];
}

export function moveCard(/** @type {Config} */ config, /** @type {string} */ id, /** @type {string} */ sectionId, /** @type {number} */ position = Infinity) {
  const destination = findSection(config, sectionId);
  const card = removeCard(config, id);
  destination.cards.splice(position, 0, card);
  return card;
}

export function updateSection(/** @type {Config} */ config, /** @type {string} */ id, patch, /** @type {number | undefined} */ position = undefined) {
  const index = config.sections.indexOf(findSection(config, id));
  const section = merge(config.sections[index], patch);
  config.sections.splice(index, 1);
  config.sections.splice(position ?? index, 0, section);
  return section;
}

export function removeSection(/** @type {Config} */ config, /** @type {string} */ id) {
  return config.sections.splice(config.sections.indexOf(findSection(config, id)), 1)[0];
}

/** Every translatable text with a stable path, so an AI client can read and write translations. */
export function listTexts(/** @type {Config} */ config) {
  /** @type {{ path: string, owner: any, key: string }[]} */
  const slots = [];
  const add = (/** @type {string} */ path, owner, /** @type {string[]} */ keys) => keys.forEach((key) => { if (owner[key]) slots.push({ path: `${path}.${key}`, owner, key }); });
  add('site', config.site, ['title', 'description', 'footer']);
  for (const section of config.sections) {
    add(`section:${section.id}`, section, ['title', 'description']);
    for (const card of section.cards) {
      add(`card:${card.id}`, card, ['title', 'description']);
      (card.buttons ?? []).forEach((button, /** @type {number} */ i) => add(`card:${card.id}.button:${i}`, button, ['label']));
    }
  }
  return slots;
}

export function setTranslations(/** @type {Config} */ config, /** @type {string} */ language, /** @type {Record<string, string>} */ texts) {
  const codes = (config.languages ?? [{ code: 'en' }]).map((l) => l.code);
  if (!codes.includes(language)) throw new Error(`Add the language "${language}" first. Languages: ${codes.join(', ')}`);
  const slots = new Map(listTexts(config).map((slot) => [slot.path, slot]));
  const unknown = Object.keys(texts).filter((path) => !slots.has(path));
  if (unknown.length) throw new Error(`Unknown text path: ${unknown.join(', ')}`);
  for (const [path, value] of Object.entries(texts)) {
    const { owner, key } = /** @type {any} */ (slots.get(path));
    const current = typeof owner[key] === 'string' ? { [codes[0]]: owner[key] } : owner[key];
    owner[key] = { ...current, [language]: value };
  }
}

/** Changes the code of a language and moves its texts with it. */
export function renameLanguage(config, /** @type {string} */ from, /** @type {string} */ to) {
  if (config.languages.some((language) => language.code === to)) throw new Error(`The page already has the language "${to}".`);
  config.languages.find((language) => language.code === from).code = to;
  for (const { owner, key } of listTexts(config)) {
    if (typeof owner[key] === 'object') owner[key] = Object.fromEntries(Object.entries(owner[key]).map(([code, text]) => [code === from ? to : code, text]));
  }
}

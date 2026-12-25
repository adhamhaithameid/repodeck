// The manager. One draft of the config, a few panels that edit it, and a live preview.
import icons from './lib/site/icons.mjs';
import { INKS, MARK, PALETTES, languagesOf, luminance, renderPage } from './lib/site/render.mjs';
import { paintPattern, patterns } from './lib/site/patterns/index.mjs';
import { validate } from './lib/config/validate.mjs';
import { addCard, addSection, allCards, moveCard, plainText, removeCard, removeSection, renameLanguage, updateSection } from './lib/config/ops.mjs';

const app = document.querySelector('#app');
const load = async (path) => (await fetch(path, { cache: 'no-store' })).text();
const [mode, schema, css, script] = await Promise.all([load('mode.json').then(JSON.parse), load('lib/config/schema.json').then(JSON.parse), load('lib/site/site.css'), load('lib/site/site.js')]);

/** The whole state of the page. saved is the last version on disk, as text. */
const state = { config: null, saved: '', revision: '', tab: 'cards', card: null, language: '', paint: 'light', previewTheme: 'light', device: 'desktop', problems: [], search: '', family: 'all', addons: null, log: '' };

// ---------- Server ----------

class ConflictError extends Error {}
async function callServer(path, options = {}) {
  const response = await fetch(`../api/${path}`, { ...options, headers: { 'x-repodeck': '1', ...options.headers } });
  const body = await response.json();
  if (response.ok) return body;
  throw new (response.status === 409 ? ConflictError : Error)(body.error);
}
const loadConfig = () => callServer('config');

// ---------- Small DOM helpers ----------

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === false || value === null) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'value' || key === 'checked') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}
const svg = (name) => {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`;
  return holder.content.firstChild;
};
const btn = (label, onclick, { icon, kind = '', only = false, ...rest } = {}) => h('button', { type: 'button', class: `btn ${kind}${only ? ' icon' : ''}`, onclick, 'aria-label': only ? label : undefined, title: only ? label : undefined, ...rest }, icon && svg(icon), only ? null : label);
const group = (title, ...children) => h('section', { class: 'group' }, title && h('h2', {}, title), ...children);
const hint = (...text) => h('p', { class: 'hint' }, ...text);
const field = (label, control, note) => h('label', { class: 'field' }, h('span', {}, label), control, note && h('small', { class: 'hint' }, note));

const input = (value, set, props = {}) => h('input', { type: 'text', value: value ?? '', oninput: (event) => { set(event.target.value.trim() === '' ? undefined : event.target.value); changed(); }, ...props });
const area = (value, set, props = {}) => h('textarea', { value: value ?? '', oninput: (event) => { set(event.target.value.trim() === '' ? undefined : event.target.value); changed(); }, ...props });
const check = (label, value, set) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: value, onchange: (event) => { set(event.target.checked); changed(); draw(); } }), label);
const choose = (value, options, set) => h('select', { onchange: (event) => { set(event.target.value); changed(); draw(); } }, options.map(([id, label]) => h('option', { value: id, selected: id === value }, label)));
const segment = (label, value, options, set) => h('div', { class: 'segment', role: 'group', 'aria-label': label }, options.map(([id, text]) => h('button', { type: 'button', 'aria-pressed': String(id === value), onclick: () => { set(id); changed(); draw(); } }, text)));

function range(label, value, { min, max, step, unit = '' }, set, done = () => {}) {
  const output = h('b', { 'aria-hidden': 'true' }, `${value}${unit}`);
  return h('label', { class: 'field range' }, h('span', {}, label, output), h('input', { type: 'range', 'aria-label': label, min, max, step, value, oninput: (event) => { const next = Number(event.target.value); output.textContent = `${next}${unit}`; set(next); changed(); }, onchange: done }));
}
function colour(label, value, set, { fallback, done = () => {}, clear = false } = {}) {
  const expand = (hex) => (hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex.slice(0, 7));
  const text = h('input', { type: 'text', class: 'mono', value: value ?? '', placeholder: fallback ?? 'Automatic', spellcheck: 'false', 'aria-label': `${label}, hex` });
  const picker = h('input', { type: 'color', value: expand(value ?? fallback ?? '#ffffff'), 'aria-label': label });
  picker.addEventListener('input', () => { text.value = picker.value; set(picker.value); changed(); });
  picker.addEventListener('change', done);
  text.addEventListener('input', () => {
    if (text.value === '') set(undefined);
    else if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text.value)) { picker.value = expand(text.value); set(text.value); } else return;
    changed();
  });
  text.addEventListener('change', done);
  return h('div', { class: 'field' }, h('span', {}, label), h('div', { class: 'colour' }, picker, text, clear && value && btn('Use automatic colour', () => { set(undefined); changed(); draw(); }, { icon: 'x', only: true })));
}
/** A text in the language that is being edited. A page with one language keeps plain strings. */
function textField(label, owner, key, { long = false, note } = {}) {
  const codes = languagesOf(state.config).map((l) => l.code);
  const read = () => (typeof owner[key] === 'object' ? owner[key][state.language] : state.language === codes[0] ? owner[key] : undefined);
  const write = (value) => {
    if (codes.length === 1) { owner[key] = value; return; }
    const texts = typeof owner[key] === 'object' ? { ...owner[key] } : owner[key] ? { [codes[0]]: owner[key] } : {};
    if (value === undefined) delete texts[state.language]; else texts[state.language] = value;
    owner[key] = Object.keys(texts).length ? texts : undefined;
  };
  const source = plainText(owner[key]);
  return field(label, (long ? area : input)(read(), write, { placeholder: read() === undefined && source ? source : undefined, dir: 'auto' }), note);
}
function fileButton(label, accept, done) {
  return h('label', { class: 'btn' }, svg('upload'), label, h('input', { type: 'file', accept, onchange: async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    say(`Uploading ${file.name}`);
    try { done((await callServer(`assets?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file })).path); changed(); draw(); say('Uploaded. Save to use it on the page.', 'good'); } catch (error) { failed(error); }
  } }));
}
const fileField = (label, owner, key, accept = 'image/*') => h('div', { class: 'field' }, h('span', {}, label), input(owner[key], (value) => { owner[key] = value; }, { placeholder: 'https://… or assets/file.png', 'aria-label': label }), h('div', { class: 'actions' }, fileButton('Upload a file', accept, (path) => { owner[key] = path; }), owner[key] && btn('Remove', () => { delete owner[key]; changed(); draw(); }, { kind: 'quiet' })));

// ---------- Save, load and preview ----------

/** Panels create empty groups such as surface: {} when they open. An empty group means nothing, so it is not a change. */
const prune = (value) => {
  if (Array.isArray(value)) return value.map(prune);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, prune(item)]).filter(([, item]) => item !== undefined && !(item && typeof item === 'object' && !Array.isArray(item) && !Object.keys(item).length)));
};
const snapshot = () => JSON.stringify(prune(state.config));
const dirty = () => state.config && snapshot() !== state.saved;
const status = h('p', { class: 'status', role: 'status' });
const problems = h('p', { class: 'problems', role: 'alert', hidden: true });
const saveButton = btn('Save', save, { kind: 'main' });
const discardButton = btn('Discard', () => { if (confirm('Discard every change since the last save?')) { accept(JSON.parse(state.saved), state.revision); say(''); } }, { kind: 'quiet' });
const panel = h('div', { class: 'panel', role: 'tabpanel' });
const frame = h('iframe', { title: 'Preview of the page', sandbox: 'allow-scripts' });
const view = h('div', { class: 'view' }, frame);

function say(message, tone = '') { status.textContent = message; status.className = `status ${tone}`; }
const failed = (error) => say(error.message, 'bad');
function accept(config, revision) {
  config.languages ??= [{ code: 'en', name: 'English' }];
  state.config = config;
  state.saved = snapshot();
  state.revision = revision;
  if (!allCards(config).some((card) => card.id === state.card)) state.card = null;
  if (!languagesOf(config).some((l) => l.code === state.language)) state.language = languagesOf(config)[0].code;
  changed();
  draw();
}
let previewTimer;
function changed() {
  // undefined means "use the default", so drop it the way JSON does.
  state.problems = validate(schema, JSON.parse(snapshot()));
  problems.hidden = !state.problems.length;
  problems.textContent = state.problems.join('\n');
  saveButton.disabled = !dirty() || state.problems.length > 0;
  discardButton.disabled = !dirty();
  if (dirty()) say(state.problems.length ? 'Fix the problems to save' : 'Unsaved changes', state.problems.length ? 'bad' : '');
  else if (status.textContent === 'Unsaved changes' || status.textContent === 'Fix the problems to save') say('');
  clearTimeout(previewTimer);
  if (!state.problems.length) previewTimer = setTimeout(preview, 80);
}
async function save() {
  saveButton.disabled = true;
  say('Saving');
  const config = JSON.parse(snapshot());
  try {
    state.revision = (await callServer('config', { method: 'PUT', body: JSON.stringify({ config, revision: state.revision }) })).revision;
    state.saved = JSON.stringify(config);
    changed();
    say('Saved. Commit and push to publish it.', 'good');
  } catch (error) {
    changed();
    if (error instanceof ConflictError) status.replaceChildren(`${error.message} `, btn('Reload', async () => { if (confirm('Load the newer version and lose your changes here?')) { const next = await loadConfig(); accept(next.config, next.revision); say(''); } }));
    else failed(error);
  }
}
addEventListener('beforeunload', (event) => { if (dirty()) event.preventDefault(); });
addEventListener('keydown', (event) => { if ((event.metaKey || event.ctrlKey) && event.key === 's') { event.preventDefault(); if (!saveButton.disabled) save(); } });

/** Runs inside the preview. It swaps the page in place, so the scroll position stays, and reports clicks on cards. */
const bridge = `<script>addEventListener('message',e=>{const d=new DOMParser().parseFromString(e.data.html,'text/html'),r=document.documentElement;for(const a of ['lang','dir'])r.setAttribute(a,d.documentElement.getAttribute(a));r.dataset.theme=e.data.theme;document.querySelector('style').textContent=d.querySelector('style').textContent;d.querySelectorAll('script').forEach(s=>s.remove());document.body.replaceChildren(...d.body.childNodes)});addEventListener('click',e=>{const c=e.target.closest('.card');if(e.target.closest('a,button')||c)e.preventDefault();e.stopImmediatePropagation();if(c)parent.postMessage({card:c.id},'*')},true)<\/script>`;
let previewReady = false;
function preview() {
  if (!frame.isConnected || !state.config || state.problems.length) return;
  const html = renderPage(JSON.parse(snapshot()), { language: state.language, css, script, base: './' }).replace('<head>', `<head><base href="${new URL('../', location.href).href}">`);
  if (previewReady) return frame.contentWindow.postMessage({ html, theme: state.previewTheme }, '*');
  frame.addEventListener('load', () => { previewReady = true; preview(); }, { once: true });
  frame.srcdoc = html.replace('</body>', `${bridge}</body>`);
  return undefined;
}
addEventListener('message', (event) => {
  if (mode.demo || event.source !== frame.contentWindow || !allCards(state.config).some((card) => card.id === event.data?.card)) return;
  state.card = event.data.card;
  state.tab = 'cards';
  draw();
});
function fit() {
  const width = state.device === 'phone' ? 390 : 1200;
  const scale = Math.min(1, view.clientWidth / width);
  Object.assign(frame.style, { width: `${width}px`, height: `${view.clientHeight / scale}px`, transform: `scale(${scale}) translateX(-50%)` });
}
new ResizeObserver(fit).observe(view);

// ---------- Cards ----------

const SIZES = [['giant', 'Giant', 40, 40], ['wide', 'Wide', 40, 18], ['tall', 'Tall', 11, 40], ['square', 'Square', 18, 18], ['row', 'Row', 22, 9]];
const sizeShape = (width, height) => {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="1" y="1" width="42" height="42" rx="4"/><rect x="2" y="2" width="${width}" height="${height}" rx="3"/></svg>`;
  return holder.content.firstChild;
};
const languageSwitch = () => {
  const languages = languagesOf(state.config);
  return languages.length > 1 && h('div', { class: 'field' }, h('span', {}, 'Language of the texts below'), segment('Language', state.language, languages.map((l) => [l.code, l.name]), (code) => { state.language = code; }));
};

function iconPicker(owner) {
  return h('details', {}, h('summary', { class: 'btn' }, owner.icon ? svg(owner.icon) : null, owner.icon ? `Icon: ${owner.icon}` : 'Choose an icon'),
    h('div', { class: 'icons', style: 'margin-top:8px' }, h('button', { type: 'button', 'aria-label': 'No icon', title: 'No icon', 'aria-pressed': String(!owner.icon), onclick: () => { delete owner.icon; changed(); draw(); } }, svg('x')),
      Object.keys(icons).map((name) => h('button', { type: 'button', 'aria-label': name, title: name, 'aria-pressed': String(name === owner.icon), onclick: () => { owner.icon = name; changed(); draw(); } }, svg(name)))));
}

const KINDS = [['visit', 'Visit'], ['share', 'Share'], ['download', 'Download'], ['copy', 'Copy link'], ['custom', 'Custom']];
function buttonEditor(card, button, index) {
  return h('div', { class: 'sub' },
    h('div', { class: 'heading' }, h('b', {}, `Button ${index + 1}`), btn('Remove this button', () => { card.buttons.splice(index, 1); changed(); draw(); }, { icon: 'trash-2', only: true, kind: 'quiet' })),
    h('div', { class: 'pair' }, field('Action', choose(button.kind, KINDS, (value) => { button.kind = value; })), field('Style', choose(button.style ?? 'soft', [['solid', 'Solid'], ['soft', 'Soft'], ['outline', 'Outline'], ['ghost', 'Plain']], (value) => { button.style = value; }))),
    textField('Label', button, 'label', { note: button.kind === 'custom' ? undefined : 'Leave empty to use the translated default.' }),
    field('Link', input(button.href, (value) => { button.href = value; }, { placeholder: 'Same as the card' })),
    button.kind === 'download' && fileButton('Upload the file', '.pdf,.zip,image/*', (path) => { button.href = path; }),
    check('Show only the icon', Boolean(button.iconOnly), (value) => { button.iconOnly = value; }), iconPicker(button));
}

function cardEditor(card) {
  const surface = (card.surface ??= {});
  const home = state.config.sections.find((section) => section.cards.includes(card));
  return [
    h('div', { class: 'heading' }, btn('Back to all cards', () => { state.card = null; draw(); }), btn('Delete card', () => { if (!confirm(`Delete "${plainText(card.title)}"?`)) return; removeCard(state.config, card.id); state.card = null; changed(); draw(); }, { kind: 'quiet danger', icon: 'trash-2' })),
    languageSwitch(),
    group(null, textField('Title', card, 'title'), textField('Description', card, 'description', { long: true }), field('Link', input(card.href, (value) => { card.href = value; }, { placeholder: 'https://…' }), 'Use map:graphify to open a published map.')),
    group('Size', h('div', { class: 'sizes' }, SIZES.map(([id, label, width, height]) => h('button', { type: 'button', 'aria-pressed': String(card.size === id), onclick: () => { card.size = id; delete card.columns; changed(); draw(); } }, sizeShape(width, height), label))),
      field('Width', choose(String(card.columns ?? ''), [['', 'Default for this size'], ['1', 'A quarter'], ['2', 'Half'], ['3', 'Three quarters'], ['4', 'Full']], (value) => { if (value) card.columns = Number(value); else delete card.columns; })),
      field('Section', choose(home.id, state.config.sections.map((s) => [s.id, plainText(s.title) || s.id]), (value) => moveCard(state.config, card.id, value)))),
    group('Look', field('Surface', choose(surface.style ?? 'solid', [['solid', 'Solid'], ['glass', 'Glass, with blur'], ['outline', 'Outline'], ['accent', 'Accent colour']], (value) => { surface.style = value; })),
      h('div', { class: 'pair' }, colour('Colour, light mode', surface.light, (value) => { surface.light = value; }, { clear: true }), colour('Colour, dark mode', surface.dark, (value) => { surface.dark = value; }, { clear: true, fallback: undefined })),
      surface.style === 'glass' && h('div', { class: 'pair' }, range('Tint', Math.round((surface.opacity ?? 0.6) * 100), { min: 0, max: 100, step: 5, unit: '%' }, (value) => { surface.opacity = value / 100; }), range('Blur', surface.blur ?? 14, { min: 0, max: 60, step: 1, unit: 'px' }, (value) => { surface.blur = value; })),
      iconPicker(card), fileField('Picture', card, 'image')),
    group('Buttons', ...(card.buttons ?? []).map((button, index) => buttonEditor(card, button, index)),
      h('div', { class: 'actions' }, KINDS.map(([kind, label]) => btn(label, () => { (card.buttons ??= []).push({ kind }); changed(); draw(); }, { icon: 'plus' })))),
  ];
}

const shift = (list, index, by) => { const [item] = list.splice(index, 1); list.splice(index + by, 0, item); changed(); draw(); };

const panels = {
  cards() {
    const card = allCards(state.config).find((item) => item.id === state.card);
    if (card) return cardEditor(card);
    const { sections } = state.config;
    return [languageSwitch(), ...sections.map((section, at) => h('section', { class: 'group' },
      h('div', { class: 'heading' }, h('h2', {}, plainText(section.title) || 'Section without a title'), h('div', { class: 'actions' },
        btn('Move section up', () => { updateSection(state.config, section.id, {}, at - 1); changed(); draw(); }, { icon: 'chevron-up', only: true, kind: 'quiet', disabled: at === 0 }),
        btn('Move section down', () => { updateSection(state.config, section.id, {}, at + 1); changed(); draw(); }, { icon: 'chevron-down', only: true, kind: 'quiet', disabled: at === sections.length - 1 }),
        btn('Delete section', () => { if (!section.cards.length || confirm(`Delete this section and its ${section.cards.length} cards?`)) { removeSection(state.config, section.id); changed(); draw(); } }, { icon: 'trash-2', only: true, kind: 'quiet' }))),
      h('details', {}, h('summary', {}, 'Title and description'), h('div', { class: 'group', style: 'margin-top:10px' }, textField('Title', section, 'title'), textField('Description', section, 'description'))),
      section.cards.length ? h('ul', { class: 'list' }, section.cards.map((item, index) => h('li', {},
        h('button', { type: 'button', class: 'pick', onclick: () => { state.card = item.id; draw(); } }, svg(item.icon ?? 'link'), h('b', {}, plainText(item.title) || item.id), h('small', {}, item.size)),
        btn(`Move ${plainText(item.title)} up`, () => shift(section.cards, index, -1), { icon: 'chevron-up', only: true, kind: 'quiet', disabled: index === 0 }),
        btn(`Move ${plainText(item.title)} down`, () => shift(section.cards, index, 1), { icon: 'chevron-down', only: true, kind: 'quiet', disabled: index === section.cards.length - 1 })))) : h('p', { class: 'list empty' }, 'No cards here yet.'),
      h('div', { class: 'actions' }, btn('Add a card', () => { state.card = addCard(state.config, section.id, { title: 'New card', buttons: [{ kind: 'visit' }] }).id; changed(); draw(); }, { icon: 'plus' })))),
    btn('Add a section', () => { addSection(state.config, { title: 'New section' }); changed(); draw(); }, { icon: 'plus' })];
  },

  background() {
    const { config } = state;
    const background = (config.background ??= {});
    const type = background.type ?? 'none';
    const mode_ = state.paint;
    const palette = { ...PALETTES[mode_], ...config.theme?.[mode_] };
    const ink = (background[mode_] ??= {});
    const setPalette = (key) => (value) => { ((config.theme ??= {})[mode_] ??= {})[key] = value; };
    const paint = { foreground: ink.foreground ?? INKS[mode_], accent: ink.accent ?? palette.accent };
    const found = patterns.filter((p) => (state.family === 'all' || p.id.startsWith(state.family)) && p.name.toLowerCase().includes(state.search.toLowerCase()));
    const redraw = () => draw(true);
    return [
      segment('Background', type, [['pattern', 'Pattern'], ['image', 'Your wallpaper'], ['none', 'Plain']], (value) => { background.type = value; if (value === 'pattern') background.pattern ??= 'hero/topography'; background.opacity = value === 'image' ? 1 : 0.4; }),
      group('Colours', segment('Mode to colour', mode_, [['light', 'Light mode'], ['dark', 'Dark mode']], (value) => { state.paint = value; state.previewTheme = value; }),
        h('div', { class: 'pair' }, colour('Background colour', palette.background, setPalette('background'), { done: redraw, fallback: PALETTES[mode_].background }), type === 'pattern' && colour('Foreground colour', ink.foreground ?? INKS[mode_], (value) => { ink.foreground = value; }, { done: redraw, fallback: INKS[mode_] })),
        type === 'pattern' && colour('Second colour, for patterns that have two', ink.accent, (value) => { ink.accent = value; }, { done: redraw, fallback: palette.accent })),
      type === 'image' && group('Wallpaper', fileField('Picture', background, 'image'), field('Fit', choose(background.fit ?? 'cover', [['cover', 'Fill the page'], ['contain', 'Show all of it'], ['tile', 'Repeat']], (value) => { background.fit = value; })), range('Blur', background.blur ?? 0, { min: 0, max: 60, step: 1, unit: 'px' }, (value) => { background.blur = value; })),
      type !== 'none' && group('Adjust', range(type === 'pattern' ? 'Foreground opacity' : 'Opacity', Math.round((background.opacity ?? (type === 'image' ? 1 : 0.4)) * 100), { min: 0, max: 100, step: 1, unit: '%' }, (value) => { background.opacity = value / 100; }, redraw),
        type === 'pattern' && range('Size', background.scale ?? 1, { min: 0.2, max: 8, step: 0.1, unit: 'x' }, (value) => { background.scale = value; }),
        type === 'pattern' && range('Rotation', background.rotation ?? 0, { min: 0, max: 360, step: 5, unit: '°' }, (value) => { background.rotation = value; })),
      type === 'pattern' && group(`${found.length} patterns`,
        h('input', { type: 'search', value: state.search, placeholder: 'Search patterns', 'aria-label': 'Search patterns', id: 'pattern-search', oninput: (event) => { state.search = event.target.value; draw(true); } }),
        segment('Pattern family', state.family, [['all', 'All'], ['hero', 'Hero Patterns'], ['css', 'Classic']], (value) => { state.family = value; }),
        found.length ? h('div', { class: 'patterns' }, found.map((pattern) => {
          const { image, size } = paintPattern(pattern.id, paint);
          const button = h('button', { type: 'button', 'aria-pressed': String(pattern.id === background.pattern), 'data-pattern': pattern.id, onclick: () => { background.pattern = pattern.id; changed(); draw(true); } }, h('i'), h('span', {}, pattern.name));
          const tile = button.firstChild;
          tile.style.backgroundColor = palette.background;
          tile.style.setProperty('--image', image);
          tile.style.setProperty('--size', size);
          tile.style.setProperty('--ink-opacity', background.opacity ?? 0.4);
          return button;
        })) : hint('No pattern has that name.'),
        hint('Hero Patterns by ', h('a', { href: 'https://heropatterns.com' }, 'Steve Schoger'), ', CC BY 4.0.')),
    ];
  },

  theme() {
    const theme = (state.config.theme ??= {});
    const palette = { ...PALETTES[state.paint], ...theme[state.paint] };
    const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const weak = [['Text', 'text'], ['Quiet text', 'muted']].filter(([, key]) => Math.min(contrast(palette[key], palette.surface), contrast(palette[key], palette.background)) < 4.5).map(([name]) => name);
    return [
      group('Light and dark', field('First visit', choose(theme.mode ?? 'auto', [['auto', 'Follow the device'], ['light', 'Light'], ['dark', 'Dark']], (value) => { theme.mode = value; })), check('Show the light and dark button', theme.toggle !== false, (value) => { theme.toggle = value; })),
      group('Colours', segment('Mode to colour', state.paint, [['light', 'Light mode'], ['dark', 'Dark mode']], (value) => { state.paint = value; state.previewTheme = value; }),
        h('div', { class: 'pair' }, [['background', 'Page'], ['surface', 'Cards'], ['text', 'Text'], ['muted', 'Quiet text'], ['accent', 'Accent'], ['border', 'Borders']].map(([key, label]) => colour(label, palette[key], (value) => { (theme[state.paint] ??= {})[key] = value; }, { done: () => draw(true), fallback: PALETTES[state.paint][key] }))),
        weak.length > 0 && h('p', { class: 'problems' }, `${weak.join(' and ')} may be hard to read on these colours. Aim for a contrast of 4.5 to 1.`),
        theme[state.paint] && h('div', { class: 'actions' }, btn('Reset these colours', () => { delete theme[state.paint]; changed(); draw(); }))),
      group('Shape and type', field('Font', choose(theme.font ?? 'system', [['system', 'System'], ['humanist', 'Humanist'], ['geometric', 'Geometric'], ['rounded', 'Rounded'], ['serif', 'Serif'], ['mono', 'Monospace']], (value) => { theme.font = value; })),
        range('Corners', theme.radius ?? 16, { min: 0, max: 40, step: 1, unit: 'px' }, (value) => { theme.radius = value; }), range('Page width', theme.width ?? 1120, { min: 640, max: 1800, step: 20, unit: 'px' }, (value) => { theme.width = value; })),
    ];
  },

  site() {
    const { config } = state;
    const { languages } = config;
    return [
      languageSwitch(),
      group('Page', textField('Title', config.site, 'title'), textField('Description', config.site, 'description', { long: true }), textField('Footer', config.site, 'footer'), fileField('Logo', config.site, 'logo'),
        check('Show who made Repodeck', config.site.credit !== false, (value) => { config.site.credit = value; }), check('Ask search engines to skip this page', Boolean(config.site.noindex), (value) => { config.site.noindex = value; })),
      group('Languages', hint('The first language is the default. An AI client can translate every text over MCP.'), ...languages.map((language, index) => h('div', { class: 'sub' },
        h('div', { class: 'pair' }, field('Code', h('input', { type: 'text', value: language.code, placeholder: 'ar', onchange: (event) => {
          const code = event.target.value.trim();
          if (code === language.code) return;
          try { const before = language.code; renameLanguage(config, before, code); if (state.language === before) state.language = code; changed(); } catch (error) { say(error.message, 'bad'); }
          draw(true);
        } })), field('Name', input(language.name, (value) => { language.name = value; }, { placeholder: 'العربية', dir: 'auto' }))),
        h('div', { class: 'heading' }, check('Right to left', language.dir === 'rtl', (value) => { language.dir = value ? 'rtl' : 'ltr'; }), languages.length > 1 && index > 0 && btn('Remove', () => { languages.splice(index, 1); state.language = languages[0].code; changed(); draw(); }, { kind: 'quiet danger' })))),
        h('div', { class: 'actions' }, btn('Add a language', () => { languages.push({ code: '', name: '' }); changed(); draw(); }, { icon: 'plus' }))),
      group('Editing on GitHub', field('Edit link', input(config.site.editUrl, (value) => { config.site.editUrl = value; }, { placeholder: 'https://github.com/owner/name/edit/main/repodeck.config.json' }), 'The footer shows it as Edit on GitHub. Leave it empty to remove the link.')),
    ];
  },

  addons: addonsPanel,

  json() {
    const editor = h('textarea', { class: 'json', value: JSON.stringify(state.config, null, 2), spellcheck: 'false', 'aria-label': 'Config as JSON' });
    return [hint('The whole config. Every other tab edits this.'), editor, h('div', { class: 'actions' }, btn('Apply', () => {
      try {
        const next = JSON.parse(editor.value);
        const found = validate(schema, next);
        if (found.length) return say(found[0], 'bad');
        state.config = next;
        state.card = null;
        changed();
        draw();
      } catch (error) { say(error.message, 'bad'); }
      return undefined;
    }, { kind: 'main' }))];
  },
};

// ---------- Add-ons ----------

/** Splits a typed command into arguments. Quotes group words. No shell reads it. */
const splitCommand = (line) => [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(([, a, b, c]) => a ?? b ?? c);
const commandLines = (text) => text.split('\n').map(splitCommand).filter((argv) => argv.length);

const outdated = () => (state.addons?.addons ?? []).filter((addon) => addon.inConfig && addon.enabled && addon.outdated);
async function refreshAddons() {
  // The tab name counts the updates, so draw it from every tab, but never under someone who is typing.
  const show = () => { if (!panel.querySelector('input:focus,textarea:focus')) draw(true); };
  state.addons = { ...await callServer('addons'), checking: true };
  if (state.tab === 'addons') draw(true);
  state.addons = await callServer('addons?latest'); // Asks the network, so it can take a few seconds.
  show();
}
async function runJob(path) {
  if (dirty()) { say('Save your changes first.', 'bad'); return false; }
  let done = false;
  state.log = '';
  state.busy = true;
  draw(true);
  try {
    const response = await fetch(`../api/addons/${path}`, { method: 'POST', headers: { 'x-repodeck': '1' } });
    if (!response.ok) throw new Error((await response.json()).error);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      state.log += part.value;
      const log = document.querySelector('.log');
      if (log) { log.hidden = false; log.textContent = state.log; log.scrollTop = log.scrollHeight; }
    }
    const failure = state.log.match(/\[failed\] (.+)/)?.[1];
    done = !failure;
    say(failure ? `Failed: ${failure}` : 'Finished', failure ? 'bad' : 'good');
  } catch (error) { failed(error); }
  state.busy = false;
  await refreshAddons().catch(failed);
  return done;
}
const copyCommand = (command) => h('div', { class: 'command' }, h('code', {}, command), btn('Copy', async (event) => { const button = event.currentTarget; await navigator.clipboard.writeText(command); button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy'; }, 1500); }));

function addonCard(addon) {
  const entry = state.config.addons?.find((item) => item.id === addon.id);
  const add = () => { (state.config.addons ??= []).push({ id: addon.id, enabled: true, publish: false, autoUpdate: true }); changed(); draw(true); };
  const here = state.addons.computer[addon.id];
  return h('div', { class: 'sub addon' },
    h('div', { class: 'heading' }, h('h3', {}, addon.homepage ? h('a', { href: addon.homepage }, addon.name) : addon.name), !entry && btn('Add', add, { icon: 'plus' })),
    hint(addon.summary, addon.note ? ` ${addon.note}` : ''),
    h('dl', {}, h('dt', {}, 'Here'), h('dd', {}, addon.installed ? `${addon.installed}${addon.outdated ? ', update ready' : ''}` : 'Not installed'), h('dt', {}, 'Latest'), h('dd', {}, addon.latest ?? (state.addons.checking ? 'Checking' : 'Unknown, no connection')),
      here && [h('dt', {}, 'On this computer'), h('dd', {}, `${here}, left as it is`)], addon.lastRun && [h('dt', {}, 'Last run'), h('dd', {}, new Date(addon.lastRun).toLocaleString())]),
    entry && [
      addon.commands.length > 0 && h('details', {}, h('summary', {}, 'Commands it runs'), h('pre', {}, addon.commands.join('\n'))),
      check('Use this add-on', entry.enabled !== false, (value) => { entry.enabled = value; }),
      entry.enabled !== false && [
        check('Update to the latest version on every sync', entry.autoUpdate !== false, (value) => { entry.autoUpdate = value; }),
        addon.entry && check('Show the map on the public page', Boolean(entry.publish), (value) => { entry.publish = value; }),
        field('Project folder to map', input(entry.target, (value) => { entry.target = value; }, { placeholder: '.' })),
        h('div', { class: 'actions' },
          btn(addon.installed ? (addon.outdated ? 'Update' : 'Reinstall') : 'Install', () => runJob(`${addon.id}/install`), { icon: 'download', disabled: state.busy, kind: addon.installed && !addon.outdated ? '' : 'main' }),
          addon.entry && btn('Run', () => runJob(`${addon.id}/run`), { icon: 'play', disabled: state.busy || !addon.installed }),
          addon.lastRun && h('a', { class: 'btn', href: `../maps/${addon.id}/`, target: '_blank' }, svg('arrow-up-right'), 'Open')),
      ],
      btn('Remove', async () => {
        if (!confirm(`Remove ${addon.name} and its output from this project?`)) return;
        if (!(await runJob(`${addon.id}/remove`))) return;
        state.config.addons = state.config.addons.filter((item) => item.id !== addon.id);
        changed();
        draw(true);
      }, { kind: 'quiet danger', disabled: state.busy }),
    ]);
}

function addOwnAddon() {
  const values = { from: 'github' };
  const plain = (label, key, props = {}) => field(label, h('input', { type: 'text', oninput: (event) => { values[key] = event.target.value.trim(); }, ...props }));
  const lines = (label, key, placeholder) => field(label, h('textarea', { class: 'mono', placeholder, oninput: (event) => { values[key] = event.target.value; } }));
  return h('details', {}, h('summary', { class: 'btn' }, svg('plus'), 'Add your own add-on'), h('div', { class: 'sub', style: 'margin-top:10px' },
    plain('Name', 'name', { placeholder: 'My map' }),
    field('GitHub repository or folder on this computer', h('input', { type: 'text', placeholder: 'owner/name or ../folder', oninput: (event) => { values.source = event.target.value.trim(); } })),
    lines('Install commands, one on each line', 'install', 'npm ci'), lines('Run commands, one on each line', 'run', 'node {dir}/cli.js {target} --out {out}'),
    plain('File to open first', 'entry', { placeholder: 'index.html' }), hint('{dir} is the add-on, {target} is your project, {out} is the output folder. Only add add-ons you trust, because these commands run on your computer.'),
    h('div', { class: 'actions' }, btn('Add', () => {
      if (!values.name || !values.source) return say('Give the add-on a name and a source.', 'bad');
      const id = values.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const repo = values.source.match(/^(?:https:\/\/github\.com\/)?([\w-][\w.-]*\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
      const addon = { id, name: values.name, enabled: true, publish: false, autoUpdate: true, source: repo ? { github: repo } : { path: values.source }, install: commandLines(values.install ?? ''), run: commandLines(values.run ?? ''), entry: values.entry || undefined };
      (state.config.addons ??= []).push(addon);
      changed();
      if (state.problems.length) { const [problem] = state.problems; state.config.addons.pop(); changed(); return say(problem, 'bad'); }
      draw();
      return save().then(refreshAddons);
    }, { kind: 'main' }))));
}

function addonsPanel() {
  if (!state.addons) { refreshAddons().catch(failed); return [hint('Checking versions')]; }
  const listed = (test) => state.addons.addons.filter(test).map(addonCard);
  const updates = outdated();
  return [
    updates.length > 0 && h('p', { class: 'notice', role: 'status' }, `Update ready for ${updates.map((addon) => addon.name).join(', ')}. Select Update and run all.`),
    h('div', { class: 'actions' }, btn('Update and run all', () => runJob('sync'), { icon: 'refresh-cw', disabled: state.busy, kind: 'main' }), h('a', { class: 'btn', href: '../maps/', target: '_blank' }, svg('layout-dashboard'), 'All maps')),
    h('pre', { class: 'log', hidden: !state.log, tabindex: '0', 'aria-label': 'Output' }, state.log),
    group('Starter add-ons', hint('All optional. They install inside this project and never change the copies on your computer.'), ...listed((addon) => addon.starter)),
    group('Your add-ons', ...listed((addon) => addon.custom), addOwnAddon()),
    group('Suggestions', ...listed((addon) => !addon.starter && !addon.custom)),
    group('Connect an AI client', hint('Claude Code, from the project folder:'), copyCommand('claude mcp add repodeck -- npx --yes github:adhamhaithameid/repodeck mcp'), hint('Other clients use the same command. The setup is in .mcp.json.')),
  ];
}

// ---------- Layout ----------

const TABS = [['cards', 'Cards'], ['background', 'Background'], ['theme', 'Theme'], ['site', 'Site'], ['addons', 'Add-ons'], ['json', 'JSON']];
const tabs = h('div', { class: 'tabs', role: 'tablist', onkeydown: (event) => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!by) return;
  const at = TABS.findIndex(([id]) => id === state.tab);
  state.tab = TABS[(at + by + TABS.length) % TABS.length][0];
  draw();
  tabs.querySelector('[aria-selected=true]').focus();
} });
const stageTools = h('div', { class: 'tools' });

/** Draws the open panel again. Keep holds the scroll position and the focused field. */
function draw(keep = false) {
  const top = panel.scrollTop;
  const focus = document.activeElement;
  const focusId = focus?.id;
  const patternId = focus?.dataset?.pattern;
  const key = `${state.tab}:${state.card}`;
  tabs.replaceChildren(...TABS.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === state.tab), tabindex: id === state.tab ? '0' : '-1', onclick: () => { state.tab = id; state.card = null; draw(); } }, id === 'addons' && outdated().length ? `${label} (${outdated().length})` : label)));
  panel.replaceChildren(problems, ...[panels[state.tab]()].flat(Infinity).filter(Boolean));
  panel.scrollTop = keep || panel.dataset.key === key ? top : 0;
  panel.dataset.key = key;
  if (focusId === 'pattern-search') document.getElementById(focusId)?.focus();
  if (patternId) panel.querySelector(`[data-pattern="${patternId}"]`)?.focus({ preventScroll: true });
  const pick = (label, key_, options, after) => h('div', { class: 'segment', role: 'group', 'aria-label': label }, options.map(([id, text]) => h('button', { type: 'button', 'aria-pressed': String(state[key_] === id), onclick: () => { state[key_] = id; draw(true); after(); } }, text)));
  stageTools.replaceChildren(pick('Preview size', 'device', [['desktop', 'Desktop'], ['phone', 'Phone']], fit), pick('Preview mode', 'previewTheme', [['light', 'Light'], ['dark', 'Dark']], preview), h('a', { class: 'btn', href: '../', target: '_blank' }, svg('arrow-up-right'), 'Open page'));
  if (!state.problems.length) { clearTimeout(previewTimer); previewTimer = setTimeout(preview, 40); }
}

const mark = () => {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#ffcf33"/><g fill="#15202b" transform="translate(3.2 3) scale(.8)">${MARK}</g></svg>`;
  return holder.content.firstChild;
};
const maker = () => h('p', { class: 'maker' }, h('img', { src: '../assets/maintainer.jpg', alt: '' }), h('span', {}, 'Repodeck is made and maintained by ', h('a', { href: 'https://github.com/adhamhaithameid' }, 'Adham Haitham')));

/** The demo has no editor. Its panel only starts the page of this project. */
function startPanel() {
  const chosen = new Set(mode.starter.map((addon) => addon.id));
  const note = h('p', { class: 'problems', role: 'alert', hidden: true });
  const go = btn(`Start the page of ${mode.project}`, async () => {
    go.disabled = true;
    note.hidden = true;
    say('Reading your project');
    try {
      const { notes } = await callServer('start', { method: 'POST', body: JSON.stringify({ addons: [...chosen] }) });
      sessionStorage.setItem('repodeck-start', JSON.stringify({ notes, sync: chosen.size > 0 }));
      location.reload();
    } catch (error) { say(''); note.textContent = error.message; note.hidden = false; go.disabled = false; }
  }, { kind: 'main' });
  return h('div', { class: 'panel' },
    group('This is a demo', hint('You see the links of Adham Haitham, who makes Repodeck. The demo is read only.')),
    group('Your page starts clean', hint('Repodeck reads the README, the package file, Git and GitHub of this project, and makes the cards from them. Nothing of the demo is copied.')),
    group('Add-ons', hint('They map your code. Each one installs inside this project, and you can change this later.'),
      ...mode.starter.map((addon) => h('label', { class: 'check start' }, h('input', { type: 'checkbox', checked: true, onchange: (event) => { if (event.target.checked) chosen.add(addon.id); else chosen.delete(addon.id); } }), h('span', {}, h('b', {}, addon.name), h('small', { class: 'hint' }, addon.summary))))),
    note, h('div', { class: 'actions' }, go));
}

async function open() {
  const { config, revision } = await loadConfig();
  app.replaceChildren(h('header', { class: 'bar' }, h('h1', {}, mark(), h('span', {}, 'Repodeck')), status, !mode.demo && [discardButton, saveButton]),
    h('div', { class: 'side' }, mode.demo ? startPanel() : [tabs, panel], h('div', { class: 'made' }, maker())), h('main', { class: 'stage' }, stageTools, view));
  state.previewTheme = state.paint = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  if (validate(schema, config).length) state.tab = 'json';
  accept(config, revision);
  fit();
  if (mode.demo) return;
  const started = JSON.parse(sessionStorage.getItem('repodeck-start') ?? 'null');
  sessionStorage.removeItem('repodeck-start');
  if (started) {
    say(started.notes.join(' ') || 'Your page is ready');
    if (started.sync) { state.tab = 'addons'; state.addons = await callServer('addons'); await runJob('sync'); return; }
  }
  await refreshAddons();
}

/** Picks up edits that an AI client or an editor makes to the file. */
setInterval(async () => {
  if (mode.demo || !state.config || document.hidden) return;
  const next = await loadConfig().catch(() => null);
  if (!next || next.revision === state.revision) return;
  if (dirty()) { say('The file changed outside this page. Saving will ask you to reload.', 'bad'); return; }
  accept(next.config, next.revision);
  say('Loaded a change from outside this page', 'good');
}, 2000);

open().catch((error) => (state.config ? failed(error) : app.replaceChildren(h('div', { class: 'broken' }, h('h1', {}, 'The config has a problem'), h('p', { class: 'problems' }, error.message)))));

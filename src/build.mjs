import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishAddons } from './addons/runner.mjs';
import { plainText } from './config/ops.mjs';
import { readConfig } from './config/store.mjs';
import { languagesOf, renderPage } from './site/render.mjs';

export const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = (/** @type {string} */ path) => readFile(join(PACKAGE, 'src', path), 'utf8');

export async function pageParts() {
  const [css, script] = await Promise.all([source('site/site.css'), source('site/site.js')]);
  return { css, script };
}

/** The page at /maps/ is a normal page with one card for each map. */
export function mapsPageConfig(config, /** @type {{ id: string, name: string, summary: string, icon?: string }[]} */ addons) {
  return {
    version: 1,
    site: { title: `${plainText(config.site.title)}: code maps`, description: 'Maps and numbers made from the source code.', credit: config.site.credit },
    theme: config.theme, background: config.background,
    sections: [{ id: 'maps', cards: addons.map((addon) => ({ id: addon.id, title: addon.name, description: addon.summary, icon: addon.icon ?? 'wrench', size: 'row', columns: 4, href: `./${addon.id}/`, buttons: [{ kind: 'visit', label: 'Open' }] })) }],
  };
}

/** Leaves out the cards that open a map that is not there, so the page has no dead links. */
export function withoutMissingMaps(config, /** @type {string[]} */ present) {
  const missing = (card) => card.href?.startsWith('map:') && !present.includes(card.href.slice(4));
  if (!config.sections.some((section) => section.cards.some(missing))) return config;
  const sections = config.sections.map((section) => ({ ...section, cards: section.cards.filter((card) => !missing(card)) }));
  return { ...config, sections: sections.filter((section, i) => section.cards.length || !config.sections[i].cards.length) };
}

export function manifest(config) {
  const name = plainText(config.site.title);
  return JSON.stringify({ name, short_name: name.slice(0, 24), start_url: './', display: 'standalone', background_color: config.theme?.light?.background ?? '#edf0f2', theme_color: config.theme?.light?.background ?? '#edf0f2', icons: config.site.logo ? [{ src: config.site.logo, sizes: 'any' }] : [] });
}

const MARKER = '.repodeck-build';

/** Writes the static site. @param {string} root Folder with the config. */
export async function buildSite(root, /** @type {string} */ outDir) {
  const { config } = await readConfig(root);
  const out = resolve(root, outDir);
  const inside = relative(out, resolve(root));
  if (inside === '' || !inside.startsWith('..')) throw new Error(`The output folder ${out} contains your project. Choose another folder.`);
  const old = await readdir(out).catch(() => /** @type {string[]} */ ([]));
  if (old.length && !old.includes(MARKER)) throw new Error(`${out} has files that Repodeck did not make. Empty it or choose another folder.`);
  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, 'assets'), { recursive: true });
  const parts = await pageParts();
  const addons = await publishAddons(root, config, out);
  const ids = addons.map((addon) => addon.id);
  const shown = withoutMissingMaps(config, ids);

  for (const [index, { code }] of languagesOf(config).entries()) {
    const folder = index ? join(out, code) : out;
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'index.html'), renderPage(shown, { language: code, ...parts }));
  }
  if (addons.length) await writeFile(join(out, 'maps/index.html'), renderPage(mapsPageConfig(config, addons), { ...parts, base: '../' }));
  await cp(join(root, 'assets'), join(out, 'assets'), { recursive: true }).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  await cp(join(PACKAGE, 'assets/maintainer.jpg'), join(out, 'assets/maintainer.jpg'));
  await writeFile(join(out, 'manifest.webmanifest'), manifest(config));
  await writeFile(join(out, '.nojekyll'), '');
  await writeFile(join(out, MARKER), 'Repodeck replaces this folder on every build.\n');

  const warnings = (config.addons ?? []).filter((addon) => addon.enabled !== false && addon.publish && !ids.includes(addon.id)).map((addon) => `${addon.id} has no map yet, so the page leaves it out. Run "repodeck addons sync".`);
  return { out, languages: languagesOf(config).length, maps: ids, warnings };
}

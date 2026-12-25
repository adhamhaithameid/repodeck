// The MCP server. It gives an AI client the same edits that the manager has.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { readFile } from 'node:fs/promises';
import { STARTER, resolveAddon } from './addons/registry.mjs';
import { addonStatus, installAddon, removeAddon, runAddon, syncAddons, updateReminders } from './addons/runner.mjs';
import { buildSite } from './build.mjs';
import * as ops from './config/ops.mjs';
import { editConfig, readConfig, schema } from './config/store.mjs';
import { checkShape } from './config/validate.mjs';
import { initProject } from './init.mjs';
import icons from './site/icons.mjs';
import { patterns } from './site/patterns/index.mjs';

const CARD = 'Fields: title, size (giant, wide, tall, square, row), description, href, icon (see list_icons), image, columns (1-4), surface {style: solid|glass|outline|accent, light, dark, opacity, blur}, buttons [{kind: visit|share|download|copy|custom, label, icon, href, style: solid|soft|outline|ghost, iconOnly}]. A text is a string, or an object with one string for each language code.';
const id = { type: 'string', description: 'The id from get_config.' };
const position = { type: 'integer', minimum: 0, description: 'Place in the list, from 0. The default is the end for new items.' };
const patch = { type: 'object', description: 'JSON merge patch. Set a key to null to delete it. Arrays replace the old array.' };
const object = (properties = {}, /** @type {string[]} */ required = []) => ({ type: 'object', properties, required, additionalProperties: false });

/**
 * @typedef {{ description: string, input: any, readOnly?: boolean, destructive?: boolean, network?: boolean, call: (root: string, args: any, options: { allowCustom: boolean }) => Promise<any> }} McpTool
 */

/** @type {Record<string, McpTool>} */
export const mcpTools = {
  set_up_project: { description: 'Creates the page of this repository from its README, package file, Git and GitHub data, plus the GitHub Pages workflow. Use it when get_config finds no config. It never replaces a file. Then use run_addon with sync to make the maps.', input: object({ addons: { type: 'array', items: { enum: STARTER.map((addon) => addon.id) }, description: 'Add-ons to turn on. The default is all three.' } }), network: true, call: (root, args) => initProject(root, args) },
  get_config: { description: 'Returns the full config of the page: site, languages, theme, background, sections with cards, and add-ons. Call this first.', input: object(), readOnly: true, call: async (root) => (await readConfig(root)).config },
  get_schema: { description: 'Returns the JSON Schema of the config, with a description, a default and limits for each setting.', input: object(), readOnly: true, call: async () => schema },
  update_config: {
    description: 'Changes page-wide settings: site, languages, theme, background. Example patch: {"background": {"type": "pattern", "pattern": "hero/topography", "rotation": 20, "scale": 1.5}}. Use the section and card tools for content, and configure_addon for add-ons.',
    input: object({ patch }, ['patch']),
    call: (root, args) => {
      const blocked = ['sections', 'addons', 'version'].filter((key) => key in args.patch);
      if (blocked.length) throw new Error(`Do not change ${blocked.join(', ')} here. Use the tools made for it.`);
      return editConfig(root, (config) => { Object.assign(config, ops.merge(config, args.patch)); for (const key of Object.keys(args.patch)) if (args.patch[key] === null) delete config[key]; return config; });
    },
  },
  add_section: { description: 'Adds a section. It can include its cards.', input: object({ section: { type: 'object', description: `Fields: title, description, cards. Card fields: ${CARD}` }, position }, ['section']),
    call: (root, args) => editConfig(root, (config) => { const { cards = [], ...rest } = args.section; const section = ops.addSection(config, rest, args.position); cards.forEach((card) => ops.addCard(config, section.id, card)); return section; }) },
  update_section: { description: 'Changes the title or description of a section, or moves it.', input: object({ id, patch, position }, ['id']), call: (root, args) => editConfig(root, (config) => ops.updateSection(config, args.id, args.patch ?? {}, args.position)) },
  remove_section: { description: 'Deletes a section and every card in it.', input: object({ id }, ['id']), destructive: true, call: (root, args) => editConfig(root, (config) => ops.removeSection(config, args.id)) },
  add_cards: { description: `Adds one or more cards to a section. ${CARD}`, input: object({ section: id, cards: { type: 'array', minItems: 1, items: { type: 'object' } }, position }, ['section', 'cards']),
    call: (root, args) => editConfig(root, (config) => args.cards.map((card, /** @type {number} */ i) => ops.addCard(config, args.section, card, args.position === undefined ? undefined : args.position + i))) },
  update_card: { description: `Changes a card, or moves it with section and position. ${CARD}`, input: object({ id, patch, section: { type: 'string', description: 'Section to move the card to.' }, position }, ['id']),
    call: (root, args) => editConfig(root, (config) => {
      const card = ops.updateCard(config, args.id, args.patch ?? {});
      if (args.section === undefined && args.position === undefined) return card;
      const home = args.section ?? config.sections.find((s) => s.cards.includes(card)).id;
      return ops.moveCard(config, card.id, home, args.position);
    }) },
  remove_card: { description: 'Deletes a card.', input: object({ id }, ['id']), destructive: true, call: (root, args) => editConfig(root, (config) => ops.removeCard(config, args.id)) },
  list_patterns: { description: 'Lists the background patterns by id and name.', input: object({ search: { type: 'string', description: 'Part of a name, such as "wave".' } }), readOnly: true,
    call: async (_root, args) => patterns.filter((p) => p.name.toLowerCase().includes((args.search ?? '').toLowerCase())).map((p) => `${p.id} (${p.name})`) },
  list_icons: { description: 'Lists the icon names for cards and buttons.', input: object(), readOnly: true, call: async () => Object.keys(icons) },
  list_texts: { description: 'Lists every text on the page with its path and what it says in one language. Texts with missing: true still need a translation.', input: object({ language: { type: 'string', description: 'Language code, such as ar.' } }, ['language']), readOnly: true,
    call: async (root, args) => {
      const { config } = await readConfig(root);
      const first = config.languages?.[0]?.code ?? 'en';
      return ops.listTexts(config).map(({ path, owner, key }) => {
        const value = owner[key];
        const translated = typeof value === 'string' ? (args.language === first ? value : undefined) : value[args.language];
        return { path, source: ops.plainText(value), translation: translated, missing: translated === undefined };
      });
    } },
  set_translations: { description: 'Saves translations for one language. Add the language with update_config first: {"languages": [{"code": "en", "name": "English"}, {"code": "ar", "name": "العربية", "dir": "rtl"}]}. Translate the button words with languages[].strings.', input: object({ language: { type: 'string' }, texts: { type: 'object', description: 'Path from list_texts to translated text.', additionalProperties: { type: 'string' } } }, ['language', 'texts']),
    call: (root, args) => editConfig(root, (config) => { ops.setTranslations(config, args.language, args.texts); return { saved: Object.keys(args.texts).length }; }) },
  list_addons: { description: 'Lists the add-ons that make maps of the code (floorplan, graphify, codebase-index, suggestions and your own) with installed version, latest version and last run. When updates is not empty, tell the user.', input: object(), readOnly: true, network: true, call: async (root) => { const addons = await addonStatus(root, (await readConfig(root)).config); return { updates: updateReminders(addons), addons }; } },
  configure_addon: { description: 'Adds an add-on to the config or changes its settings. For your own add-on, give source with github "owner/name" or path, then install and run commands as argument lists, and entry. Commands may use {dir}, {target} and {out}. This installs nothing. Set publish only when the code may be public.', input: object({ id: { type: 'string' }, settings: { type: 'object', description: 'enabled, publish, autoUpdate, target, name, summary, source, install, run, entry' } }, ['id', 'settings']),
    call: (root, args) => editConfig(root, (config) => {
      config.addons ??= [];
      const index = config.addons.findIndex((addon) => addon.id === args.id);
      const next = { ...ops.merge(config.addons[index] ?? {}, args.settings), id: args.id };
      resolveAddon(next);
      config.addons.splice(index < 0 ? config.addons.length : index, index < 0 ? 0 : 1, next);
      return next;
    }) },
  run_addon: { description: 'Runs one action on an add-on. install gets the latest version. run makes the map. remove deletes the installed copy and its map. sync updates and runs every enabled add-on and needs no id. It can take minutes.', input: object({ action: { enum: ['install', 'run', 'remove', 'sync'] }, id: { type: 'string' } }, ['action']), network: true, destructive: true,
    call: async (root, args, { allowCustom }) => {
      const { config } = await readConfig(root);
      const entries = (config.addons ?? []).filter((addon) => (args.action === 'sync' ? addon.enabled !== false : addon.id === args.id));
      if (!entries.length) throw new Error(args.action === 'sync' ? 'No add-on is on.' : `Add ${args.id} with configure_addon first.`);
      const custom = args.action === 'remove' ? [] : entries.filter((entry) => resolveAddon(entry).custom);
      if (custom.length && !allowCustom) throw new Error(`${custom.map((addon) => addon.id).join(', ')} runs commands from the config. A person must run it in the manager, or start this server with --allow-custom-commands.`);
      let log = '';
      const collect = (/** @type {string} */ line) => { log += line; };
      if (args.action === 'sync') {
        const failed = await syncAddons(root, config, collect);
        return { failed, log: log.slice(-3000) };
      }
      await { install: installAddon, run: runAddon, remove: removeAddon }[/** @type {'run'} */ (args.action)](root, entries[0], collect);
      return { done: true, log: log.slice(-3000) };
    } },
  build_site: { description: 'Builds the static site into the dist folder. It does not publish anything.', input: object(), destructive: true, call: (root) => buildSite(root, 'dist') },
};

export async function startMcp(/** @type {string} */ root, { allowCustom = false } = {}) {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const server = new Server({ name: 'repodeck', version }, { capabilities: { tools: {} }, instructions: 'Repodeck is one page of links built from repodeck.config.json. Call get_config first. Every edit is checked before it is saved, and a refused edit changes nothing. Changes show at once in the manager. They reach the public page after a commit and push.' });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: Object.entries(mcpTools).map(([name, tool]) => ({ name, description: tool.description, inputSchema: tool.input, annotations: { readOnlyHint: Boolean(tool.readOnly), destructiveHint: Boolean(tool.destructive), openWorldHint: Boolean(tool.network) } })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const tool = Object.hasOwn(mcpTools, params.name) ? mcpTools[params.name] : undefined;
      if (!tool) throw new Error(`Unknown tool "${params.name}"`);
      const args = params.arguments ?? {};
      const problems = checkShape(tool.input, args);
      if (problems.length) throw new Error(problems.join('\n'));
      const result = await tool.call(root, args, { allowCustom });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 1) }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: /** @type {Error} */ (error).message }] };
    }
  });
  await server.connect(new StdioServerTransport());
}

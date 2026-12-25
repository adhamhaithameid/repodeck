#!/usr/bin/env node
import { access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { resolveAddon } from '../src/addons/registry.mjs';
import { addonStatus, installAddon, removeAddon, runAddon, syncAddons, updateReminders } from '../src/addons/runner.mjs';
import { buildSite } from '../src/build.mjs';
import { CONFIG_FILE, editConfig, readConfig } from '../src/config/store.mjs';
import { initProject, repositoryOf } from '../src/init.mjs';

const HELP = `Repodeck: one page for every link your project has.

  repodeck                        Open the manager. A new project starts with the demo
  repodeck init                   Set up this repository in one step, add-ons included
  repodeck build                  Write the static site to dist
  repodeck serve                  Host the page yourself, read only
  repodeck check                  Check the config
  repodeck mcp                    MCP server for AI clients, over stdio

  repodeck addons                 List the add-ons, their versions and the updates
  repodeck addons add <id>        Add floorplan, graphify, codebase-index, or your own:
                                  addons add my-map --github owner/name | --path ../folder
  repodeck addons install <id>    Install or update to the latest version
  repodeck addons run <id>        Make the map of one add-on
  repodeck addons remove <id>     Delete the add-on, its map and its config entry
  repodeck addons sync            Update and run every add-on that is on

Options
  --root <folder>    Folder with ${CONFIG_FILE} (default: the top of this repository)
  --port <number>    Port for the manager and serve (default: 4321)
  --host <address>   Address for serve (default: 127.0.0.1)
  --out <folder>     Output of build (default: dist)
  --addons <list>    Add-ons for init, separated by commas, or none
  --published        Limits sync to the add-ons that show on the page
  --allow-custom-commands   Lets AI clients run your own add-ons over MCP`;

const print = (/** @type {string} */ text) => process.stdout.write(text);
const hasConfig = (/** @type {string} */ folder) => access(join(folder, CONFIG_FILE)).then(() => true, () => false);

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      root: { type: 'string' }, port: { type: 'string', default: process.env.PORT ?? '4321' }, host: { type: 'string', default: '127.0.0.1' }, out: { type: 'string', default: 'dist' },
      addons: { type: 'string' }, github: { type: 'string' }, path: { type: 'string' }, published: { type: 'boolean', default: false }, 'allow-custom-commands': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' },
    },
  });
  const here = resolve(values.root ?? '.');
  const root = values.root || (await hasConfig(here)) ? here : (await repositoryOf(here)) || here;

  async function start() {
    const { startServer } = await import('../src/server.mjs');
    const ready = await hasConfig(root);
    if (ready) await readConfig(root);
    await startServer({ root, port: Number(values.port), manage: true });
    print(`Manager  http://localhost:${values.port}/manager/\nPage     http://localhost:${values.port}/\n`);
    if (!ready) return print(`\nYou see the demo, because ${root} has no ${CONFIG_FILE} yet. Start your own page in the manager.\n`);
    for (const line of updateReminders(await addonStatus(root, (await readConfig(root)).config))) print(`${line}\n`);
  }

  async function init() {
    const chosen = values.addons === undefined ? undefined : values.addons === 'none' ? [] : values.addons.split(',').map((id) => resolveAddon({ id: id.trim() }).id);
    const { made, notes } = await initProject(root, { addons: chosen });
    print(made.length ? `Created or extended in ${root}: ${made.join(', ')}\n` : 'Every file is already in place.\n');
    for (const note of notes) print(`Note: ${note}\n`);
    const { config } = await readConfig(root);
    const failed = await syncAddons(root, config, print);
    if (failed.length) print(`\nNote: ${failed.join(', ')} did not finish. The page works without it. Try again with "repodeck addons sync".\n`);
    print('\nReady. Run "npx github:adhamhaithameid/repodeck" to see and change the page. Push the new files to publish it.\n');
  }

  async function addons([action = 'list', id] = /** @type {string[]} */ ([])) {
    const { config } = await readConfig(root);
    if (action === 'list') {
      const states = await addonStatus(root, config);
      for (const addon of states) print(`${addon.id.padEnd(22)}${(addon.inConfig ? (addon.enabled ? 'on' : 'off') : 'not added').padEnd(11)}${(addon.installed ?? 'not installed').padEnd(15)}${addon.latest ? `latest ${addon.latest}` : ''}\n`);
      for (const line of updateReminders(states)) print(`${line}\n`);
      return undefined;
    }
    if (action === 'sync') {
      const failed = await syncAddons(root, config, print, { onlyPublished: values.published });
      if (failed.length) throw new Error(`Failed: ${failed.join(', ')}`);
      return undefined;
    }
    if (!['add', 'install', 'run', 'remove'].includes(action)) throw new Error(`Unknown command "addons ${action}". Run "repodeck --help".`);
    if (!id) throw new Error(`Name an add-on: repodeck addons ${action} <id>`);
    if (action === 'add') {
      const source = values.github ? { github: values.github } : values.path ? { path: values.path } : undefined;
      const entry = { id, enabled: true, publish: false, autoUpdate: true, ...(source && { source }) };
      resolveAddon(entry);
      await editConfig(root, (draft) => { (draft.addons ??= []).push(entry); });
      return print(`Added ${id}. ${source ? `Set its install, run and entry in ${CONFIG_FILE} or in the manager.` : `Next: repodeck addons install ${id}`}\n`);
    }
    const entry = config.addons?.find((addon) => addon.id === id);
    if (!entry) throw new Error(`${id} is not in the config. Add it first: repodeck addons add ${id}`);
    if (action === 'install') await installAddon(root, entry, print);
    if (action === 'run') await runAddon(root, entry, print);
    if (action === 'remove') {
      await removeAddon(root, entry);
      await editConfig(root, (draft) => { draft.addons = draft.addons.filter((addon) => addon.id !== id); });
    }
    return print(`${id}: ${action} finished\n`);
  }

  /** @type {Record<string, (args: string[]) => Promise<unknown>>} */
  const commands = {
    start, init,
    build: async () => {
      const result = await buildSite(root, values.out);
      print(`Built ${result.out}\n${result.warnings.map((line) => `Note: ${line}\n`).join('')}`);
    },
    serve: async () => {
      const { startServer } = await import('../src/server.mjs');
      await readConfig(root);
      await startServer({ root, port: Number(values.port), host: values.host });
      print(`Serving http://${values.host}:${values.port}/\n`);
    },
    check: async () => { await readConfig(root); print(`${CONFIG_FILE} is valid.\n`); },
    mcp: async () => (await import('../src/mcp.mjs')).startMcp(root, { allowCustom: values['allow-custom-commands'] }),
    addons,
  };
  const [command = 'start', ...rest] = positionals;
  if (values.help || command === 'help') return print(`${HELP}\n`);
  if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command "${command}". Run "repodeck --help".`);
  return commands[command](rest);
}

main().catch((/** @type {Error} */ error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});

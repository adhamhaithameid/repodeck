// The add-ons Repodeck knows. All are optional and none ships inside the package.
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { renderIndexViewer } from './index-viewer.mjs';

/**
 * @typedef {{ dir: string, target: string, out: string }} Paths dir: installed addon. target: mapped project. out: output folder.
 * @typedef {{ argv: string[], saveAs?: string }} Step
 * @typedef {{
 *   id: string, name: string, summary: string, homepage?: string, license?: string, note?: string,
 *   package: { kind: 'uv' | 'npm', name: string } | { kind: 'git', repo: string } | { kind: 'path', path: string },
 *   entry?: string, icon?: string, custom?: boolean,
 *   install?: string[][],
 *   env?: (paths: Paths) => Record<string, string>,
 *   prepare?: (paths: Paths) => Promise<string | void>,
 *   steps: (paths: Paths) => Step[],
 *   finish?: (paths: Paths) => Promise<void>,
 * }} Addon
 */

export const fillIn = (/** @type {string[]} */ argv, /** @type {Paths} */ paths) => argv.map((part) => part.replace(/\{(dir|target|out)\}/g, (_, key) => paths[/** @type {keyof Paths} */ (key)]));
const exists = (/** @type {string} */ path) => access(path).then(() => true, () => false);
const floorplanScript = (/** @type {Paths} */ paths, /** @type {string} */ name) => join(paths.dir, 'skills/floorplan/scripts', name);

/** Floorplan needs a description of the parts. Draft one from the folders, so the first map needs no AI. */
async function draftFloorplan(/** @type {Paths} */ { target }) {
  const file = join(target, 'floorplan/architecture.json');
  if (await exists(file)) return;
  const entries = await readdir(target, { withFileTypes: true });
  const skip = new Set(['node_modules', 'dist', 'build', 'floorplan', 'graphify-out', 'target', 'vendor']);
  const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !skip.has(entry.name)).map((entry) => entry.name);
  const nodes = folders.map((name) => ({ id: name.replace(/[^\w.-]/g, '-'), label: name, kind: /test/i.test(name) ? 'test' : /script|bin/i.test(name) ? 'script' : 'library', summary: `Files in the ${name} folder.`, paths: [`${name}/**`] }));
  nodes.push({ id: 'root-files', label: 'Top-level files', kind: 'config', summary: 'Files at the top of the project.', paths: ['*'] });
  await mkdir(join(target, 'floorplan'), { recursive: true });
  await writeFile(file, `${JSON.stringify({ project: { name: basename(target), summary: 'First draft, made from the folder names. Ask an AI agent to describe the parts.' }, nodes }, null, 2)}\n`);
  return 'Wrote a first draft of floorplan/architecture.json from the folder names. Run /floorplan in an AI agent to describe each part.';
}

/** @type {Addon[]} */
export const STARTER = [
  {
    id: 'floorplan', name: 'Floorplan', icon: 'map', license: 'MIT', homepage: 'https://github.com/haydenschmitty/floorplan',
    summary: 'A map of the code that reads like a system diagram, from parts down to files.',
    note: 'The first run drafts the map from your folders. An AI agent can then describe each part.',
    package: { kind: 'git', repo: 'haydenschmitty/floorplan' }, entry: 'index.html',
    prepare: draftFloorplan,
    // refresh needs an earlier build, and a fresh checkout has none.
    steps: (paths) => [
      { argv: ['node', floorplanScript(paths, 'scan.mjs'), paths.target] },
      { argv: ['node', floorplanScript(paths, 'build.mjs'), paths.target] },
    ],
    finish: async (paths) => writeFile(join(paths.out, 'index.html'), await readFile(join(paths.target, 'floorplan/index.html'))),
  },
  {
    id: 'graphify', name: 'Graphify', icon: 'chart-network', license: 'Apache-2.0', homepage: 'https://github.com/Graphify-Labs/graphify',
    summary: 'A knowledge graph of the project, with the modules it finds and how they connect.',
    note: 'Maps code only. Documents and images need an AI agent.',
    package: { kind: 'uv', name: 'graphifyy' }, entry: 'graph.html',
    env: ({ out }) => ({ GRAPHIFY_OUT: out }),
    steps: ({ target }) => [{ argv: ['graphify', 'update', target] }],
  },
  {
    id: 'codebase-index', name: 'Codebase index', icon: 'database', license: 'MIT', homepage: 'https://github.com/denfry/codebase-index',
    summary: 'Numbers about the code: files, symbols, languages, modules and the busiest hubs.',
    package: { kind: 'uv', name: 'codebase-index' }, entry: 'index.html',
    steps: ({ target, out }) => [
      { argv: ['codebase-index', '--quiet', '--root', target, 'index'] },
      { argv: ['codebase-index', '--root', target, '--json', 'stats'], saveAs: 'stats.json' },
      { argv: ['codebase-index', '--root', target, '--json', 'architecture'], saveAs: 'architecture.json' },
      { argv: ['codebase-index', '--root', target, 'graph', '--output', join(out, 'graph.html')] },
    ],
    finish: async ({ out }) => {
      const load = async (/** @type {string} */ name) => JSON.parse(await readFile(join(out, name), 'utf8'));
      await writeFile(join(out, 'index.html'), renderIndexViewer(await load('stats.json'), await load('architecture.json')));
    },
  },
];

/** More add-ons that fit here. They stay off until someone adds them. */
/** @type {Addon[]} */
export const SUGGESTED = [
  {
    id: 'repomix', name: 'Repomix', icon: 'package', license: 'MIT', homepage: 'https://github.com/yamadashy/repomix',
    summary: 'Packs the whole project into one file that you can hand to an AI model.',
    package: { kind: 'npm', name: 'repomix' }, entry: 'repomix-output.md',
    // Repomix runs a config file that it finds in the project. An empty one of our own keeps project code from running.
    prepare: async ({ dir }) => writeFile(join(dir, 'empty.config.json'), '{}'),
    steps: ({ dir, target, out }) => [{ argv: ['repomix', target, '--config', join(dir, 'empty.config.json'), '--style', 'markdown', '--output', join(out, 'repomix-output.md')] }],
  },
  {
    id: 'dependency-cruiser', name: 'Dependency Cruiser', icon: 'git-branch', license: 'MIT', homepage: 'https://github.com/sverweij/dependency-cruiser',
    summary: 'A table of every import between JavaScript and TypeScript files.',
    package: { kind: 'npm', name: 'dependency-cruiser' }, entry: 'index.html',
    steps: ({ target, out }) => [{ argv: ['depcruise', target, '--no-config', '--exclude', 'node_modules|\\.repodeck|/dist/', '--output-type', 'html', '--output-to', join(out, 'index.html')] }],
  },
  {
    id: 'open-codebase-index', name: 'Open Codebase Index', icon: 'search', license: 'MIT', homepage: 'https://github.com/Helweg/open-codebase-index',
    summary: 'Search by meaning for AI agents. It has no page to show, so it only installs.',
    package: { kind: 'npm', name: 'open-codebase-index' },
    steps: () => [],
  },
];

const known = new Map([...STARTER, ...SUGGESTED].map((addon) => [addon.id, addon]));

/** Joins one config entry with what Repodeck knows about the add-on. */
export function resolveAddon(entry) {
  const builtin = known.get(entry.id);
  if (builtin) return builtin;
  if (!entry.source) throw new Error(`Add-on "${entry.id}" is not built in, so it needs "source"`);
  const { github, path } = entry.source;
  return /** @type {Addon} */ ({
    id: entry.id, name: entry.name ?? entry.id, summary: entry.summary ?? '', icon: 'wrench', custom: true,
    homepage: github && `https://github.com/${github}`,
    package: github ? { kind: 'git', repo: github } : { kind: 'path', path },
    entry: entry.entry, install: entry.install ?? [],
    steps: (/** @type {Paths} */ paths) => (entry.run ?? []).map((/** @type {string[]} */ argv) => ({ argv: fillIn(argv, paths) })),
  });
}

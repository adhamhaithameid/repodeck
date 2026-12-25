// Installs, updates and runs the add-ons. Everything stays inside .repodeck in the project.
import { spawn } from 'node:child_process';
import { access, cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, delimiter, join, resolve } from 'node:path';
import { SUGGESTED, STARTER, fillIn, resolveAddon } from './registry.mjs';

/** @typedef {import('./registry.mjs').Addon} Addon */
/** @typedef {import('./registry.mjs').Paths} Paths */
/** @typedef {(line: string) => void} Log */

const silent = () => {};
const exists = (/** @type {string} */ path) => access(path).then(() => true, () => false);

/** Runs one command without a shell, so no value is ever read as shell code. */
function exec(/** @type {string[]} */ argv, /** @type {{ cwd?: string, env?: Record<string, string>, log?: Log }} */ { cwd, env, log = silent } = {}) {
  return new Promise((done, fail) => {
    const [command, ...args] = argv;
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; log(chunk); });
    child.stderr.setEncoding('utf8').on('data', log);
    child.on('error', (error) => fail(/** @type {any} */ (error).code === 'ENOENT' ? new Error(`"${command}" is not installed on this computer.${command === 'uv' ? ' Get it from https://docs.astral.sh/uv/' : ''}`) : error));
    child.on('close', (code) => (code === 0 ? done(output) : fail(new Error(`${argv.join(' ')} stopped with code ${code}`))));
  });
}

const uvEnv = (/** @type {string} */ home) => ({ UV_TOOL_DIR: join(home, 'uv'), UV_TOOL_BIN_DIR: join(home, 'bin') });
/** Newest release tag. Tags like name--v1.2.3 count, prereleases do not. */
async function latestTag(/** @type {string} */ url) {
  const lines = (await exec(['git', 'ls-remote', '--tags', '--refs', '--sort=-v:refname', url])).split('\n');
  return lines.map((/** @type {string} */ line) => line.split('refs/tags/')[1]).find((/** @type {string | undefined} */ tag) => tag && /\d+\.\d+/.test(tag) && !/-(alpha|beta|rc|next|canary)/i.test(tag));
}
const versionIn = (/** @type {string} */ tag) => tag.match(/\d+\.\d+[\w.+-]*/)?.[0] ?? tag;

/** How each package kind installs, and how to ask for its versions. */
const kinds = {
  uv: {
    dir: (/** @type {string} */ home, /** @type {Addon} */ addon) => join(home, 'uv', /** @type {any} */ (addon.package).name),
    latest: async (pack) => (await (await fetch(`https://pypi.org/pypi/${pack.name}/json`, { signal: AbortSignal.timeout(10_000) })).json()).info.version,
    installed: async (/** @type {string} */ home, pack) => (await exec(['uv', 'tool', 'list'], { env: uvEnv(home) })).match(new RegExp(`^${pack.name} v(\\S+)`, 'm'))?.[1],
    install: (/** @type {string} */ home, pack, /** @type {string} */ _dir, /** @type {Log} */ log) => exec(['uv', 'tool', 'install', '--force', `${pack.name}@latest`], { env: uvEnv(home), log }),
    remove: (/** @type {string} */ home, pack) => exec(['uv', 'tool', 'uninstall', pack.name], { env: uvEnv(home) }),
  },
  npm: {
    dir: (/** @type {string} */ home, /** @type {Addon} */ addon) => join(home, 'npm', addon.id),
    latest: async (pack) => (await (await fetch(`https://registry.npmjs.org/${pack.name}/latest`, { signal: AbortSignal.timeout(10_000) })).json()).version,
    installed: async (/** @type {string} */ _home, pack, /** @type {string} */ dir) => JSON.parse(await exec(['npm', 'ls', '--prefix', dir, '--json', '--depth=0'])).dependencies?.[pack.name]?.version,
    install: async (/** @type {string} */ _home, pack, /** @type {string} */ dir, /** @type {Log} */ log) => {
      await mkdir(dir, { recursive: true });
      return exec(['npm', 'install', '--prefix', dir, '--no-audit', '--no-fund', `${pack.name}@latest`], { log });
    },
    remove: (/** @type {string} */ _home, _pack, /** @type {string} */ dir) => rm(dir, { recursive: true, force: true }),
  },
  git: {
    dir: (/** @type {string} */ home, /** @type {Addon} */ addon) => join(home, 'git', addon.id),
    latest: async (pack) => {
      const url = `https://github.com/${pack.repo}.git`;
      const tag = await latestTag(url);
      return tag ? versionIn(tag) : (await exec(['git', 'ls-remote', url, 'HEAD'])).slice(0, 7);
    },
    installed: async (/** @type {string} */ _home, _pack, /** @type {string} */ dir) => versionIn((await exec(['git', '-C', dir, 'describe', '--tags', '--always', '--abbrev=7'])).trim()),
    install: async (/** @type {string} */ _home, pack, /** @type {string} */ dir, /** @type {Log} */ log) => {
      const url = `https://github.com/${pack.repo}.git`;
      const tag = await latestTag(url);
      await rm(`${dir}.new`, { recursive: true, force: true });
      await exec(['git', 'clone', '--quiet', '--depth', '1', ...(tag ? ['--branch', tag] : []), '--', url, `${dir}.new`], { log });
      await rm(dir, { recursive: true, force: true });
      await rename(`${dir}.new`, dir);
    },
    remove: (/** @type {string} */ _home, _pack, /** @type {string} */ dir) => rm(dir, { recursive: true, force: true }),
  },
  path: {
    dir: (/** @type {string} */ _home, /** @type {Addon} */ addon, /** @type {string} */ root) => resolve(root, /** @type {any} */ (addon.package).path),
    latest: async () => 'local',
    installed: async () => 'local',
    install: async (/** @type {string} */ _home, _pack, /** @type {string} */ dir) => { if (!(await exists(dir))) throw new Error(`No folder at ${dir}`); },
    remove: async () => {}, // The folder belongs to the user.
  },
};

/** @type {Map<string, { at: number, version: Promise<string> }>} */
const lookups = new Map();
/** Asks the network at most once every ten minutes for each addon. */
function latestOf(kind, addon) {
  const key = JSON.stringify(addon.package);
  const known = lookups.get(key);
  if (known && Date.now() - known.at < 600_000) return known.version;
  const version = kind.latest(addon.package);
  lookups.set(key, { at: Date.now(), version });
  version.catch(() => lookups.delete(key));
  return version;
}

function locate(/** @type {string} */ root, entry) {
  const addon = resolveAddon(entry);
  const home = join(root, '.repodeck/addons');
  const kind = kinds[addon.package.kind];
  const paths = { dir: kind.dir(home, addon, root), target: resolve(root, entry.target ?? '.'), out: join(root, '.repodeck/out', addon.id) };
  return { addon, home, kind, paths };
}

export async function installAddon(/** @type {string} */ root, entry, /** @type {Log} */ log = silent) {
  const { addon, home, kind, paths } = locate(root, entry);
  await mkdir(join(home, addon.package.kind), { recursive: true });
  log(`Installing the latest ${addon.name}\n`);
  await kind.install(home, addon.package, paths.dir, log);
  for (const argv of addon.install ?? []) await exec(fillIn(argv, paths), { cwd: paths.dir, log });
}

export async function removeAddon(/** @type {string} */ root, entry) {
  const { home, addon, kind, paths } = locate(root, entry);
  if (addon.package.kind === 'path' || (await exists(paths.dir))) await kind.remove(home, addon.package, paths.dir);
  await rm(paths.out, { recursive: true, force: true });
  await rm(publicFolder(root, addon.id), { recursive: true, force: true });
}

export async function runAddon(/** @type {string} */ root, entry, /** @type {Log} */ log = silent) {
  const { addon, home, paths } = locate(root, entry);
  if (!(await exists(paths.dir))) throw new Error(`${addon.name} is not installed. Install it first.`);
  if (!(await stat(paths.target).catch(() => null))?.isDirectory()) throw new Error(`No project folder at ${paths.target}`);
  await mkdir(paths.out, { recursive: true });
  const message = await addon.prepare?.(paths);
  if (message) log(`${message}\n`);
  const env = { ...addon.env?.(paths), PATH: [join(home, 'bin'), join(paths.dir, 'node_modules/.bin'), process.env.PATH].join(delimiter) };
  for (const { argv, saveAs } of addon.steps(paths)) {
    log(`$ ${argv.join(' ')}\n`);
    const output = await exec(argv, { cwd: paths.target, env, log: saveAs ? silent : log });
    if (saveAs) await writeFile(join(paths.out, saveAs), output);
  }
  await addon.finish?.(paths);
  if (addon.entry && !(await exists(join(paths.out, addon.entry)))) throw new Error(`${addon.name} finished but did not write ${addon.entry}`);
  await makePublic(root, addon, paths);
}

/** State of every add-on in the config, plus the known ones that are not in it. */
export async function addonStatus(/** @type {string} */ root, config, { checkLatest = true } = {}) {
  const entries = config.addons ?? [];
  const missing = [...STARTER, ...SUGGESTED].filter((addon) => !entries.some((e) => e.id === addon.id));
  return Promise.all([...entries, ...missing.map((addon) => ({ id: addon.id, enabled: false, absent: true }))].map(async (entry) => {
    const { addon, home, kind, paths } = locate(root, entry);
    const [installed, latest, ran] = await Promise.all([
      exists(paths.dir).then((there) => (there ? kind.installed(home, addon.package, paths.dir) : undefined)).catch(() => undefined),
      checkLatest ? latestOf(kind, addon).catch(() => undefined) : undefined,
      addon.entry ? stat(join(paths.out, addon.entry)).then((file) => file.mtime.toISOString(), () => undefined) : undefined,
    ]);
    return {
      id: addon.id, name: addon.name, summary: addon.summary, homepage: addon.homepage, license: addon.license, note: addon.note, icon: addon.icon, entry: addon.entry,
      custom: Boolean(addon.custom), starter: STARTER.includes(addon), inConfig: !entry.absent,
      enabled: entry.enabled !== false, publish: Boolean(entry.publish), autoUpdate: entry.autoUpdate !== false, target: entry.target ?? '.',
      commands: addon.custom ? [...(entry.install ?? []), ...(entry.run ?? [])].map((argv) => argv.join(' ')) : [],
      installed, latest, lastRun: ran, outdated: Boolean(installed && latest && installed !== latest),
    };
  }));
}

const reminder = (state) => `Update ready: ${state.name} ${state.installed} to ${state.latest}. ${state.autoUpdate ? 'Run "repodeck addons sync".' : `Automatic updates are off. Run "repodeck addons install ${state.id}".`}`;
/** One line for each add-on in use that has a newer version. */
export const updateReminders = (/** @type {any[]} */ states) => states.filter((state) => state.inConfig && state.enabled && state.outdated).map(reminder);

/** Brings every enabled add-on up to date and runs it. One failure does not stop the others. */
export async function syncAddons(/** @type {string} */ root, config, /** @type {Log} */ log = silent, { onlyPublished = false } = {}) {
  const states = await addonStatus(root, config);
  /** @type {string[]} */
  const failed = [];
  for (const entry of (config.addons ?? []).filter((item) => item.enabled !== false && (item.publish || !onlyPublished))) {
    const state = /** @type {any} */ (states.find((item) => item.id === entry.id));
    try {
      log(`\n== ${state.name}\n`);
      if (!state.installed || (state.outdated && state.autoUpdate)) await installAddon(root, entry, log);
      else if (state.outdated) log(`${reminder(state)}\n`);
      await runAddon(root, entry, log);
    } catch (error) {
      failed.push(entry.id);
      log(`Failed: ${/** @type {Error} */ (error).message}\n`);
    }
  }
  return failed;
}

const publicFolder = (/** @type {string} */ root, /** @type {string} */ id) => join(root, '.repodeck/public', id);

/** Makes the copy that visitors may see: no hidden files, no caches, and no path that names the user of this computer. */
async function makePublic(/** @type {string} */ root, /** @type {Addon} */ addon, /** @type {Paths} */ paths) {
  const folder = publicFolder(root, addon.id);
  await rm(folder, { recursive: true, force: true });
  await cp(paths.out, folder, { recursive: true, filter: (source) => source === paths.out || !/^(\.|cache$)/.test(basename(source)) });
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const content = await readFile(file);
    if (content.includes(paths.target) && !content.includes(0)) await writeFile(file, content.toString('utf8').replaceAll(paths.target, basename(paths.target)));
  }
  if (addon.entry && addon.entry !== 'index.html') await writeFile(join(folder, 'index.html'), `<!doctype html><meta charset="utf-8"><title>${addon.id}</title><meta http-equiv="refresh" content="0;url=${encodeURI(addon.entry)}"><a href="${encodeURI(addon.entry)}">Open</a>`);
}

/** The add-ons that may show on the public page and have a map. */
export async function publicMaps(/** @type {string} */ root, config) {
  const addons = (config.addons ?? []).filter((entry) => entry.enabled !== false && entry.publish).map(resolveAddon);
  const ready = await Promise.all(addons.map((addon) => addon.entry && exists(join(publicFolder(root, addon.id), addon.entry))));
  return addons.filter((_, i) => ready[i]);
}

/** Copies the public maps into the built site. Returns their add-ons. */
export async function publishAddons(/** @type {string} */ root, config, /** @type {string} */ dist) {
  const addons = await publicMaps(root, config);
  for (const { id } of addons) await cp(publicFolder(root, id), join(dist, 'maps', id), { recursive: true });
  return addons;
}

/** Copies of these add-ons that exist outside the project. Read only. */
export async function findOnComputer() {
  const probes = [['uv', 'tool', 'list'], ['npm', 'ls', '-g', '--depth=0'], ['claude', 'plugin', 'list']];
  const [uv, npm, claude] = await Promise.all(probes.map((argv) => exec(argv).catch(() => '')));
  const versionOf = (/** @type {string} */ text, /** @type {RegExp} */ pattern) => text.match(pattern)?.[1];
  return Object.fromEntries(Object.entries({
    graphify: versionOf(uv, /^graphifyy v(\S+)/m), 'codebase-index': versionOf(uv, /^codebase-index v(\S+)/m),
    'open-codebase-index': versionOf(npm, /open-codebase-index@(\S+)/), repomix: versionOf(npm, /repomix@(\S+)/),
    'dependency-cruiser': versionOf(npm, /dependency-cruiser@(\S+)/), floorplan: versionOf(claude, /floorplan@floorplan[\s\S]*?Version:\s*(\S+)/),
  }).filter(([, version]) => version));
}

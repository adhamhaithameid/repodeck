// Sets up one repository: reads what the project already says about itself, and writes the page from it.
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { STARTER } from './addons/registry.mjs';
import { PACKAGE } from './build.mjs';
import { CONFIG_FILE } from './config/store.mjs';

const WORKFLOW = '.github/workflows/repodeck.yml';
const exists = (/** @type {string} */ path) => access(path).then(() => true, () => false);
const read = (/** @type {string} */ path) => readFile(path, 'utf8').catch(() => '');
const git = (/** @type {string} */ root, /** @type {string[]} */ ...args) => promisify(execFile)('git', ['-C', root, ...args]).then(({ stdout }) => stdout.trim(), () => '');
const ask = (/** @type {string} */ url) => fetch(url, { signal: AbortSignal.timeout(5000) }).then((response) => (response.ok ? response.json() : undefined), () => undefined);

/** The top folder of the repository that holds this folder, or an empty text. */
export const repositoryOf = (/** @type {string} */ folder) => git(folder, 'rev-parse', '--show-toplevel');

const letters = (/** @type {string} */ text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const webLink = (/** @type {unknown} */ value) => (typeof value === 'string' && /^https?:\/\/\S+$/.test(value) ? value : undefined);

/** Everything the page needs, from files, from Git, and from GitHub when the repository is public. */
async function readProject(/** @type {string} */ root) {
  const [remote, head, current, tags, packageText, pyproject, cargo, readme] = await Promise.all([
    git(root, 'remote', 'get-url', 'origin'), git(root, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'), git(root, 'symbolic-ref', '--short', 'HEAD'), git(root, 'tag', '--list'),
    read(join(root, 'package.json')), read(join(root, 'pyproject.toml')), read(join(root, 'Cargo.toml')), read(join(root, 'README.md')),
  ]);
  const repo = remote.match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1];
  const github = repo ? await ask(`https://api.github.com/repos/${repo}`) : undefined; // Private and missing repositories give nothing.
  let node = {};
  try { node = JSON.parse(packageText); } catch { /* No package.json, or a broken one. */ }
  const toml = (/** @type {string} */ key) => `${pyproject}\n${cargo}`.match(new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, 'm'))?.[1];

  const name = repo?.split('/')[1] ?? node.name?.replace(/^@[^/]+\//, '') ?? toml('name') ?? basename(root);
  // The heading of the README has the right capitals, when it is the name and not a sentence.
  const heading = readme.match(/^#\s+(.+)$/m)?.[1].replace(/<[^>]+>|[*_`]/g, '').trim() ?? '';
  const isPublic = github?.private === false;
  return {
    title: letters(heading) === letters(name) ? heading : name,
    description: github?.description ?? node.description ?? toml('description'),
    homepage: webLink(github?.homepage) ?? webLink(node.homepage),
    url: repo && `https://github.com/${repo}`,
    branch: github?.default_branch ?? (head.replace(/^origin\//, '') || current || 'main'),
    isPublic,
    hasPages: Boolean(github?.has_pages),
    hasTags: Boolean(tags),
    npm: isPublic && node.name && !node.private && (await ask(`https://registry.npmjs.org/${node.name}/latest`)) ? node.name : undefined,
  };
}

/** @param {Awaited<ReturnType<typeof readProject>>} project */
async function starterConfig(/** @type {string} */ root, project, /** @type {string[]} */ addons) {
  const { title, url, homepage } = project;
  const has = (/** @type {string} */ file) => exists(join(root, file));
  const file = (/** @type {string} */ path, kind = 'blob') => `${url}/${kind}/${project.branch}/${path}`;
  const lead = { size: 'wide', surface: { style: 'accent' }, buttons: [{ kind: 'visit', style: 'solid' }, { kind: 'share' }] };
  const row = { size: 'row' };
  const cards = [];
  if (homepage && !homepage.startsWith(`${url}`)) cards.push({ id: 'website', title: 'Website', description: homepage.replace(/^https?:\/\/|\/$/g, ''), icon: 'rocket', href: homepage, ...lead });
  if (url) {
    cards.push({ id: 'source', title: 'Source code', icon: 'github', href: url, ...(cards.length ? row : lead) });
    if (await has('docs')) cards.push({ id: 'docs', title: 'Documentation', icon: 'book-open', href: file('docs', 'tree'), ...row });
    if (project.hasTags) cards.push({ id: 'releases', title: 'Releases', icon: 'download', href: `${url}/releases`, ...row });
    if (await has('CHANGELOG.md')) cards.push({ id: 'changelog', title: 'Changelog', icon: 'file-text', href: file('CHANGELOG.md'), ...row });
    cards.push({ id: 'issues', title: 'Issues', icon: 'bug', href: `${url}/issues`, ...row });
  }
  if (project.npm) cards.push({ id: 'npm', title: 'npm package', icon: 'package', href: `https://www.npmjs.com/package/${project.npm}`, ...row });
  const halves = cards.filter((card) => card.size === 'row');
  if (halves.length % 2) Object.assign(halves[halves.length - 1], { columns: 4 }); // No hole at the end of the grid.

  // Code that is already public can show its maps. Other code stays private until someone turns this on.
  const maps = STARTER.filter((addon) => project.isPublic && addons.includes(addon.id));
  return {
    $schema: 'https://adhamhaithameid.github.io/repodeck/schema.json',
    version: 1,
    site: { title, ...(project.description && { description: project.description }), ...(url && { editUrl: file(CONFIG_FILE, 'edit') }) },
    theme: { mode: 'auto', toggle: true },
    background: { type: 'pattern', pattern: 'hero/topography', opacity: 0.35, scale: 1, rotation: 0 },
    sections: [
      { id: 'links', title: 'Links', cards },
      ...(maps.length ? [{ id: 'maps', title: 'Code maps', cards: maps.map((addon, i) => ({ id: `${addon.id}-map`, title: addon.name, description: addon.summary, icon: addon.icon, ...(maps.length === 1 ? { size: 'row', columns: 4 } : { size: 'square', ...(i === 0 && { columns: 5 - maps.length }) }), href: `map:${addon.id}` })) }] : []),
    ],
    addons: addons.map((id) => ({ id, enabled: true, publish: project.isPublic, autoUpdate: true })),
  };
}

/** Another site on GitHub Pages would be replaced by ours, so look for one first. */
async function publishesPages(/** @type {string} */ root) {
  const folder = join(root, '.github/workflows');
  const files = (await readdir(folder).catch(() => /** @type {string[]} */ ([]))).filter((file) => /\.ya?ml$/.test(file) && !WORKFLOW.endsWith(file));
  return (await Promise.all(files.map((file) => read(join(folder, file))))).some((text) => /deploy-pages|gh-pages/.test(text));
}

/**
 * Creates the config, the workflow and the AI client setup. It never replaces a file.
 * @returns {Promise<{ made: string[], notes: string[] }>} The files it made or extended, and what the person should know.
 */
export async function initProject(/** @type {string} */ root, { addons = STARTER.map((addon) => addon.id) } = {}) {
  if (!(await repositoryOf(root))) throw new Error('Repodeck serves one repository at a time, and this folder is not in one. Go to your project, or run "git init" first.');
  /** @type {string[]} */
  const made = [];
  /** @type {string[]} */
  const notes = [];
  const project = await readProject(root);

  if (!(await exists(join(root, CONFIG_FILE)))) {
    await writeFile(join(root, CONFIG_FILE), `${JSON.stringify(await starterConfig(root, project, addons), null, 2)}\n`);
    made.push(CONFIG_FILE);
    if (!project.url) notes.push('This repository has no GitHub address yet, so the page has no links. Add them in the manager.');
  }

  if (!(await exists(join(root, WORKFLOW)))) {
    if (project.hasPages || (await publishesPages(root))) {
      notes.push('This repository already has a GitHub Pages site. Repodeck did not add its workflow, because that would replace the site. To put the page inside that site, build it there: repodeck build --out <site folder>/links');
    } else {
      await mkdir(dirname(join(root, WORKFLOW)), { recursive: true });
      await writeFile(join(root, WORKFLOW), (await readFile(join(PACKAGE, 'templates', WORKFLOW), 'utf8')).replace('branches: [main]', `branches: [${JSON.stringify(project.branch)}]`));
      made.push(WORKFLOW);
    }
  }

  const clients = JSON.parse(await readFile(join(PACKAGE, 'templates/.mcp.json'), 'utf8'));
  const present = await read(join(root, '.mcp.json'));
  try {
    const merged = present ? JSON.parse(present) : clients;
    if (!present || !merged.mcpServers?.repodeck) {
      merged.mcpServers = { ...merged.mcpServers, ...clients.mcpServers };
      await writeFile(join(root, '.mcp.json'), `${JSON.stringify(merged, null, 2)}\n`);
      made.push('.mcp.json');
    }
  } catch {
    notes.push('.mcp.json is not valid JSON, so the AI client setup was not added to it.');
  }

  const ignore = join(root, '.gitignore');
  const lines = await read(ignore);
  const wanted = ['dist/', '.repodeck/', '.claude/cache/'].filter((line) => !lines.split(/\r?\n/).includes(line));
  if (wanted.length) {
    await writeFile(ignore, `${lines}${lines && !lines.endsWith('\n') ? '\n' : ''}${wanted.join('\n')}\n`);
    made.push('.gitignore');
  }
  return { made, notes };
}

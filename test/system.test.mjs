import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { installAddon, publishAddons, runAddon, updateReminders } from '../src/addons/runner.mjs';
import { buildSite } from '../src/build.mjs';
import { editConfig, readConfig, writeConfig } from '../src/config/store.mjs';
import { initProject } from '../src/init.mjs';
import { startServer } from '../src/server.mjs';

const cleanup = [];
after(async () => { for (const task of cleanup) await task(); });
const git = (root, ...args) => promisify(execFile)('git', ['-C', root, ...args]);
const emptyRepository = async () => {
  const root = await mkdtemp(join(tmpdir(), 'repodeck-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await git(root, 'init', '--quiet', '--initial-branch=trunk');
  return root;
};
/** A project with one card, which most tests edit. */
const project = async () => {
  const root = await emptyRepository();
  await initProject(root, { addons: [] });
  await editConfig(root, (config) => { config.sections[0].cards.push({ id: 'first', title: 'First', size: 'wide', href: 'https://first.test' }); });
  return root;
};
const serve = async (options) => {
  const server = await startServer({ port: 0, ...options });
  cleanup.push(() => { server.closeAllConnections(); server.close(); });
  return `http://localhost:${server.address().port}`;
};
const headers = { 'x-repodeck': '1' };
const bin = new URL('../bin/repodeck.mjs', import.meta.url).pathname;
const exists = (path) => stat(path).then(() => true, () => false);

test('init twice changes nothing the second time', async () => {
  const root = await project();
  await writeFile(join(root, '.gitignore'), 'mine\ndist/');
  assert.deepEqual((await initProject(root)).made, ['.gitignore']);
  assert.match(await readFile(join(root, '.gitignore'), 'utf8'), /^mine\ndist\/\n\.repodeck\/\n/);
  assert.deepEqual((await initProject(root)).made, []);
});

test('a save against an old revision is refused', async () => {
  const root = await project();
  const { config, revision } = await readConfig(root);
  await editConfig(root, (draft) => { draft.site.title = 'Newer'; });
  await assert.rejects(writeConfig(root, config, revision), /changed since you loaded it/);
  assert.equal((await readConfig(root)).config.site.title, 'Newer');
});

test('build writes the page and never deletes a folder it did not make', async () => {
  const root = await project();
  const result = await buildSite(root, 'dist');
  for (const file of ['index.html', 'manifest.webmanifest', 'assets/maintainer.jpg']) assert.ok(await exists(join(result.out, file)), file);
  for (const folder of ['admin', 'manager']) assert.equal(await exists(join(result.out, folder)), false, `${folder} must not be published`);
  await buildSite(root, 'dist');
  await mkdir(join(root, 'docs'));
  await writeFile(join(root, 'docs/mine.md'), 'keep');
  await assert.rejects(buildSite(root, 'docs'), /did not make/);
  await assert.rejects(buildSite(root, '.'), /contains your project/);
  assert.equal(await readFile(join(root, 'docs/mine.md'), 'utf8'), 'keep');
});

test('the manager refuses other sites, forged hosts and paths outside the project', async () => {
  const root = await project();
  const url = await serve({ root, manage: true });
  assert.equal((await fetch(`${url}/api/config`)).status, 403);
  assert.equal((await fetch(`${url}/api/config`, { headers })).status, 200);
  const { port } = new URL(url);
  const forged = await new Promise((done) => { request({ port, host: '127.0.0.1', path: '/api/config', headers: { ...headers, host: 'evil.test' } }, (r) => { r.resume(); done(r.statusCode); }).end(); });
  assert.equal(forged, 403);
  const escape = await new Promise((done) => { request({ port, host: '127.0.0.1', path: '/assets/..%2frepodeck.config.json', headers: { host: 'localhost' } }, (r) => { r.resume(); done(r.statusCode); }).end(); });
  assert.equal(escape, 404);
  await assert.rejects(startServer({ root, port: 0, host: '0.0.0.0', manage: true }), /only listens on this computer/);
});

test('an edit through the server shows on the page, and a bad one does not', async () => {
  const root = await project();
  const url = await serve({ root, manage: true });
  const { config, revision } = await (await fetch(`${url}/api/config`, { headers })).json();
  config.site.title = 'Edited here';
  const put = (body) => fetch(`${url}/api/config`, { method: 'PUT', headers, body: JSON.stringify(body) });
  assert.equal((await put({ config, revision })).status, 200);
  assert.match(await (await fetch(url)).text(), /<h1>Edited here<\/h1>/);
  assert.equal((await put({ config, revision })).status, 409);
  config.sections[0].cards[0].href = 'javascript:alert(1)';
  assert.equal((await put({ config, revision: (await readConfig(root)).revision })).status, 422);
});

test('the self-hosted server only shows the page', async () => {
  const root = await project();
  const url = await serve({ root });
  assert.equal((await fetch(url)).status, 200);
  for (const path of ['/manager/', '/manager/mode.json', '/admin/']) assert.equal((await fetch(url + path)).status, 404, path);
  for (const [method, path] of [['GET', 'config'], ['PUT', 'config'], ['POST', 'start'], ['POST', 'addons/sync']]) assert.equal((await fetch(`${url}/api/${path}`, { method, headers })).status, 404, path);
});

test('setup reads the project and never uses the data of the demo', async () => {
  const root = await emptyRepository();
  await writeFile(join(root, 'README.md'), '# **My App**\n');
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: '@me/my-app', description: 'Counts sheep.', homepage: 'https://sheep.test', private: true }));
  await writeFile(join(root, '.mcp.json'), '{"mcpServers":{"other":{"command":"x"}}}');
  const { made, notes } = await initProject(root);
  assert.deepEqual(made, ['repodeck.config.json', '.github/workflows/repodeck.yml', '.mcp.json', '.gitignore']);
  assert.equal(notes.length, 1);
  const { config } = await readConfig(root);
  assert.equal(config.site.title, 'My App');
  assert.equal(config.site.description, 'Counts sheep.');
  assert.deepEqual(config.sections[0].cards.map((card) => card.href), ['https://sheep.test']);
  assert.ok(config.addons.length === 3 && config.addons.every((addon) => addon.publish === false), 'code that is not public stays private');
  const { $schema, ...own } = config;
  assert.doesNotMatch(JSON.stringify(own), /adham/i);
  assert.match(await readFile(join(root, '.github/workflows/repodeck.yml'), 'utf8'), /branches: \["trunk"\]/);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(root, '.mcp.json'), 'utf8')).mcpServers), ['other', 'repodeck']);
});

test('setup needs a repository, and leaves a site that is already on Pages alone', async () => {
  const plain = await mkdtemp(join(tmpdir(), 'repodeck-plain-'));
  cleanup.push(() => rm(plain, { recursive: true, force: true }));
  await assert.rejects(initProject(plain), /one repository at a time/);
  assert.equal(await exists(join(plain, 'repodeck.config.json')), false);
  const root = await emptyRepository();
  await mkdir(join(root, '.github/workflows'), { recursive: true });
  await writeFile(join(root, '.github/workflows/site.yml'), 'uses: actions/deploy-pages@v5');
  const { made, notes } = await initProject(root);
  assert.ok(!made.includes('.github/workflows/repodeck.yml'));
  assert.match(notes.join(), /already has a GitHub Pages site/);
});

test('a new project shows the demo, which nobody can edit, until it starts its own page', async () => {
  const root = await emptyRepository();
  const url = await serve({ root, manage: true });
  const api = async (method, path, body) => { const response = await fetch(`${url}/api/${path}`, { method, headers, body: body && JSON.stringify(body) }); return { status: response.status, body: await response.json() }; };
  assert.match(await (await fetch(url)).text(), /<h1>Adham Haitham<\/h1>/);
  assert.equal((await (await fetch(`${url}/manager/mode.json`)).json()).demo, true);
  const { body } = await api('GET', 'config');
  assert.equal((await api('PUT', 'config', body)).status, 403);
  assert.equal((await api('POST', 'assets?name=a.png')).status, 403);
  assert.equal((await api('POST', 'addons/sync')).status, 403);
  assert.equal((await api('POST', 'start', { addons: ['evil'] })).status, 422);
  assert.equal((await api('POST', 'start', { addons: [] })).status, 200);
  assert.doesNotMatch(await (await fetch(url)).text(), /<h1>Adham Haitham<\/h1>/);
  assert.equal((await (await fetch(`${url}/manager/mode.json`)).json()).demo, false);
  assert.equal((await api('POST', 'start', { addons: [] })).status, 409);
});

test('a newer version gives a reminder, also when automatic updates are off', () => {
  const state = { id: 'graphify', name: 'Graphify', inConfig: true, enabled: true, outdated: true, installed: '1.0', latest: '2.0', autoUpdate: false };
  assert.match(updateReminders([state])[0], /Graphify 1\.0 to 2\.0.*addons install graphify/);
  assert.equal(updateReminders([{ ...state, enabled: false }, { ...state, outdated: false }]).length, 0);
});

test('an add-on of your own installs, runs, publishes and hides the local path', async () => {
  const root = await project();
  await mkdir(join(root, 'my-addon'));
  await writeFile(join(root, 'my-addon/cli.mjs'), "import{writeFileSync as w}from'fs';const[,,t,o]=process.argv;w(o+'/index.html','<p>'+t+'/file; $(whoami)</p>');w(o+'/art.svg',t);w(o+'/.secret',t)");
  const entry = { id: 'mine', publish: true, source: { path: 'my-addon' }, run: [['node', '{dir}/cli.mjs', '{target}', '{out}']], entry: 'index.html' };
  await installAddon(root, entry);
  await runAddon(root, entry);
  await publishAddons(root, { addons: [entry] }, join(root, 'dist'));
  await editConfig(root, (config) => { config.addons = [entry]; });
  const url = await serve({ root });
  assert.equal((await fetch(`${url}/maps/mine/.secret`)).status, 404);
  assert.equal((await fetch(`${url}/maps/mine/index.html`)).headers.get('content-security-policy'), 'sandbox allow-scripts allow-popups allow-downloads');
  for (const file of ['index.html', 'art.svg']) {
    assert.ok((await readFile(join(root, '.repodeck/out/mine', file), 'utf8')).includes(root));
    assert.ok(!(await readFile(join(root, 'dist/maps/mine', file), 'utf8')).includes(root));
    assert.ok(!(await (await fetch(`${url}/maps/mine/${file}`)).text()).includes(root));
  }
  await assert.rejects(runAddon(root, { ...entry, id: 'broken', run: [['node', '-e', 'process.exit(3)']] }), /stopped with code 3/);
});

test('an AI client can build a page over MCP, and cannot run custom commands', async () => {
  const root = await project();
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp', '--root', root] }));
  cleanup.unshift(() => client.close());
  const call = async (name, args = {}) => { const result = await client.callTool({ name, arguments: args }); return { error: result.isError, text: result.content[0].text }; };
  assert.ok((await client.listTools()).tools.length >= 15);
  await call('update_config', { patch: { languages: [{ code: 'en', name: 'English' }, { code: 'ar', name: 'العربية', dir: 'rtl' }], background: { pattern: 'css/moon' } } });
  await call('add_section', { section: { title: 'Work', cards: [{ title: 'One', size: 'row', href: 'https://one.test' }] } });
  await call('add_cards', { section: 'links', cards: [{ title: 'Two' }], position: 0 });
  await call('update_card', { id: 'two', section: 'work', position: 0, patch: { size: 'giant' } });
  await call('set_translations', { language: 'ar', texts: { 'card:two.title': 'اثنان' } });
  const { config } = await readConfig(root);
  const work = config.sections.find((s) => s.id === 'work');
  assert.deepEqual(work.cards.map((c) => [c.id, c.size]), [['two', 'giant'], ['one', 'row']]);
  assert.equal(work.cards[0].title.ar, 'اثنان');
  assert.equal(config.background.opacity, 0.35);
  const bad = await call('update_card', { id: 'two', patch: { size: 'enormous' } });
  assert.ok(bad.error && /must be one of/.test(bad.text));
  assert.match((await call('update_card', { id: 'two', oops: 1 })).text, /oops is not a known setting/);
  await call('configure_addon', { id: 'evil', settings: { source: { path: '.' }, run: [['node', '-e', '0']] } });
  assert.match((await call('run_addon', { action: 'run', id: 'evil' })).text, /A person must run it/);
  assert.match((await call('run_addon', { action: 'sync' })).text, /A person must run it/);
});

test('the command line explains its errors', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'repodeck-empty-'));
  cleanup.push(() => rm(empty, { recursive: true, force: true }));
  const run = (...args) => promisify(execFile)(process.execPath, [bin, ...args, '--root', empty]).catch((error) => error);
  assert.match((await run('check')).stderr, /repodeck init" in your project/);
  assert.match((await run('nonsense')).stderr, /Unknown command/);
});

test('every package file has the same version', async () => {
  const load = async (file) => JSON.parse(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'));
  const { version, mcpName } = await load('package.json');
  const server = await load('server.json');
  assert.equal(server.version, version);
  assert.equal(server.packages[0].version, version);
  assert.equal(server.name, mcpName);
  assert.equal((await load('.claude-plugin/plugin.json')).version, version);
});

test('edits that arrive together all survive', async () => {
  const root = await project();
  await Promise.all(Array.from({ length: 20 }, (_, i) => editConfig(root, (config) => { config.sections.push({ id: `s${i}`, cards: [] }); })));
  const { config, revision } = await readConfig(root);
  assert.equal(config.sections.length, 21);
  const saves = await Promise.allSettled([writeConfig(root, { ...config, site: { title: 'A' } }, revision), writeConfig(root, { ...config, site: { title: 'B' } }, revision)]);
  assert.deepEqual(saves.map((save) => save.status).sort(), ['fulfilled', 'rejected']);
});

test('a file that cannot be read does not stop the server', async () => {
  const root = await project();
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'assets/locked.png'), 'x');
  await chmod(join(root, 'assets/locked.png'), 0);
  const url = await serve({ root });
  assert.equal((await fetch(`${url}/assets/locked.png`)).status, 404);
  assert.equal((await fetch(url)).status, 200);
});

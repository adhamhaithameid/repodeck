// The manager on this computer, which edits the config, and the self-hosted server, which only shows the page.
import { createHash } from 'node:crypto';
import { access, mkdir, open, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { STARTER, resolveAddon } from './addons/registry.mjs';
import { addonStatus, findOnComputer, installAddon, publicMaps, removeAddon, runAddon, syncAddons } from './addons/runner.mjs';
import { PACKAGE, manifest, mapsPageConfig, pageParts, withoutMissingMaps } from './build.mjs';
import { CONFIG_FILE, ConfigError, ConflictError, readConfig, writeConfig } from './config/store.mjs';
import { initProject } from './init.mjs';
import { languagesOf, renderPage } from './site/render.mjs';

/** @typedef {import('node:http').IncomingMessage} Request */
/** @typedef {import('node:http').ServerResponse} Response */

/** @type {Record<string, string>} */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.zip': 'application/zip', '.md': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
const UPLOADS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.ico', '.pdf', '.zip']);
const MAX_UPLOAD = 15 * 1024 * 1024;
const MANAGER_FILES = ['index.html', 'manager.css', 'manager.js'];
const DEMO = join(PACKAGE, 'demo');
const DEMO_SITE = 'https://adhamhaithameid.github.io/repodeck/demo';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

class HttpError extends Error {
  constructor(/** @type {number} */ status, /** @type {string} */ message) {
    super(message);
    this.status = status;
  }
}

async function readBody(/** @type {Request} */ request, limit = 2 * 1024 * 1024) {
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'That file is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const readJson = async (/** @type {Request} */ request) => {
  try {
    return JSON.parse((await readBody(request)).toString('utf8'));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'The request is not valid JSON.');
  }
};

function send(/** @type {Response} */ response, /** @type {number} */ status, /** @type {string} */ body, type = '.html', headers = {}) {
  response.writeHead(status, { 'content-type': TYPES[type], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }).end(body);
}
const json = (/** @type {Response} */ response, value, status = 200, headers = {}) => send(response, status, JSON.stringify(value), '.json', headers);

async function sendFile(/** @type {Response} */ response, /** @type {string} */ folder, /** @type {string} */ path, headers = {}) {
  const base = resolve(folder);
  const file = resolve(base, `.${sep}${path}`);
  if (!file.startsWith(base + sep)) throw new HttpError(404, 'Not found');
  const handle = await open(file).catch(() => null);
  const info = await handle?.stat();
  if (!handle || !info?.isFile()) {
    await handle?.close();
    throw new HttpError(404, 'Not found');
  }
  const type = extname(file).toLowerCase();
  response.writeHead(200, { 'content-type': TYPES[type] ?? 'application/octet-stream', 'content-length': info.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(type === '.svg' ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}), ...headers });
  await pipeline(handle.createReadStream(), response).catch(() => response.destroy()); // The visitor left, or the disk failed.
}

/**
 * @param {{ root: string, port: number, host?: string, manage?: boolean }} options manage adds the manager. Without it the server is read only.
 */
export async function startServer({ root, port, host = '127.0.0.1', manage = false }) {
  if (manage && !LOCAL_HOSTS.has(host)) throw new Error('The manager runs commands, so it only listens on this computer. Use "repodeck serve" for a network.');
  /** Until the project has its own config, the manager shows the demo, and nobody can edit that. */
  const showsDemo = async () => manage && !(await access(join(root, CONFIG_FILE)).then(() => true, () => false));
  const parts = await pageParts();
  const running = new Set();

  async function streamJob(/** @type {Response} */ response, /** @type {string} */ id, /** @type {(log: (line: string) => void) => Promise<any>} */ job) {
    if (running.size) throw new HttpError(409, `Wait for ${[...running][0]} to finish.`);
    running.add(id);
    response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    const log = (/** @type {string} */ line) => { if (!response.destroyed) response.write(line); };
    try {
      const failed = await job(log);
      log(Array.isArray(failed) && failed.length ? `\n[failed] ${failed.join(', ')}\n` : '\n[done]\n');
    } catch (error) {
      log(`\n[failed] ${/** @type {Error} */ (error).message}\n`);
    } finally {
      running.delete(id);
      response.end();
    }
  }

  async function api(/** @type {Request} */ request, /** @type {Response} */ response, /** @type {URL} */ url) {
    // Browsers cannot send this header to another site without permission, which stops forged requests.
    if (request.headers['x-repodeck'] !== '1') throw new HttpError(403, 'Missing the x-repodeck header.');
    if (!manage) throw new HttpError(404, 'Not found');
    const route = `${request.method} ${url.pathname}`;
    const demo = await showsDemo();
    if (route === 'GET /api/config') return json(response, await readConfig(demo ? DEMO : root));
    if (route === 'POST /api/start') {
      if (!demo) throw new HttpError(409, `This project already has ${CONFIG_FILE}.`);
      const { addons } = await readJson(request);
      if (!Array.isArray(addons) || !addons.every((id) => STARTER.some((addon) => addon.id === id))) throw new HttpError(422, 'Choose add-ons from the starter list.');
      return json(response, await initProject(root, { addons }).catch((error) => { throw new HttpError(422, error.message); }));
    }
    if (demo) throw new HttpError(403, 'The demo is read only. Start your own page first.');
    if (route === 'PUT /api/config') {
      const { config, revision } = await readJson(request);
      return json(response, { revision: await writeConfig(root, config, String(revision)) });
    }
    if (route === 'POST /api/assets') {
      const name = (url.searchParams.get('name') ?? '').toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^[-.]+/, '').slice(-80);
      if (!UPLOADS.has(extname(name))) throw new HttpError(415, `Use one of these file types: ${[...UPLOADS].join(' ')}`);
      const body = await readBody(request, MAX_UPLOAD);
      await mkdir(join(root, 'assets'), { recursive: true });
      const stored = `${createHash('sha256').update(body).digest('hex').slice(0, 8)}-${name}`;
      await writeFile(join(root, 'assets', stored), body);
      return json(response, { path: `assets/${stored}` });
    }

    const { config } = await readConfig(root);
    if (route === 'GET /api/addons') return json(response, url.searchParams.has('latest') ? { addons: await addonStatus(root, config), computer: await findOnComputer() } : { addons: await addonStatus(root, config, { checkLatest: false }), computer: {} });
    if (route === 'POST /api/addons/sync') return streamJob(response, 'sync', (log) => syncAddons(root, config, log));
    const [, id, action] = url.pathname.match(/^\/api\/addons\/([a-z0-9-]+)\/(install|run|remove)$/) ?? [];
    if (request.method !== 'POST' || !id) throw new HttpError(404, 'Not found');
    const entry = config.addons?.find((addon) => addon.id === id);
    if (!entry) throw new HttpError(404, `Add ${id} to the config first.`);
    resolveAddon(entry);
    const jobs = { install: installAddon, run: runAddon, remove: removeAddon };
    return streamJob(response, id, (log) => jobs[/** @type {'run'} */ (action)](root, entry, log));
  }

  async function page(/** @type {Response} */ response, /** @type {URL} */ url) {
    const path = decodeURIComponent(url.pathname);
    const demo = await showsDemo();
    const folder = demo ? DEMO : root;
    if (manage && path === '/manager') return response.writeHead(301, { location: '/manager/' }).end();
    if (manage && path.startsWith('/manager/')) {
      const file = path.slice(9) || 'index.html';
      if (file === 'mode.json') return json(response, { demo, project: basename(root), starter: STARTER.map(({ id, name, summary }) => ({ id, name, summary })) });
      if (file.startsWith('lib/config/') || file.startsWith('lib/site/')) return sendFile(response, join(PACKAGE, 'src'), file.slice(4));
      if (MANAGER_FILES.includes(file)) return sendFile(response, join(PACKAGE, 'src/manager'), file, { 'content-security-policy': "frame-ancestors 'none'" });
      throw new HttpError(404, 'Not found');
    }
    if (path === '/assets/maintainer.jpg') return sendFile(response, join(PACKAGE, 'assets'), 'maintainer.jpg');
    if (path.startsWith('/assets/')) return sendFile(response, join(folder, 'assets'), path.slice(8));

    const { config } = await readConfig(folder);
    if (path === '/manifest.webmanifest') return send(response, 200, manifest(config), '.json');
    const [, id, file] = path.match(/^\/maps\/([a-z0-9-]+)(?:\/(.*))?$/) ?? [];
    if (id || path === '/maps/') {
      if (demo) return response.writeHead(302, { location: `${DEMO_SITE}${path}` }).end(); // The package has no maps of the demo.
      const visible = manage ? (config.addons ?? []).filter((addon) => addon.enabled !== false).map(resolveAddon) : await publicMaps(root, config);
      if (!id) return send(response, 200, renderPage(mapsPageConfig(config, visible), { ...parts, base: '../' }));
      const addon = visible.find((item) => item.id === id);
      if (!addon?.entry) throw new HttpError(404, 'Not found');
      if (!file) return response.writeHead(302, { location: `/maps/${id}/${encodeURI(addon.entry)}` }).end();
      // These pages carry scripts from other projects. The sandbox keeps them away from the manager.
      return sendFile(response, join(root, '.repodeck', manage ? 'out' : 'public', id), file, { 'content-security-policy': 'sandbox allow-scripts allow-popups allow-downloads' });
    }
    const languages = languagesOf(config).map((l) => l.code);
    const code = path === '/' ? languages[0] : path.match(/^\/([\w-]+)\/$/)?.[1];
    if (!languages.includes(code)) throw new HttpError(404, 'Not found');
    const shown = manage ? config : withoutMissingMaps(config, (await publicMaps(root, config)).map((addon) => addon.id));
    return send(response, 200, renderPage(shown, { language: code, ...parts }));
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://local');
      const hostname = (request.headers.host ?? '').replace(/:\d+$/, '');
      if (manage && !LOCAL_HOSTS.has(hostname)) throw new HttpError(403, 'Open this page at http://localhost.'); // Stops DNS rebinding.
      if (url.pathname.startsWith('/api/')) await api(request, response, url);
      else if (request.method === 'GET' || request.method === 'HEAD') await page(response, url);
      else throw new HttpError(405, 'Method not allowed');
    } catch (error) {
      if (response.headersSent) return response.end();
      const status = error instanceof HttpError ? error.status : error instanceof ConflictError ? 409 : error instanceof ConfigError ? 422 : error instanceof URIError ? 400 : 500;
      if (status === 500) console.error(error);
      const message = status === 500 ? 'Something went wrong. The terminal has the details.' : /** @type {Error} */ (error).message;
      if (request.url?.startsWith('/api/')) json(response, { error: message, problems: error instanceof ConfigError ? error.problems : undefined }, status);
      else send(response, status, message, '.md');
    }
  });
  await new Promise((done, fail) => server.once('error', fail).listen(port, host, () => done(undefined)));
  return server;
}

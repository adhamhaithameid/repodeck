import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { validate } from './validate.mjs';

export const CONFIG_FILE = 'repodeck.config.json';
export const schema = JSON.parse(await readFile(new URL('./schema.json', import.meta.url), 'utf8'));

export class ConfigError extends Error {
  constructor(/** @type {string[]} */ problems) {
    super(problems.join('\n'));
    this.problems = problems;
  }
}
export class ConflictError extends Error {}

const revisionOf = (/** @type {string} */ text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export function parseConfig(/** @type {string} */ text) {
  let config;
  try {
    config = JSON.parse(text);
  } catch (error) {
    throw new ConfigError([`${CONFIG_FILE} is not valid JSON: ${/** @type {Error} */ (error).message}`]);
  }
  const problems = validate(schema, config);
  if (problems.length) throw new ConfigError(problems);
  return config;
}

export async function readConfig(/** @type {string} */ root) {
  let text;
  try {
    text = await readFile(resolve(root, CONFIG_FILE), 'utf8');
  } catch (error) {
    if (/** @type {any} */ (error).code !== 'ENOENT') throw error;
    throw new ConfigError([`No ${CONFIG_FILE} in ${root}. Run "npx github:adhamhaithameid/repodeck init" in your project first.`]);
  }
  return { config: parseConfig(text), revision: revisionOf(text) };
}

/** One writer at a time, also between the manager, the command line and the MCP server. */
async function withLock(/** @type {string} */ root, /** @type {() => Promise<any>} */ work) {
  const lock = `${resolve(root, CONFIG_FILE)}.lock`;
  for (const start = Date.now(); ;) {
    try {
      await writeFile(lock, String(process.pid), { flag: 'wx' });
      break;
    } catch (error) {
      if (/** @type {any} */ (error).code !== 'EEXIST') throw error;
      // A save takes milliseconds, so an old lock belongs to a process that stopped.
      const age = await stat(lock).then((file) => Date.now() - file.mtimeMs, () => 0);
      if (age > 10_000) await rm(lock, { force: true });
      else if (Date.now() - start > 15_000) throw new ConflictError('Another program is saving the config. Try again.');
      else await wait(20 + Math.random() * 30);
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { force: true });
  }
}

/** Saves only when the file is still the one the caller read, so two editors never overwrite each other. */
export const writeConfig = (/** @type {string} */ root, /** @type {any} */ config, /** @type {string} */ expected) => withLock(root, () => replace(root, config, expected));

async function replace(/** @type {string} */ root, config, /** @type {string} */ expected) {
  const problems = validate(schema, config);
  if (problems.length) throw new ConfigError(problems);
  const file = resolve(root, CONFIG_FILE);
  if (revisionOf(await readFile(file, 'utf8')) !== expected) throw new ConflictError('The config changed since you loaded it. Reload and try again.');
  const text = `${JSON.stringify(config, null, 2)}\n`;
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, file);
  return revisionOf(text);
}

/** Reads, edits and saves in one step. */
export const editConfig = (/** @type {string} */ root, /** @type {(config: any) => any} */ edit) => withLock(root, async () => {
  const { config, revision } = await readConfig(root);
  const result = edit(config);
  await replace(root, config, revision);
  return result;
});

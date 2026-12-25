// Builds the project website: landing page at /, docs at /docs/, live demo at /demo/.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { marked } from 'marked';
import { buildSite } from '../src/build.mjs';

const root = new URL('../', import.meta.url).pathname;
const dist = `${root}dist`;
await rm(dist, { recursive: true, force: true });
await mkdir(`${dist}/docs`, { recursive: true });
await cp(`${root}landing`, dist, { recursive: true });
await rm(`${dist}/docs.css`);
await cp(`${root}landing/docs.css`, `${dist}/docs/docs.css`);
await cp(`${root}src/site/patterns`, `${dist}/patterns`, { recursive: true });
await cp(`${root}src/config/schema.json`, `${dist}/schema.json`);

const demo = await buildSite(`${root}demo`, 'dist');
await cp(demo.out, `${dist}/demo`, { recursive: true });

const ORDER = ['index', 'getting-started', 'editing', 'config', 'add-ons', 'ai-clients', 'hosting', 'packages', 'security'];
const files = (await readdir(`${root}docs`)).filter((file) => file.endsWith('.md')).map((file) => file.slice(0, -3)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
const pages = await Promise.all(files.map(async (id) => {
  const text = await readFile(`${root}docs/${id}.md`, 'utf8');
  return { id, text, title: text.match(/^# (.+)/m)?.[1] ?? id };
}));
for (const page of pages) {
  // The same ids that GitHub gives, so one link works in both places.
  const body = String(marked.parse(page.text)).replace(/<h([23])>(.*?)<\/h\1>/g, (_, level, text) => `<h${level} id="${text.replace(/<[^>]+>|&[^;]+;/g, '').toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-')}">${text}</h${level}>`).replace(/href="([\w-]+)\.md(#[\w-]+)?"/g, 'href="$1.html$2"').replaceAll('<table>', '<div class="table"><table>').replaceAll('</table>', '</table></div>');
  const links = pages.map(({ id, title }) => `<a href="${id}.html"${id === page.id ? ' aria-current="page"' : ''}>${title}</a>`).join('');
  await writeFile(`${dist}/docs/${page.id}.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${page.title} | Repodeck docs</title><link rel="icon" href="../mark.svg"><link rel="stylesheet" href="docs.css"></head><body><nav aria-label="Docs"><a class="brand" href="../"><img src="../mark.svg" alt="" width="32" height="32">Repodeck</a>${links}</nav><main>${body}<footer><img src="../demo/assets/maintainer.jpg" alt="" width="36" height="36"><span>Made and maintained by <a href="https://github.com/adhamhaithameid">Adham Haitham</a></span></footer></main></body></html>`);
}

// Every relative link on the site must lead to a file.
const broken = [];
for (const file of (await readdir(dist, { recursive: true })).filter((name) => name.endsWith('.html') && !name.startsWith('demo/maps/'))) {
  const html = await readFile(`${dist}/${file}`, 'utf8');
  for (const [, href, hash] of html.replace(/<script>[\s\S]*?<\/script>/g, '').matchAll(/(?:href|src)="([^"#:]*)(?:#([^"]*))?"/g)) {
    const url = new URL(href, `http://site/${file}`).pathname;
    const target = `${dist}${url}${url.endsWith('/') ? 'index.html' : ''}`;
    const page = await readFile(target, 'utf8').catch(() => undefined);
    if (page === undefined || (hash && !page.includes(`id="${hash}"`))) broken.push(`${file} -> ${href}${hash ? `#${hash}` : ''}`);
  }
}
const allowed = demo.maps.length ? [] : broken.filter((line) => line.includes('demo/maps/'));
const real = broken.filter((line) => !allowed.includes(line));
console.log(`Built ${dist} with ${pages.length} docs pages and ${demo.maps.length} maps`);
for (const line of [...demo.warnings, ...allowed.map((link) => `missing until the add-ons run: ${link}`)]) console.log(`Note: ${line}`);
if (real.length) { console.error(`Broken links:\n${real.join('\n')}`); process.exitCode = 1; }

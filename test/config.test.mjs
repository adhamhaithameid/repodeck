import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { withoutMissingMaps } from '../src/build.mjs';
import * as ops from '../src/config/ops.mjs';
import { schema } from '../src/config/store.mjs';
import { isSafeHref, validate } from '../src/config/validate.mjs';
import { patterns, paintPattern } from '../src/site/patterns/index.mjs';
import { renderPage } from '../src/site/render.mjs';

const base = () => ({ version: 1, site: { title: 'Test' }, sections: [{ id: 'one', cards: [{ id: 'a', title: 'A', size: 'square', href: 'https://a.test' }] }] });
const parts = { css: '', script: '' };

test('the demo is valid', async () => {
  assert.deepEqual(validate(schema, JSON.parse(await readFile(new URL('../demo/repodeck.config.json', import.meta.url), 'utf8'))), []);
});

test('a wrong config gets a message that names the place', () => {
  const config = base();
  config.sections[0].cards[0].size = 'huge';
  config.sections[0].cards[0].colour = 'red';
  const problems = validate(schema, config);
  assert.match(problems[0], /sections\[0\]\.cards\[0\]\.size must be one of/);
  assert.match(problems[1], /colour is not a known setting/);
  assert.match(validate(schema, { ...base(), background: { type: 'pattern', pattern: 'hero/nope' } })[0], /not a known pattern/);
  assert.equal(validate(schema, null).length, 1);
});

test('two cards cannot share an id, even in different sections', () => {
  const config = base();
  config.sections.push({ id: 'two', cards: [{ ...config.sections[0].cards[0] }] });
  assert.deepEqual(validate(schema, config), ['card id "a" is used twice']);
});

test('script links are refused in every disguise', () => {
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', ' javascript:alert(1)', '\u0001javascript:alert(1)', 'data:text/html,x', 'vbscript:x']) assert.equal(isSafeHref(bad), false, bad);
  for (const good of ['https://a.test/x?y=1:2', 'mailto:a@b.test', './docs/', 'assets/a.png', '#top', 'map:graphify', '/x']) assert.equal(isSafeHref(good), true, good);
});

test('text from the config cannot become markup', () => {
  const config = base();
  config.sections[0].cards[0].title = '<img src=x onerror=alert(1)>';
  config.site.title = '"><script>alert(1)</script>';
  config.background = { type: 'image', image: 'a.png");}</style><script>' };
  const html = renderPage(config, parts);
  assert.doesNotMatch(html, /<img src=x|<script>alert|<\/style><script>/);
});

test('every pattern on both wish lists exists and paints', async () => {
  const lists = await readFile(new URL('./pattern-names.txt', import.meta.url), 'utf8');
  const wanted = lists.split('\n').filter((line) => line && !line.startsWith('#'));
  const names = new Set(patterns.map((p) => p.name.toLowerCase().replace(/[^a-z0-9]/g, '')));
  assert.deepEqual(wanted.filter((name) => !names.has(name.toLowerCase().replace(/[^a-z0-9]/g, ''))), []);
  for (const pattern of patterns) assert.doesNotMatch(paintPattern(pattern.id, { foreground: '#123456' }).image, /"FG"|"AC"|%22|'(FG|AC)'/);
});

test('each language gets its own text, direction and working relative links', () => {
  const config = { ...base(), languages: [{ code: 'en', name: 'English' }, { code: 'ar', name: 'العربية', dir: 'rtl' }] };
  config.sections[0].cards[0].title = { en: 'Hello', ar: 'مرحبا' };
  config.sections[0].cards[0].href = './docs/';
  const arabic = renderPage(config, { ...parts, language: 'ar' });
  assert.match(arabic, /<html lang="ar" dir="rtl"/);
  assert.match(arabic, /<a href="\.\.\/docs\/">مرحبا/);
  assert.match(renderPage(config, parts), /<a href="\.\/docs\/">Hello/);
});

test('a text without a translation falls back to the default language', () => {
  const config = { ...base(), languages: [{ code: 'en', name: 'English' }, { code: 'ar', name: 'العربية' }] };
  config.sections[0].cards[0].title = { en: 'Only English' };
  assert.match(renderPage(config, { ...parts, language: 'ar' }), /Only English/);
});

test('translations are saved by path and keep the original', () => {
  const config = { ...base(), languages: [{ code: 'en', name: 'English' }, { code: 'ar', name: 'العربية' }] };
  ops.setTranslations(config, 'ar', { 'card:a.title': 'أ' });
  assert.deepEqual(config.sections[0].cards[0].title, { en: 'A', ar: 'أ' });
  assert.throws(() => ops.setTranslations(config, 'ar', { 'card:zzz.title': 'x' }), /Unknown text path/);
  assert.throws(() => ops.setTranslations(config, 'fr', {}), /Add the language/);
});

test('moving a card to a missing section keeps the card', () => {
  const config = base();
  assert.throws(() => ops.moveCard(config, 'a', 'missing'), /No section/);
  assert.equal(config.sections[0].cards.length, 1);
});

test('merge deletes with null and cannot reach the prototype', () => {
  assert.deepEqual(ops.merge({ a: 1, b: { c: 1, d: 2 } }, { a: null, b: { c: 3 } }), { b: { c: 3, d: 2 } });
  ops.merge({}, JSON.parse('{"__proto__": {"polluted": true}}'));
  assert.equal({}.polluted, undefined);
});

test('new ids are unique and safe for titles in any script', () => {
  assert.equal(ops.uniqueId('My Site!', ['my-site']), 'my-site-2');
  assert.equal(ops.uniqueId('مرحبا', []), 'item');
});

test('a language code can change without losing its texts', () => {
  const config = { ...base(), languages: [{ code: 'en', name: 'English' }, { code: 'ar', name: 'العربية' }] };
  config.sections[0].cards[0].title = { en: 'Hello', ar: 'مرحبا' };
  ops.renameLanguage(config, 'en', 'en-GB');
  assert.deepEqual(config.sections[0].cards[0].title, { 'en-GB': 'Hello', ar: 'مرحبا' });
  assert.throws(() => ops.renameLanguage(config, 'ar', 'en-GB'), /already has/);
});

test('an outline card ignores a fill colour, so its text stays readable', () => {
  const config = base();
  config.sections[0].cards[0].surface = { style: 'outline', light: '#000000' };
  assert.doesNotMatch(renderPage(config, parts), /--ink-light:|--card-light:/);
});

test('a card for a map that does not exist is left out, and an empty section you made stays', () => {
  const config = base();
  config.sections.push({ id: 'maps', cards: [{ id: 'm', title: 'M', size: 'row', href: 'map:graphify' }] }, { id: 'mine', cards: [] });
  assert.deepEqual(withoutMissingMaps(config, []).sections.map((s) => s.id), ['one', 'mine']);
  assert.equal(withoutMissingMaps(config, ['graphify']), config);
});

test('the edit link shows only when the config has one', () => {
  const config = base();
  assert.doesNotMatch(renderPage(config, parts), /Edit on GitHub/);
  config.site.editUrl = 'https://github.com/a/b/edit/main/repodeck.config.json';
  assert.match(renderPage(config, parts), /<a href="https:\/\/github\.com\/a\/b\/edit\/main\/repodeck\.config\.json">Edit on GitHub/);
});

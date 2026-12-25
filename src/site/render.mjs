// Turns a config into one HTML page. Runs in Node for the build and in the browser for the preview in the manager.
import icons from './icons.mjs';
import { patternLayer } from './patterns/index.mjs';

export const PALETTES = {
  light: { background: '#edf0f2', surface: '#ffffff', text: '#15202b', muted: '#51606e', accent: '#0b5c8a', border: '#d3dade' },
  dark: { background: '#10171d', surface: '#1a242c', text: '#edf2f5', muted: '#a3b1bc', accent: '#ffcf33', border: '#2c3942' },
};
export const INKS = { light: '#8fa1ad', dark: '#4c6170' };
const MODES = /** @type {const} */ (['light', 'dark']);

const FONTS = {
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  humanist: "Seravek, 'Gill Sans Nova', Ubuntu, Calibri, 'DejaVu Sans', sans-serif",
  geometric: "Avenir, Montserrat, Corbel, 'URW Gothic', sans-serif",
  rounded: "ui-rounded, 'Hiragino Maru Gothic ProN', Quicksand, Nunito, system-ui, sans-serif",
  serif: "Charter, 'Bitstream Charter', 'Sitka Text', Cambria, serif",
  mono: "ui-monospace, 'Cascadia Code', 'SF Mono', Menlo, Consolas, monospace",
};

/** @type {Record<string, Record<string, string>>} */
const STRINGS = {
  en: { visit: 'Visit', share: 'Share', download: 'Download', copy: 'Copy link', copied: 'Link copied', theme: 'Switch between light and dark', language: 'Language', edit: 'Edit on GitHub', skip: 'Skip to links', credit: 'Built with {product}, made and maintained by {name}' },
  ar: { visit: 'زيارة', share: 'مشاركة', download: 'تنزيل', copy: 'نسخ الرابط', copied: 'تم نسخ الرابط', theme: 'التبديل بين الوضع الفاتح والداكن', language: 'اللغة', edit: 'التعديل على GitHub', skip: 'انتقل إلى الروابط', credit: 'تم بناؤها باستخدام {product}، من صنع وصيانة {name}' },
};
const KINDS = { visit: 'arrow-up-right', share: 'share-2', download: 'download', copy: 'copy', custom: 'link' };
const WIDTHS = { giant: 4, wide: 4, tall: 1, square: 1, row: 2 };

export const MARK = '<path d="M3 7a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v1H12a4 4 0 0 0-4 4v11H7a4 4 0 0 1-4-4z"/><rect x="11" y="11" width="18" height="18" rx="4"/>';
const favicon = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#ffcf33"/><g fill="#15202b" transform="translate(3.2 3) scale(.8)">${MARK}</g></svg>`)}`;

export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const icon = (/** @type {string} */ name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${/** @type {any} */ (icons)[name] ?? ''}</svg>`;

/** WCAG relative luminance of a hex colour. */
export function luminance(/** @type {string} */ hex) {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Black or white, whichever reads better on the colour. */
export const inkOn = (/** @type {string} */ hex) => (luminance(hex) > 0.179 ? '#0b1116' : '#ffffff');

export const languagesOf = (config) => config.languages ?? [{ code: 'en', name: 'English' }];

/**
 * @param {any} config A valid config.
 * @param {{ language?: string, css: string, script: string, base?: string }} options base is the path from this page to the site root.
 */
export function renderPage(config, { language, css, script, base: root }) {
  const languages = languagesOf(config);
  const current = languages.find((l) => l.code === language) ?? languages[0];
  const base = root ?? (current === languages[0] ? './' : '../');
  const strings = { ...STRINGS.en, ...STRINGS[current.code], ...current.strings };
  const text = (value) => (value && typeof value === 'object' ? value[current.code] ?? value[languages[0].code] ?? Object.values(value)[0] : value) ?? '';
  const link = (/** @type {string} */ href) => {
    if (href.startsWith('map:')) return `${base}maps/${href.slice(4)}/`;
    return /^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href) ? href : base + href.replace(/^\.\//, '');
  };
  const { site, theme = {}, background = {} } = config;

  const variables = MODES.map((mode) => {
    const palette = { ...PALETTES[mode], ...theme[mode] };
    const rules = Object.entries(palette).map(([name, value]) => `--${name}:${value}`);
    rules.push(`--on-accent:${inkOn(palette.accent)}`, `color-scheme:${mode}`);
    if (background.type === 'pattern') {
      rules.push(`--pattern-ink:${background[mode]?.foreground ?? INKS[mode]}`, `--pattern-accent:${background[mode]?.accent ?? palette.accent}`);
    }
    return `[data-theme=${mode}]{${rules.join(';')}}`;
  }).join('\n');

  const layer = { none: () => '', pattern: () => `<div class="backdrop" aria-hidden="true" style="opacity:${background.opacity ?? 0.4}">${patternLayer(background.pattern, background)}</div>`,
    image: () => `<div class="backdrop image" aria-hidden="true"><i class="${background.fit ?? 'cover'}" style="opacity:${background.opacity ?? 1};background-image:url(&quot;${escape(link(background.image ?? '').replace(/["\\\s]/g, encodeURIComponent))}&quot;);filter:blur(${background.blur ?? 0}px)"></i></div>` }[/** @type {'none'} */ (background.type ?? 'none')]();

  const button = (item, card) => {
    const kind = /** @type {keyof typeof KINDS} */ (item.kind);
    const href = item.href ?? card.href;
    const label = text(item.label) || (kind === 'custom' ? text(card.title) : strings[kind]);
    const attributes = `class="button ${item.style ?? 'soft'}${item.iconOnly ? ' icon-only' : ''}"${item.iconOnly ? ` aria-label="${escape(label)}" title="${escape(label)}"` : ''}`;
    const content = `${icon(item.icon ?? KINDS[kind])}${item.iconOnly ? '' : `<span>${escape(label)}</span>`}`;
    if (kind === 'share' || kind === 'copy') return `<button type="button" ${attributes} data-${kind}="${escape(link(href ?? './'))}" data-title="${escape(text(card.title))}">${content}</button>`;
    return href ? `<a ${attributes} href="${escape(link(href))}"${kind === 'download' ? ' download' : ''}>${content}</a>` : '';
  };

  const card = (item) => {
    const surface = item.surface ?? {};
    const style = MODES.flatMap((mode) => (surface[mode] && surface.style !== 'outline' ? [`--card-${mode}:${surface[mode]}`, `--ink-${mode}:${inkOn(surface[mode])}`] : []));
    if (surface.style === 'glass') style.push(`--glass:${Math.round((surface.opacity ?? 0.6) * 100)}%`, `--blur:${surface.blur ?? 14}px`);
    const classes = ['card', item.size, `span-${item.columns ?? WIDTHS[/** @type {'row'} */ (item.size)]}`, surface.style ?? 'solid'];
    if (item.image) classes.push('has-image');
    const title = escape(text(item.title));
    return `<li class="${classes.join(' ')}" id="${item.id}"${style.length ? ` style="${style.join(';')}"` : ''}>
${item.image ? `<img src="${escape(link(item.image))}" alt="" loading="lazy">` : ''}${item.icon ? `<span class="badge">${icon(item.icon)}</span>` : ''}
<div class="copy"><h3>${item.href ? `<a href="${escape(link(item.href))}">${title}</a>` : title}</h3>${text(item.description) ? `<p>${escape(text(item.description))}</p>` : ''}</div>
${item.buttons?.length ? `<div class="buttons">${item.buttons.map((b) => button(b, item)).join('')}</div>` : ''}</li>`;
  };

  const section = (item) => `<section id="${item.id}"${text(item.title) ? ` aria-labelledby="${item.id}-title"` : ''}>
${text(item.title) || text(item.description) ? `<header>${text(item.title) ? `<h2 id="${item.id}-title">${escape(text(item.title))}</h2>` : ''}${text(item.description) ? `<p>${escape(text(item.description))}</p>` : ''}</header>` : ''}
<div class="frame"><ul class="grid">${item.cards.map(card).join('\n')}</ul></div></section>`;

  const languageLinks = languages.length < 2 ? '' : `<nav class="languages" aria-label="${escape(strings.language)}">${languages.map((l, /** @type {number} */ i) => `<a href="${base}${i ? `${l.code}/` : ''}" lang="${l.code}" hreflang="${l.code}"${l === current ? ' aria-current="page"' : ''}>${escape(l.name)}</a>`).join('')}</nav>`;
  const credit = escape(strings.credit)
    .replace('{product}', '<a href="https://github.com/adhamhaithameid/repodeck">Repodeck</a>')
    .replace('{name}', '<a href="https://github.com/adhamhaithameid">Adham Haitham</a>');
  const title = escape(text(site.title));
  const description = escape(text(site.description));
  const mode = theme.mode ?? 'auto';

  return `<!doctype html>
<html lang="${current.code}" dir="${current.dir ?? 'ltr'}" data-theme="${mode === 'dark' ? 'dark' : 'light'}" data-mode="${mode}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description ? `<meta name="description" content="${description}">\n<meta property="og:description" content="${description}">` : ''}
<meta property="og:title" content="${title}">
<meta property="og:type" content="website">${site.noindex ? '\n<meta name="robots" content="noindex">' : ''}
<link rel="icon" href="${site.logo ? escape(link(site.logo)) : favicon}">
<link rel="manifest" href="${base}manifest.webmanifest">
<script>(()=>{const r=document.documentElement;let m;try{m=localStorage.getItem('repodeck-theme')}catch{}if(m!=='light'&&m!=='dark'||${theme.toggle === false})m=r.dataset.mode;if(m==='auto')m=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';r.dataset.theme=m})()</script>
<style>
${variables}
:root{--font:${FONTS[/** @type {'system'} */ (theme.font ?? 'system')]};--radius:${theme.radius ?? 16}px;--width:${theme.width ?? 1120}px}
${css}</style>
</head>
<body>
<a class="skip" href="#links">${escape(strings.skip)}</a>
${layer}
<div class="page">
<header class="top">
<div class="identity">${site.logo ? `<img class="logo" src="${escape(link(site.logo))}" alt="">` : ''}<div><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</div></div>
<div class="controls">${languageLinks}${theme.toggle === false ? '' : `<button type="button" class="control square" data-theme-toggle aria-label="${escape(strings.theme)}" title="${escape(strings.theme)}">${icon('sun')}${icon('moon')}</button>`}</div>
</header>
<main id="links">
${config.sections.map(section).join('\n')}
</main>
${text(site.footer) || site.editUrl || site.credit !== false ? `<footer>${text(site.footer) ? `<p>${escape(text(site.footer))}</p>` : ''}${site.editUrl ? `<p><a href="${escape(link(site.editUrl))}">${escape(strings.edit)}</a></p>` : ''}${site.credit !== false ? `<p class="credit"><img src="${base}assets/maintainer.jpg" alt="" width="28" height="28"><span>${credit}</span></p>` : ''}</footer>` : ''}
</div>
<p class="toast" role="status" data-copied="${escape(strings.copied)}"></p>
<script>${script}</script>
</body>
</html>
`;
}

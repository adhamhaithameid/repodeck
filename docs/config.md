# Config

`repodeck.config.json` holds the whole page. The first line points to a schema, so VS Code completes names and shows errors. Check the file with `repodeck check`.

## Page

`site` holds `title`, `description`, `logo` and `footer`. `editUrl` shows an **Edit on GitHub** link, and `noindex` asks search engines to skip the page. `credit: false` removes the line about who makes Repodeck.

## Cards

A page has sections. A section has a title, a description and cards.

```json
{
  "id": "docs",
  "title": "Documentation",
  "description": "Guides, API reference and a changelog.",
  "size": "square",
  "icon": "book-open",
  "href": "https://example.com/docs",
  "buttons": [{ "kind": "visit" }, { "kind": "share", "iconOnly": true }]
}
```

The grid has 4 columns. Each size has a width and a height.

| Size | Width | Height | Good for |
|---|---|---|---|
| `giant` | Full | 4 units | The most important link |
| `wide` | Full | 2 units | An important link |
| `tall` | A quarter | 4 units | A side link |
| `square` | A quarter | 2 units | A set of equal links |
| `row` | Half | 1 unit | Small links |

`columns` changes the width, from 1 to 4. For example, a `giant` card with `"columns": 3` leaves room for a `tall` card beside it. Use `row` with `"columns": 1` for a quarter. On small screens the grid has 2 columns. A card grows when its text needs more room.

### Card surface

`surface.style` is `solid`, `glass`, `outline` or `accent`. Set `light` and `dark` for your own colours. The text turns black or white to stay readable. For `glass`, `opacity` sets the tint and `blur` sets the blur in pixels.

`image` fills the card with a picture and adds a dark layer under the text.

## Buttons

| Kind | What it does |
|---|---|
| `visit` | Opens the link |
| `share` | Opens the share sheet, or copies the link when there is none |
| `download` | Downloads a file |
| `copy` | Copies the link |
| `custom` | Opens a link, with your own label and icon |

Each button can set `label`, `icon`, `href`, `iconOnly` and `style` (`solid`, `soft`, `outline`, `ghost`). Without `href`, it uses the link of the card.

## Background

```json
"background": {
  "type": "pattern",
  "pattern": "hero/topography",
  "opacity": 0.4,
  "scale": 1.5,
  "rotation": 30,
  "light": { "foreground": "#a9b8c2" },
  "dark": { "foreground": "#33444f" }
}
```

There are 149 patterns. Names that start with `hero/` come from [Hero Patterns](https://heropatterns.com). Names that start with `css/` are drawn for Repodeck. The **Background** tab shows all of them.

The colour behind the pattern is `theme.light.background` or `theme.dark.background`. A few patterns, such as `css/barber-pole`, have a second colour. Set it with `accent`.

For your own wallpaper, use `"type": "image"` with `image`, `fit` (`cover`, `contain`, `tile`), `opacity` and `blur`.

## Theme

`theme.mode` is what a first-time visitor sees: `auto`, `light` or `dark`. `theme.toggle: false` removes the button. `theme.light` and `theme.dark` take `background`, `surface`, `text`, `muted`, `accent` and `border`. You can also set `font`, `radius` and `width`.

## Languages

```json
"languages": [
  { "code": "en", "name": "English" },
  { "code": "ar", "name": "العربية", "dir": "rtl" }
]
```

The first language is at `/`. The others are at `/ar/` and so on. Any text can be a string, or one string for each language:

```json
"title": { "en": "Documentation", "ar": "التوثيق" }
```

A missing translation shows the first language. Button words are built in for English and Arabic. For another language, set `strings` on the language.

## Links

Links can start with `https:`, `http:`, `mailto:` or `tel:`, or be relative, such as `./docs/`. `map:graphify` opens the published map of an add-on. A card for a map that does not exist is left out of the page. Files in the `assets` folder are published with the page.

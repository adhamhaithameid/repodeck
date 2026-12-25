# Repodeck

One config file becomes one page for one repository. The manager, the command line and the MCP server edit that file. Use the words in `GLOSSARY.md`. Read `docs/adr` before you change how editing or add-ons work.

| Folder | Holds |
|---|---|
| `src/config` | `schema.json` is the only definition of the config. `validate.mjs` checks it, `ops.mjs` edits it, `store.mjs` saves it |
| `src/site` | `renderPage(config)` returns the HTML. Patterns and icons |
| `src/manager` | The browser editor. Local only, never in the build |
| `src/addons` | `registry.mjs` lists the add-ons. `runner.mjs` installs and runs them |
| `src/init.mjs` | Reads a repository and writes its first page |
| `src/server.mjs`, `src/build.mjs`, `src/mcp.mjs` | Local and self-hosted server, static build, MCP server |
| `landing`, `docs`, `demo` | The project website: `/`, `/docs/`, `/demo/`. The package also ships `demo` |

Rules:

- Done means `npm run check` passes.
- `src/config` (except `store.mjs`), `src/site` and `src/manager` run in the browser. Do not import Node modules there.
- A new setting starts in `schema.json`, with a description. AI clients read it.
- `src/site/patterns/hero.mjs` and `src/site/icons.mjs` are generated. Change `scripts/vendor.mjs` and run `npm run vendor`.
- Do not copy code from MagicPattern. Its terms forbid it. Draw new tiles in `src/site/patterns/css.mjs`.
- `init` never copies from `demo`, and never replaces a file of the user.
- No build step for the package. `npx github:` must run the source as it is.

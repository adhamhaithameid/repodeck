# Packages

| Where | How | State |
|---|---|---|
| GitHub | `npx github:adhamhaithameid/repodeck` | Works when the repository is public |
| npm | `npx repodeck` | Ready to publish |
| Claude Code plugin | `/plugin marketplace add adhamhaithameid/repodeck` | Works when the repository is public |
| MCP Registry | `server.json` | Needs the npm package first |
| Docker | See [Hosting](hosting.md#docker) | Build it from the repository |

To use a fixed version instead of the newest, add a tag: `npx github:adhamhaithameid/repodeck#v0.1.0`.

## For the maintainer: publish

1. Run `npm run check`.
2. Set the same version in `package.json`, `server.json` and `.claude-plugin/plugin.json`. A test compares them.
3. Run `npm publish`.
4. Run `mcp-publisher login github`, then `mcp-publisher publish`.

After the npm release, `npx repodeck` starts faster than the GitHub form.

## Use it from code

```js
import { buildSite, readConfig, renderPage } from 'repodeck';

await buildSite('.', 'dist');
```

# AI clients

Repodeck is an MCP server. An AI client can read the page, change it, translate it and run the add-ons.

## Connect

**Claude Code**, from your project folder:

```sh
claude mcp add repodeck -- npx --yes github:adhamhaithameid/repodeck mcp
```

**Cursor, Codex, VS Code and others** use the same command. Clients that read `.mcp.json` need no setup, because `init` creates it:

```json
{
  "mcpServers": {
    "repodeck": { "command": "npx", "args": ["--yes", "github:adhamhaithameid/repodeck", "mcp"] }
  }
}
```

The server edits the project in the folder where it starts. For another folder, add `--root /path/to/project`.

## Ask for things

- Set up Repodeck for this repository.
- Add a section named Papers with these five links.
- Make the first card giant and add a download button for the CV.
- Use the hexagons background, twice as large, in dark blue.
- Add Arabic and translate every text.
- Update Graphify and run it again.

Keep the manager open while you ask. The preview loads each change on its own.

## Tools

| Tool | Purpose |
|---|---|
| `set_up_project` | Makes the first page from what the repository says |
| `get_config`, `get_schema` | Read the page and the rules |
| `update_config` | Site, theme, background, languages |
| `add_section`, `update_section`, `remove_section` | Sections |
| `add_cards`, `update_card`, `remove_card` | Cards. `update_card` also moves them |
| `list_patterns`, `list_icons` | Names to choose from |
| `list_texts`, `set_translations` | Languages |
| `list_addons`, `configure_addon`, `run_addon` | Add-ons, their maps and updates |
| `build_site` | Writes the static site to `dist` |

A wrong edit returns the reason and changes nothing. No tool commits, pushes or publishes.

## Your own add-ons

Your own add-ons run commands from the config. An AI client can add them, but a person must run them in the manager. To allow the client to run them too, start the server with `--allow-custom-commands`.

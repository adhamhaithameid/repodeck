# Add-ons

An add-on reads your code and makes a map: a page about the code. All add-ons are optional. Repodeck does not include them. It gets the newest version from the original project.

| Add-on | What you get | Needs |
|---|---|---|
| [Floorplan](https://github.com/haydenschmitty/floorplan) | A map that reads like a system diagram | Git |
| [Graphify](https://github.com/Graphify-Labs/graphify) | A knowledge graph of the code | [uv](https://docs.astral.sh/uv/) |
| [Codebase index](https://github.com/denfry/codebase-index) | Files, symbols, languages, modules and hubs | [uv](https://docs.astral.sh/uv/) |

The manager also suggests [Repomix](https://github.com/yamadashy/repomix), [Dependency Cruiser](https://github.com/sverweij/dependency-cruiser) and [Open Codebase Index](https://github.com/Helweg/open-codebase-index).

## Use them

`repodeck init` installs and runs the first three. Later, open **Add-ons** in the manager and select **Update and run all**. The command line does the same:

```sh
repodeck addons                     # versions, state and reminders
repodeck addons add graphify
repodeck addons install graphify    # install or update
repodeck addons run graphify
repodeck addons sync                # update and run everything
repodeck addons remove graphify
```

Everything goes in `.repodeck/` inside your project. The copies that you already have on your computer do not change.

## Stay up to date

- On GitHub, the workflow installs the newest versions on every push and every Monday.
- On your computer, `sync` updates every add-on with `autoUpdate` on.
- When an update waits, you get a reminder: a number on the **Add-ons** tab, a line in the terminal, and a note to your AI client.

## Show them on the page

`"publish": true` puts the map on your page, at `/maps/<id>/`. The page `/maps/` lists all of them. Link a card to one with `"href": "map:graphify"`.

`init` turns this on for a public repository, because everyone can read that code already. For all other code it stays off. A map names your files, folders and functions, so turn it on only for code that may be public.

## Better Floorplan maps

The first run makes a simple map from your folder names. For a described map, run `/floorplan` in Claude Code or Codex. Floorplan keeps its files out of Git, so add the description by hand to use it on GitHub:

```sh
git add -f floorplan/architecture.json floorplan/descriptions
```

## Add your own add-on

In **Add-ons**, select **Add your own add-on**. Give a GitHub repository or a folder, then the commands. In the config it looks like this:

```json
{
  "id": "my-report",
  "name": "My report",
  "source": { "github": "owner/my-report" },
  "install": [["npm", "ci", "--prefix", "{dir}"]],
  "run": [["node", "{dir}/cli.js", "{target}", "--out", "{out}"]],
  "entry": "index.html"
}
```

- `{dir}` is the folder of the add-on. `{target}` is your project. `{out}` is the output folder.
- Each command is a list of arguments. No shell reads it, so `&&`, `|` and `*` do not work.
- An add-on from GitHub uses its newest release tag. Without tags, it uses the default branch.

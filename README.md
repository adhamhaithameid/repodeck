<img src="landing/mark.svg" alt="" width="64">

# Repodeck

One page for every link your project has. One command makes it from your repository. You host it: free on GitHub Pages, or on your own server.

[Website](https://adhamhaithameid.github.io/repodeck/) | [Live demo](https://adhamhaithameid.github.io/repodeck/demo/) | [Docs](docs/index.md)

![The manager with the pattern gallery and a live preview](landing/manager.png)

## Start

Run this inside your repository. You need Node 20 or newer.

```sh
npx github:adhamhaithameid/repodeck init
```

It reads your README, package file and GitHub data, makes the first page, adds a GitHub Pages workflow and installs the add-ons. Commit, push, and turn on **Settings > Pages > GitHub Actions**.

To see a demo first, or to edit your page, run it without `init`:

```sh
npx github:adhamhaithameid/repodeck
```

## What it does

- **Cards** in five sizes, solid, glass or outline, with buttons to visit, share, copy and download.
- **149 backgrounds** with your colours, opacity, size and rotation, or your own wallpaper.
- **Light and dark**, and any number of languages, including right to left.
- **Simple editing**: in the manager on your computer, on GitHub, or by a pull request. The published page has no login. [How to edit](docs/editing.md)
- **An MCP server**, so an AI client can do all of this for you.
- **Optional code maps** from [Floorplan](https://github.com/haydenschmitty/floorplan), [Graphify](https://github.com/Graphify-Labs/graphify) and [Codebase index](https://github.com/denfry/codebase-index), or any add-on of your own. They stay up to date, and you get a reminder when an update waits.

## Work on it

```sh
npm ci
npm run dev      # the demo page in the manager
npm run check    # types, tests, website build and link check
```

The code is plain JavaScript with checked types, so `npx` can run it from GitHub without a build. Read [AGENTS.md](AGENTS.md) for the layout and the rules, [GLOSSARY.md](GLOSSARY.md) for the words, and [docs/adr](docs/adr) for the decisions.

## Maintainer

<img src="demo/assets/adham.jpg" alt="Adham Haitham" width="80">

Made and maintained by [Adham Haitham](https://github.com/adhamhaithameid). [LinkedIn](https://www.linkedin.com/in/adhamhaithameid/)

## Licence

MIT. The Hero Patterns artwork is CC BY 4.0. See [NOTICE.md](NOTICE.md).

# Getting started

You need [Node](https://nodejs.org) 20 or newer, and a Git repository. Repodeck serves one repository at a time.

## The fast way: one command

Run this inside your repository:

```sh
npx github:adhamhaithameid/repodeck init
```

It reads your README, `package.json`, `pyproject.toml` or `Cargo.toml`, Git and, for a public repository, GitHub. From these it makes cards for your website, source code, docs, releases, changelog, issues and npm package. Then it installs the three add-ons and makes their maps. That takes about a minute the first time.

To set up without add-ons, or with some of them:

```sh
npx github:adhamhaithameid/repodeck init --addons none
npx github:adhamhaithameid/repodeck init --addons graphify,floorplan
```

## The visual way: look first

```sh
npx github:adhamhaithameid/repodeck
```

Open `http://localhost:4321/manager/`. A repository without a page shows the demo, which is read only. Choose the add-ons and select **Start the page**. Your page starts from your own repository, and nothing of the demo is copied.

## What it creates

| File | Purpose |
|---|---|
| `repodeck.config.json` | Everything on your page |
| `.github/workflows/repodeck.yml` | Publishes to GitHub Pages |
| `.mcp.json` | Connects AI clients. An existing file gets one more entry |
| `.gitignore` | Skips build output. New lines go at the end |

It never replaces a file. If the repository already has a GitHub Pages site, it does not add the workflow, because one repository can have only one site. See [Add the page to a site you already have](hosting.md#add-the-page-to-a-site-you-already-have).

## Publish

1. Commit the new files and push them.
2. In the repository, open **Settings > Pages**.
3. Set **Source** to **GitHub Actions**.
4. Open **Actions**, select **Repodeck** and select **Run workflow**.

Your page is at `https://<owner>.github.io/<repository>/`. After this, each push updates it.

Next: [Edit your page](editing.md).

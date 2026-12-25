# Hosting

## GitHub Pages

`repodeck init` creates the workflow. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.

The workflow has two jobs. The first runs the add-ons and can only read the repository. The second builds and publishes the page.

### Add the page to a site you already have

One repository has one Pages site, so `init` does not add its workflow when it finds one. Build the page into a folder of that site instead:

```sh
npx --yes github:adhamhaithameid/repodeck addons sync --published
npx --yes github:adhamhaithameid/repodeck build --out site/links
```

Change `site` to the folder that you publish. The page is then at `/links/`.

- If a workflow publishes your site, add the two commands before its upload step. The first one needs [uv](https://docs.astral.sh/uv/).
- If Pages publishes a branch folder such as `docs`, run the commands on your computer and commit the result.

## Any static host

`repodeck build` writes plain files to `dist`. Upload them to Netlify, Cloudflare Pages, an S3 bucket or any web server.

## Your own server

`serve` reads the config on each visit, so a new version of the file shows at once. It only shows the page. Nobody can change anything through it.

```sh
repodeck serve --host 0.0.0.0 --port 4321
```

Put a reverse proxy with HTTPS in front of it, such as Caddy or nginx. To update the page, pull the repository. The server does not run add-ons. Run `repodeck addons sync` from cron, if you want them.

### Docker

```sh
docker build -t repodeck https://github.com/adhamhaithameid/repodeck.git
docker run -p 4321:4321 -v "$PWD:/site:ro" repodeck
```

The folder that you mount must contain `repodeck.config.json`.

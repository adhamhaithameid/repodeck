# Edit your page

The page is one file in your repository, `repodeck.config.json`. The published page has no login and no admin area. Whoever can change the file can change the page.

| Way | Good for |
|---|---|
| [The manager](#in-the-manager) | Design, with a live preview |
| [GitHub](#on-github) | A quick fix, from any device |
| [A pull request](#suggest-a-change) | People who cannot write to the repository |
| [An AI client](ai-clients.md) | Many changes, translations |
| [A text editor](#in-a-text-editor) | Exact control |

## In the manager

```sh
npx github:adhamhaithameid/repodeck
```

1. Open `http://localhost:4321/manager/`.
2. Change cards, background, theme, languages and add-ons. Select a card in the preview to edit it.
3. Select **Save**. This writes the file on your computer.
4. Commit and push. The page updates in a few minutes.

The manager runs only on your computer. It is never published.

## On GitHub

1. Select **Edit on GitHub** at the bottom of the page.
2. Change the text, the links or the order of the cards.
3. Select **Commit changes**.

The link comes from `site.editUrl` in the config. Delete that line to remove the link.

## Suggest a change

People without write access use the same link. GitHub makes a copy for them and opens a pull request. You read it and merge it. An issue works too, for people who do not want to edit a file.

Protect the default branch, if you want a review of every change.

## In a text editor

The first line of the file points to a schema, so VS Code completes names and shows errors. Check the file before you push:

```sh
npx github:adhamhaithameid/repodeck check
```

A build with a wrong config stops with the name of the setting, and the old page stays online.

## Add a picture or a file

Put it in the `assets` folder beside the config, and use a path such as `assets/cv.pdf`. The manager does this when you upload a file.

## Two edits at the same time

The manager and the AI tools refuse to save over a newer version of the file. Between people, Git shows the conflict.

## Start again

Delete `repodeck.config.json` and run `init` again. It reads your repository from the beginning.

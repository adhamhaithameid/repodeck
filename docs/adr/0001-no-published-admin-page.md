# The published page has no admin page

A deck has no login, no password and no editor. To change it, someone changes `repodeck.config.json`: in the manager on their computer, on GitHub, by a pull request, or through an AI client. GitHub already decides who may write, keeps the history and has a review step, so a second login adds risk and no new ability.

## Considered Options

- **An editor at `/admin` that commits with a GitHub token.** We built this and dropped it. A static site cannot keep a secret, so a password meant that a locked copy of the token was public, and anyone could guess passwords on it without a limit.
- **A password on the self-hosted server.** Dropped with it, so that the page works the same way everywhere.

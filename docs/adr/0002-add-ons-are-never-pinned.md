# Add-ons always use the newest version

Repodeck does not ship, fork or pin its add-ons. It downloads the newest release from the original project, updates it on every sync, and shows a reminder when an update waits. The maintainer wants fresh maps without work for each project, and accepts that new code from other people runs without a review.

## Consequences

- Add-ons run in their own workflow job, which can read the repository and cannot publish. The job that publishes never runs them.
- An add-on can break in any week. The page must build without it, and it leaves out the cards of missing maps.
- `autoUpdate: false` holds a version on one computer. A GitHub workflow starts empty, so it always gets the newest version.

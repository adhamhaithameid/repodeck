# Repodeck

Repodeck gives one repository one page with all of its links, and optional maps of its code.

## Language

**Deck**:
The published page of links for one repository. In the docs for users, "your page" is fine.
_Avoid_: Dashboard, cockpit, hub, portfolio, hangar

**Project**:
The one repository that a **Deck** describes. It holds the **Config**.
_Avoid_: Workspace, site

**Config**:
The file `repodeck.config.json`. It is the only source of the **Deck**.
_Avoid_: Settings, database

**Card**:
One link on the **Deck**, with its text, size and **Buttons**.
_Avoid_: Tile, item, widget

**Button**:
An action on a **Card**: visit, share, download, copy or custom.
_Avoid_: Action, CTA

**Section**:
A named group of **Cards**.
_Avoid_: Category, folder

**Manager**:
The editor that runs on the computer of the user. It is never published.
_Avoid_: Admin, admin page, dashboard, editor

**Demo**:
The read-only **Deck** of the maintainer. A **Project** sees it until it has its own **Config**, and nothing is copied from it.
_Avoid_: Template, example, starter

**Add-on**:
Separate software that reads the code of the **Project** and makes a **Map**. Examples are Floorplan, Graphify and Codebase index.
_Avoid_: Tool, developer tool, plugin

**Map**:
The page that an **Add-on** makes. It is on the **Deck** only when `publish` is on.
_Avoid_: Viewer, output, graph, report

**Tool**:
An action that an AI client calls over MCP, such as `add_cards`. Never an **Add-on**.
_Avoid_: Command, function

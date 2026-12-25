# Security

To report a problem, use **Security > Report a vulnerability** in the GitHub repository.

## The published page

The page is plain files. It has no login, no token and no way to write, so there is no secret to steal. Who can change it is the same question as who can write to your repository.

Script links such as `javascript:` are refused, and text from the config cannot become HTML. Still, read a pull request before you merge it, because a changed link looks harmless.

## The manager on your computer

The manager can install and run add-ons, so it only listens on this computer. It refuses requests from other websites and other host names. Maps open in a sandbox, away from the manager.

## Add-ons

- Each add-on is a separate project with its own code. Automatic updates run new releases without a review. Turn `autoUpdate` off to hold a version on your computer. The GitHub workflow starts empty, so it always installs the newest version.
- In the GitHub workflow, add-ons run in a job that can read the repository and cannot publish. Their maps are then part of your page, so a harmful release could still change what a map shows. On a static host, maps have no sandbox.
- Your own add-ons run the commands in your config. Read the config of a project from someone else before you run it.

## Published maps

Maps show names and structure from your code. `init` publishes them only when GitHub says that the repository is public. The public copy has no hidden files or caches, and the full path of your project folder becomes its name. It does not remove other private words.

## Setup

For a repository on GitHub, `init` asks GitHub for its public description. For a public repository with a `package.json`, it also asks npm if the package exists. It sends nothing else.

---
name: claude-manners-contribute
description: Use only when the user says "suggest this to claude-manners", reports a bug or an idea for claude-manners, or asks to contribute a change to it. Never offer it on your own.
---

# Contribute to claude-manners

You help the person send an idea, a bug report or a finished change to the public repo `margarian-labs/claude-manners`. Run this only when they ask. Never offer it by yourself, and keep no record of what was offered. Send nothing without the person's yes, and never include secrets.

## Before you start

1. Find the person's clone of the repo (call it `<clone>`): `node ~/.claude/claude-manners/sync/sync.mjs status --json` prints `repo.path`, `repo.tag` and `repo.commit` (the version). If there is no `repo.path`, tell them to follow START.md and stop.
2. Run `git --version`. If Git is missing, tell them to install it from https://git-scm.com and stop. GitHub CLI is not needed.
3. Ask which kind (one AskUserQuestion), unless it is clear: an idea, a bug, or a finished change.

## Ways to send

- GitHub CLI: usable when `gh --version` works and `gh auth status` says logged in.
- The script: `node ~/.claude/skills/claude-manners-contribute/scripts/github.mjs <command>`. It uses Git's saved GitHub sign-in and sends the body file byte for byte. Commands: `check` (exit 0, prints `{"login":"...","push":true|false}`), `issue --title "<t>" --body-file <file>` (prints the issue URL), `pr --head <branch> --title "<t>" --body-file <file>` (prints the PR URL, base main). Exit 3: Git has no GitHub sign-in. Exit 1: GitHub refused (message on stderr). Exit 2: bad arguments.
- A connected GitHub MCP server tool that creates issues (owner `margarian-labs`, repo `claude-manners`).

Use the first one that is available: GitHub CLI, then the script, then MCP. If it fails when sending, try the next. If none works, tell the person to run `git credential-manager github login` once (it signs Git in to GitHub; Git for Windows includes it), then try again. Never open a browser for them.

## Idea or bug: a plain issue

1. Draft a title and a body in plain words. Idea: what and why. Bug: steps to reproduce, expected, actual, and the version from `repo.tag` and `repo.commit`.
2. Show the draft. Ask one yes.
3. Write the body to a temp file (`mktemp`). Send it: `gh issue create -R margarian-labs/claude-manners -t "<title>" -F <file>`, or the script's `issue`, or the MCP issue tool. Do not pass `-l`.
4. Give the person the issue link. Delete the temp file.

## A finished change: branch and pull request

This is the owner's path. Use it only when `check` (or `gh api repos/margarian-labs/claude-manners --jq .permissions.push`) says `push` is true. Anyone else sends the idea as an issue and describes the change in words.

1. Make a separate worktree. The clone that sync uses is never changed:

```
git -C "<clone>" fetch origin
git -C "<clone>" worktree add "<clone>-<slug>" -b <slug> origin/main
```

   `<slug>` is short, lowercase, letters, digits and hyphens. Do all the work inside that worktree (`<wt>`).
2. Make the change in `<wt>`. Remove anything personal: names, paths with a user name, emails, keys, tokens, private project names. When unsure, ask.
3. Add an entry for the new version in `CHANGES.md`: one line per user-visible change, in plain words; a "Settings:" sub-list for settings changes.
4. Run `node --test tests/unit/*.test.mjs` in `<wt>` and fix what fails.
5. Show the person the full diff (`git diff origin/main` in `<wt>`). Ask one yes.
6. Commit with a plain message, `git push origin <slug>`, and open the PR with `gh pr create --repo margarian-labs/claude-manners --base main --head <slug> --title "<title>" --body-file <file>` or the script's `pr --head <slug> --title "<title>" --body-file <file>`. The body has two sections: "In plain words" and "For the review".
7. Remove the worktree: `git -C "<clone>" worktree remove --force "<wt>"`.

## Never

- Fork the repo.
- Push to the clone's main branch or change the clone itself.
- Send anything without the person's yes.
- Include secrets, tokens, keys or personal data.
- Run `git credential fill` yourself, or print, copy or pass the GitHub token. Only the script reads it.

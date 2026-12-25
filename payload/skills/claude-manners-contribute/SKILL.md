---
name: claude-manners-contribute
description: Use only when the user says "suggest this to claude-manners", reports a bug or an idea for claude-manners, or asks to contribute a change to it. Never offer it on your own.
---

# Contribute to claude-manners

You help the person send an idea, a bug report or a fix to the public repo `margarian-labs/claude-manners`. They never fork it: a fix goes in a suggestion issue, a bot in the repo turns it into a pull request, and the owner reviews and merges it. Run this only when they ask. Never offer it by yourself, and keep no record of what was offered. Send nothing without the person's yes, and never include secrets.

## Before you start

1. Find the person's clone of the repo (call it `<clone>`): `node ~/.claude/claude-manners/sync/sync.mjs status --json` prints `repo.path`, `repo.tag` and `repo.commit` (the version). If there is no `repo.path`, tell them to follow START.md and stop.
2. Run `git --version`. If Git is missing, tell them to install it from https://git-scm.com and stop. GitHub CLI is not needed.
3. Ask one AskUserQuestion: just report it (an idea or a bug, as a plain issue), also send a fix (a change to the repo that becomes a pull request), or change a suggestion they already sent. Ask every time, even when the person already changed files.

## Ways to send

- GitHub CLI: usable when `gh --version` works and `gh auth status` says logged in.
- The script: `node ~/.claude/skills/claude-manners-contribute/scripts/github.mjs <command>`. It uses Git's saved GitHub sign-in and sends the body file byte for byte. Commands: `check` (exit 0, prints `{"login":"...","push":true|false}`), `issue --title "<t>" --body-file <file>` (prints the issue URL), `pr --head <branch> --title "<t>" --body-file <file>` (prints the PR URL, base main). Exit 3: Git has no GitHub sign-in. Exit 1: GitHub refused (message on stderr). Exit 2: bad arguments.
- A connected GitHub MCP server tool that creates issues (owner `margarian-labs`, repo `claude-manners`).

Use the first one that is available: GitHub CLI, then the script, then MCP. For a suggestion issue use MCP only if both others fail: the whole body is retyped through you, and the bot refuses a damaged diff. If it fails when sending, try the next. If none works, tell the person to run `git credential-manager github login` once (it signs Git in to GitHub; Git for Windows includes it), then try again. Never open a browser for them.

## Idea or bug: a plain issue

1. Draft a title and a body in plain words. Idea: what and why. Bug: steps to reproduce, expected, actual, and the version from `repo.tag` and `repo.commit`.
2. Show the draft. Ask one yes.
3. Write the body to a temp file (`mktemp`). Send it: `gh issue create -R margarian-labs/claude-manners -t "<title>" -F <file>`, or the script's `issue`, or the MCP issue tool. Do not pass `-l`.
4. Give the person the issue link. Delete the temp file.

## A fix: worktree, checks, then a pull request

1. Make a separate worktree. The clone that sync uses is never changed:

```
git -C "<clone>" fetch origin
git -C "<clone>" worktree add "<clone>-suggest-<slug>" -b suggest/<slug> origin/main
```

   `<slug>` is short, lowercase, letters, digits and hyphens. Do all the work inside that worktree (`<wt>`).
2. Make the change in `<wt>`. To change a part the person has, find the repo file behind the installed one in the part's `catalog/<id>.json` (`files`: `src` is the repo path, `dest` the installed path) and put back any placeholder or default the install filled in. Remove anything personal: names, paths with a user name, emails, keys, tokens, private project names. When unsure, ask.
3. Run the checks in `<wt>` and fix what fails: `node owner/check.mjs --fix-site`, `node --test tests/unit/*.test.mjs`, `node owner/privacy-scan.mjs --all`.
4. Check who sends it, with the way you will use: `gh api repos/margarian-labs/claude-manners --jq .permissions.push`, or the script's `check` (the `push` field). With MCP only, or if you cannot tell, treat the person as not the owner.
5. `push` is true (the owner): add an entry for the new version in `CHANGES.md` (one line per user-visible change, in plain words; a "Settings:" sub-list for settings changes). Show the full diff (`git diff origin/main` in `<wt>`) and ask one yes. Commit with a plain message, `git push origin suggest/<slug>`, and open the PR with `gh pr create --repo margarian-labs/claude-manners --base main --head suggest/<slug> --title "<title>" --body-file <file>` or the script's `pr --head suggest/<slug> --title "<title>" --body-file <file>`. The body has two sections: "In plain words" and "For the review".
6. Anyone else: send a suggestion issue (below). Do not edit `CHANGES.md`: the owner writes it at release.
7. Remove the worktree and its branch: `git -C "<clone>" worktree remove --force "<wt>"`, then `git -C "<clone>" branch -D suggest/<slug>`.

## The suggestion issue

Title: `Suggestion: <short title>`. Body, exactly this shape:

````
<!-- claude-manners-suggestion v1 -->
## What changes
<plain words>

## Why
<plain words, the person's reason in their own words>

<!-- claude-manners-diff:start -->
~~~~~diff
<unified diff>
~~~~~
<!-- claude-manners-diff:end -->
````

Rules for the diff:
- In `<wt>`, run `git add -A`, then take `git diff --cached origin/main -- . ':!docs/index.html' ':!docs/details.html'`.
- Only these paths may appear: `payload/**`, `catalog/*.json`, `owner/site/story.json`. Check with the same command plus `--name-only`. If anything else changed, undo it first; if the fix needs another file, send it as a plain issue that describes the change.
- Text files only. Never `docs/index.html` or `docs/details.html`: the bot rebuilds them.
- If a line of the diff starts with `~~~~~`, tell the person and stop.

Build the body in a temp file: write the text parts with a heredoc and append the diff with `>>`, so the diff never passes through you retyped. The whole body must be at most 60,000 characters (`wc -m <file>`); if it is longer, ask the person to split the change.

Show the person the issue text and the full diff. Ask one yes. Send it: `gh issue create -R margarian-labs/claude-manners -t "Suggestion: <title>" -F <file>`, or the script's `issue --title "Suggestion: <title>" --body-file <file>`, or the MCP issue tool as the last resort. Tell the person the bot opens the pull request within a minute, it names them as the author, and the owner reviews it before anything is merged. One open suggestion per person at a time: the bot refuses a second one until the first is merged or closed. Give them the issue link and delete the temp file.

## Change a suggestion they sent

Editing the issue updates its pull request: new code, title and description. This works only while the bot's pull request is open. If the bot refused the suggestion and there is no pull request, send a new issue.

1. Get the issue number `<n>` and check that its pull request (branch `suggest/issue-<n>`) is still open. Make the worktree from the suggestion, not from main: `git -C "<clone>" fetch origin`, then `git -C "<clone>" worktree add "<clone>-suggest-<slug>" -b suggest/<slug> origin/suggest/issue-<n>`.
2. Make the change and run the checks as for a new fix.
3. Build the full body again, with the whole diff and not only the new part. Follow the rules for the diff above, but take it against `$(git merge-base origin/main HEAD)` instead of `origin/main`.
4. Show the person the new text and the full diff. Ask one yes. Send it: `gh issue edit <n> -R margarian-labs/claude-manners -t "Suggestion: <title>" -F <file>`, or an MCP tool that updates issues. With neither, give them the file so they can paste it into the issue on GitHub.
5. Tell them the bot updates the pull request within a minute, or says on the issue why it could not. Remove the worktree and its branch.

## Never

- Fork the repo.
- Push to the clone's main branch or change the clone itself.
- Send anything without the person's yes.
- Include secrets, tokens, keys or personal data.
- Run `git credential fill` yourself, or print, copy or pass the GitHub token. Only the script reads it.

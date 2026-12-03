---
name: claude-manners-contribute
description: Use when the user says "suggest this to claude-manners", reports a bug or an idea for claude-manners, or accepts the offer to send a setup change there.
---

# Contribute to claude-manners

You help the person send a change, an idea or a bug report to the public repo `margarian-labs/claude-manners`. They never fork it. A suggestion is a GitHub issue; a bot in the repo turns it into a pull request, and the owner reviews it. Send nothing without the person's yes, and never include secrets.

## Before you start

1. Find the sync tool the way the claude-manners-sync skill does (its section "The tool"):

```
SYNC="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/tools/claude-manners/sync/sync.mjs"
[ -f "$SYNC" ] || { unset CLAUDE_CONFIG_DIR; SYNC="$HOME/.claude/tools/claude-manners/sync/sync.mjs"; }
node "$SYNC" status --json
```

   `repo.path` is the person's clone (call it `<clone>`), `repo.tag` and `repo.commit` are the version, `held` lists installed files the person edited. If there is no `repo.path`, tell them to follow START.md and stop.
2. Run `git --version`. If Git is missing, tell them to install it from https://git-scm.com and stop. GitHub CLI is not needed: see "Ways to send".
3. Ask which kind of suggestion (one AskUserQuestion), unless it is already clear: a change to a part they have, a new part they built, an idea, or a bug.

## Ways to send

Resolve the config folder the same way as above:

```
CM="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
[ -f "$CM/tools/claude-manners/sync/sync.mjs" ] || CM="$HOME/.claude"
```

The three ways:
- GitHub CLI: usable when `gh --version` works and `gh auth status` says logged in.
- The script: `node "$CM/skills/claude-manners-contribute/scripts/github.mjs" <command>`. It uses Git's saved GitHub sign-in and sends the body file byte for byte. Commands: `check` (exit 0, prints `{"login":"...","push":true|false}`), `issue --title "<t>" --body-file <file>` (prints the issue URL), `pr --head suggest/<slug> --title "<t>" --body-file <file>` (prints the PR URL, base main). Exit 3: Git has no GitHub sign-in. Exit 1: GitHub refused (message on stderr). Exit 2: bad arguments.
- A connected GitHub MCP server tool that creates issues (owner `margarian-labs`, repo `claude-manners`).

Order:
- Idea or bug (no diff): GitHub CLI, then MCP, then the script.
- Suggestion with a diff, and the owner's pull request: GitHub CLI, then the script, then MCP only if both fail (the whole body is retyped through you, and the repo bot refuses a damaged diff).

Use the first one that is available. If it fails when sending, try the next. If none works, tell the person to run `git credential-manager github login` once (it signs Git in to GitHub; Git for Windows includes it), then try again. Never open a browser for them.

## Idea or bug

1. Draft a title and a body in plain words. Idea: what and why. Bug: steps to reproduce, expected, actual, and the version from `repo.tag` and `repo.commit`.
2. Show the draft. Ask one yes.
3. Write the body to a temp file (`mktemp`). Send it with the first way that works (see "Ways to send"): `gh issue create -R margarian-labs/claude-manners -t "<title>" -F <file>`, the MCP issue tool, or the script's `issue`. Do not pass `-l`: the repo adds labels.
4. Give the person the issue link. Delete the temp file.

## Edit of a part, or a new part

1. Fetch and make a separate worktree. The clone that sync uses is never changed:

```
git -C "<clone>" fetch origin
git -C "<clone>" worktree add "<clone>-suggest-<slug>" -b suggest/<slug> origin/main
```

   `<slug>` is short, lowercase, letters, digits and hyphens. Do all the work below inside that worktree (`<wt>`).
2. Edit of an existing part: find the repo file behind the installed one (the part's `catalog/<id>.json`, `files`: `src` is the repo path, `dest` is the path under the config folder; a rule in `rules` installs from `payload/rules/<name>.md` to `rules/<name>.md`; a settings change goes into the part's file under `payload/settings/fragments/`). Copy the person's version over the repo file. If the part has `values`, or the file is a rule or another rendered file, put the placeholders and defaults back so no personal value stays: the `{{key}}` text, the default for a frontmatter value, `const KEY = <default>;` lines in hooks. The `values` list in the catalog entry has every key and its default.
   New part: put the files under `payload/` and write `catalog/<id>.json` following `catalog/SCHEMA.md`. Level is `optional` unless the person says otherwise, quality is `untested`, and `risk` says honestly what runs and whether it uses the network.
3. Remove anything personal: names, paths with their user name, emails, keys, tokens, lines that only fit their machine, private project names. When unsure, ask the person.
4. Make the proposal card: `node owner/new-proposal.mjs <slug> --part <id>` (for a new part `--part new:<id>`). Fill in What changes, Why, How it affects the agent and Undo in plain words. Put the person's reason in their own words.
5. Run the checks in `<wt>` until all pass, and fix what fails:
   - `node owner/estimate-tokens.mjs <id> --write`
   - `node owner/check.mjs --fix-site`
   - `node --test tests/unit/*.test.mjs`
   - `node owner/privacy-scan.mjs --all`
6. Show the person the full diff and, for the issue route, the issue text. Get the diff with `git add -A` and then `git diff --cached origin/main -- . ':!docs/index.html'` in `<wt>`. Ask one yes.
7. Send it. Check first, with the way you will use: `gh api repos/margarian-labs/claude-manners --jq .permissions.push`, or the script's `check` (the `push` field). With MCP only, or if you cannot tell, treat the person as not the owner.
   - `true` (the owner): commit with a plain message (no session links), then `git push origin suggest/<slug>` and open the PR with `gh pr create --repo margarian-labs/claude-manners --base main --head suggest/<slug> --title "<title>" --body-file <file>` or the script's `pr --head suggest/<slug> --title "<title>" --body-file <file>`. The body has two sections: "In plain words" and "For the review".
   - Anything else (everyone else): file a suggestion issue, below.
8. Afterwards record "sent" (see Offer notes) for the files the person changed. Remove the worktree with `git -C "<clone>" worktree remove --force "<wt>"`. For the issue route also delete the branch: `git -C "<clone>" branch -D suggest/<slug>`.

## The suggestion issue

Title: `Suggestion: <short title>`. Body, exactly this shape:

````
<!-- claude-manners-suggestion v1 -->
## What changes
<plain words>

## Why
<plain words>

<!-- claude-manners-diff:start -->
~~~~~diff
<unified diff>
~~~~~
<!-- claude-manners-diff:end -->
````

Rules for the diff:
- It is the output of `git diff --cached origin/main -- . ':!docs/index.html'` in `<wt>` after `git add -A`.
- Only these paths may appear: `payload/**`, `catalog/*.json`, `proposals/*.md`, `owner/site/story.json`. Check with `git diff --cached --name-only origin/main -- . ':!docs/index.html'`. If anything else changed, undo it first.
- Text files only. Never `docs/index.html`: the bot regenerates it.
- If a line of the diff starts with `~~~~~`, tell the person and stop.

Build the body in a temp file: write the text parts with a heredoc and append the diff with `>>`, so the diff never passes through you retyped. The whole body must be at most 60,000 characters (`wc -m <file>`). If it is longer, ask the person to split the change into smaller suggestions.

Then send it in the order for diffs (see "Ways to send"): `gh issue create -R margarian-labs/claude-manners -t "Suggestion: <title>" -F <file>`, or the script's `issue --title "Suggestion: <title>" --body-file <file>`, or the MCP issue tool as the last resort. Tell the person the bot opens the pull request within a minute and the owner reviews it. Give them the issue link.

## Offer notes

`contribute-seen.json` remembers what the person already decided. Its path is `<config>/state/claude-manners/contribute-seen.json`, where `<config>` is `${CLAUDE_CONFIG_DIR:-$HOME/.claude}`. Format:

```
{ "<dest>": { "hash": "<sha256 hex of the file bytes>", "answer": "sent" | "no", "at": "<ISO time>" } }
```

- `<dest>` is the file's path under the config folder, for example `rules/claude-manners--workflow.md`. Hash the installed file with `sha256sum`.
- Create the file and folder if missing. Keep every other entry.
- After you file a suggestion write `"sent"` for each changed file. When the person says no to an offer, write `"no"` the same way.
- Before you offer a change, read this file: when the file's current hash equals the stored one, do not offer again.

## Never

- Fork the repo.
- Push to the clone's main branch or change the clone itself.
- Send anything without the person's yes.
- Include secrets, tokens, keys or personal data.
- Run `git credential fill` yourself, or print, copy or pass the GitHub token. Only the script reads it.

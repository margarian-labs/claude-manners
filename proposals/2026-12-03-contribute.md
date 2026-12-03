---
id: 2026-12-03-contribute
title: Contribute - send setup changes, ideas and bugs to claude-manners without forking
kind: add
level: recommended
part: contribute
touches:
  - skills/claude-manners-contribute/SKILL.md
  - rules/claude-manners--contribute.md
tokens_always_on: "+196"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only, plus gh commands that create an issue or pull request on GitHub (network) only after your yes.
undo: Roll back this version, or delete skills/claude-manners-contribute and rules/claude-manners--contribute.md.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- New skill `claude-manners-contribute`: say "suggest this to claude-manners" and Claude prepares your change in a separate worktree, removes personal values, runs the repo checks, shows you the full diff and files a suggestion issue after your yes.
- New one-line rule: after a task that changed your Claude Code setup, Claude offers once to send the change as a suggestion.
- The same skill files ideas and bug reports as plain GitHub issues.

## Why

Anyone with a GitHub account can improve claude-manners without forking it. A bot in the repo turns the suggestion issue into a pull request and the owner reviews it. Good changes people make to their own setup now have a short way back to the shared repo.

## How it affects the agent

The rule and the skill description load in every session: about 200 tokens. After a setup change Claude asks one short question. The skill loads only when you use it, and Claude sends nothing without your yes. It needs a GitHub account and Git signed in to GitHub; GitHub CLI or a GitHub MCP server is used when present.

## Undo

Roll back this version, or delete `skills/claude-manners-contribute` and `rules/claude-manners--contribute.md`.

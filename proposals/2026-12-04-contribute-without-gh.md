---
id: 2026-12-04-contribute-without-gh
title: Contribute - works without GitHub CLI
kind: change
level: recommended
part: contribute
touches:
  - skills/claude-manners-contribute/SKILL.md
  - skills/claude-manners-contribute/scripts/github.mjs
tokens_always_on: "+0"
tokens_how: estimated chars/2.6
quality: tried
risk: A Node script runs the git credential command to read Git's saved GitHub sign-in and contacts GitHub (network) to file an issue or pull request, only after your yes; GitHub CLI or a GitHub MCP server does it instead when present.
undo: Roll back this run (rollback --last), or restore skills/claude-manners-contribute/ from the previous version.
needs: [cmd:node]
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

Suggesting a change to claude-manners no longer needs GitHub CLI. Claude files the issue, or for the owner the pull request, with the first way that works:

- Ideas and bug reports: GitHub CLI, then a GitHub MCP server, then Git's saved GitHub sign-in.
- Suggestions with a diff: GitHub CLI, then Git's sign-in, then a GitHub MCP server.

The Git route uses a small script, `scripts/github.mjs`, in the skill folder. It asks Git for its saved GitHub sign-in with every prompt off, sends it only to api.github.com, never prints or saves it, and never changes your saved sign-in. If Git is not signed in to GitHub, Claude asks you to run `git credential-manager github login` once.

## Why

Not everyone has GitHub CLI. Some people use a GitHub MCP server, others only Git. Now a GitHub account and Git are enough.

## How it affects the agent

Nothing changes in your sessions: the rule and the skill description stay the same, and the skill still loads only when you suggest something. When you do, Claude checks which way works and uses it. A suggestion with a diff prefers Git's sign-in over MCP, because Git sends the file byte for byte while MCP would make Claude retype it.

## Undo

Roll back this run (`rollback --last`), or restore `skills/claude-manners-contribute/` from the previous version.

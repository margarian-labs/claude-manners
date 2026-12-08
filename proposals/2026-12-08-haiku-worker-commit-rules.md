---
id: 2026-12-08-haiku-worker-commit-rules
title: Haiku worker - no session links in commits, test runs allowed
kind: change
level: recommended
part: agents
touches:
  - agents/haiku-worker.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; an agent file loaded when a Haiku worker starts. No code runs, no network.
undo: Roll back this version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- A Haiku worker commits or merges only when its brief says so, with the message the brief gives, and never adds a `Claude-Session` line or session link to a commit.
- The rule against starting an interpreter without a script now says that `node --test`, `npm test` and `node <file>` are fine.

## Why

The Haiku worker loads no CLAUDE.md, so it did not know your rule against session links. In a live test it added a `Claude-Session` link to two merge commits, and it refused to run `node --test`, taking it for a bare interpreter.

## How it affects the agent

Only Haiku workers change. Their commits match your git rule, and they run test commands instead of stopping.

## Undo

Roll back this version.

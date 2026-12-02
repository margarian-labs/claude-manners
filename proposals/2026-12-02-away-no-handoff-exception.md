---
id: 2026-12-02-away-no-handoff-exception
title: Away mode - no exception for the handoff question
kind: change
level: recommended
part: away-mode
touches:
  - hooks/away-guard.js
  - hooks/tests/away-hook-test.js
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: The away guard runs before each tool call while away mode is on, as before; no network.
undo: Roll back this run (rollback --last), or restore hooks/away-guard.js from the previous version.
needs: [cmd:node]
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

Away mode no longer lets the question "Which session gets the handoff?" through. Only the removed handoff prompt asked it.

## Why

The handoff prompt is gone (card "Handoff - no more ... question"), so the exception has nothing left to serve.

## How it affects the agent

No change in practice: a handoff question while you are away now counts like any other question.

## Undo

Roll back this run (`rollback --last`).

---
id: 2026-12-03-opus-effort-high
title: Models - Opus runs at effort high
kind: change
level: recommended
part: models
touches:
  - /modelSettings/claude-opus-5-5/effortLevel
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: untested
risk: Settings only - one effort value in settings.json; no code runs, no network.
undo: Roll back this version, or set modelSettings.claude-opus-5-5.effortLevel back to xhigh in settings.json.
needs: []
after: []
settings:
  - /modelSettings/claude-opus-5-5/effortLevel
runs_code: false
ask_alone: false
---

## What changes

The main session on Opus 5.5 runs at effort `high` instead of `xhigh`. Fable and Sonnet stay at `high`.

## Why

Opus at `high` is enough to orchestrate: it decides, writes briefs and checks results, while the planner and the second opinion run on Opus at `xhigh`. This card belongs with the two other model cards of this release (sub-agents and planner): accept all three together.

## How it affects the agent

Every new session starts on Opus at effort `high`, so each turn spends fewer thinking tokens. Sync asks before it changes a value you already have: take the new one to get `high`.

## Undo

Roll back this version, or set `modelSettings.claude-opus-5-5.effortLevel` back to `xhigh` in `settings.json`.

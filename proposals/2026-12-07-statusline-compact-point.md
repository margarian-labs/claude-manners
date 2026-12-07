---
id: 2026-12-07-statusline-compact-point
title: Status line - shows the auto-compact point instead of the full context window
kind: change
level: recommended
part: status-line
touches:
  - statusline.sh
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Changes the status line script, which runs under every prompt; it now also reads settings.json. No network.
undo: Roll back this version; the earlier status line comes back.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

When `settings.json` sets `autoCompactWindow` below the model's context window (and auto-compact is not switched off), the status line shows that point instead of the full window, for example `254.7k / 600.0k` instead of `254.7k / 1.0M`. The color of the used number follows the same limit. Without that setting nothing changes.

## Why

With the Compaction part the conversation compacts at 600k, not at 1M, so `/ 1.0M` made the session look half as full as it really was.

## How it affects the agent

Nothing changes for the agent. The status line reads one more small file under every prompt. No tokens.

## Undo

Roll back this version; the earlier status line comes back.

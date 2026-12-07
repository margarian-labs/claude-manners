---
id: 2026-12-07-no-handoff-suggestions
title: Workflow rules - Claude never suggests a handoff or a fresh session on its own
kind: change
level: recommended
part: workflow
touches:
  - rules/claude-manners--workflow.md
tokens_always_on: "+60"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only; one rule line loaded in every session. No code runs, no network.
undo: Roll back this version, or delete the "Never suggest a handoff" line in rules/claude-manners--workflow.md.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

One new line in the workflow rules: Claude never suggests a handoff or moving to a fresh session on its own, whatever the context or transcript size or the number of compactions. It writes a handoff only when you ask.

## Why

The handoff question hook is already gone (2026-12-02), but Claude could still suggest a handoff or a fresh session by itself when a session grows. Now it does not, however big the session gets.

## How it affects the agent

Claude keeps working in the same session and leaves the choice to compact, hand off or start fresh to you. About 60 more tokens in every session.

## Undo

Roll back this version, or delete that line from `rules/claude-manners--workflow.md`.

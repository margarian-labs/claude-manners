---
id: 2026-12-07-orchestration-names
title: Orchestration - main named Orchestrator, lanes named Lane n
kind: change
level: optional
part: orchestration
touches:
  - skills/orchestration/SKILL.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; the skill loads when used. No code runs, no network.
undo: Roll back this version; the earlier skill comes back.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- On yes, the main session first writes `main-session` in the job folder (its session id, the job title and its workspace key). The session-namer then names it `<KEY> Orchestrator <job title>` and keeps that name.
- The /rename line for each lane becomes `/rename <KEY> Lane <n> <topic>`, so lanes read like the other session names.

## Why

You should see at a glance which session runs the job and which sessions are its lanes.

## How it affects the agent

The main session writes one more small file when a job starts. The skill grows by about 190 tokens when it loads.

## Undo

Roll back this version; the earlier skill comes back.

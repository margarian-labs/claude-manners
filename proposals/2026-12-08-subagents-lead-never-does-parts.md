---
id: 2026-12-08-subagents-lead-never-does-parts
title: Sub-agents - the main orchestrator never does a part, no session links in worker commits
kind: change
level: recommended
part: subagents
touches:
  - rules/claude-manners--subagents.md
  - skills/delegation/SKILL.md
tokens_always_on: "+18"
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; a rule in every session and a skill loaded before sub-agents start. No code runs, no network.
undo: Roll back this version.
needs: []
after: [2026-12-08-subagents-cheaper-workers]
settings: []
runs_code: false
ask_alone: false
---

## What changes

- "Do a part yourself only when it is faster than briefing it" no longer applies to the main orchestrator of a big task.
- Worker briefs now restate that a commit never gets a `Claude-Session` line or session link.

## Why

In the live test a Haiku worker added a session link to two merge commits, and the main session redid the merge itself because that looked faster.

## How it affects the agent

Workers' commits follow your git rule. On a big task the main session always sends a failed part back to a worker.

## Undo

Roll back this version.

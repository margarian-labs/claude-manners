---
id: 2026-12-08-subagents-retired
title: Sub-agents and model roles - merged into Orchestration
kind: remove
level: recommended
part: subagents
touches:
  - rules/claude-manners--subagents.md
  - skills/delegation/
tokens_always_on: "-1067"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the old rule file and the old delegation skill folder from your config folder, after a backup; no code runs, no network.
undo: Roll back this run (rollback --last); the files come back from the backup.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The old rule file (`rules/claude-manners--subagents.md`) and the delegation skill folder (`skills/delegation/`) are removed. Their content now lives in the Orchestration rule and skill. Accept this card together with "Orchestration - four parts become one" and the other two removal cards.

## Why

Orchestration now holds the roles, briefs and model rules in one place. Keeping both would load the same rules twice.

## How it affects the agent

Until you accept the Orchestration card, the agent has no rule for sub-agents and model roles. With all four cards accepted it works as before, from the new rule. If you edited a file in the old folder, sync asks whether to keep it.

## Undo

Roll back this run (`rollback --last`); the files come back from the backup.

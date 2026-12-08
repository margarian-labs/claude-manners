---
id: 2026-12-08-orchestration-one-part
title: Orchestration - four parts become one
kind: add
level: recommended
part: orchestration
touches:
  - rules/claude-manners--orchestration.md
  - skills/orchestration/SKILL.md
  - agents/sub-orchestrator.md
  - agents/sonnet-worker.md
  - agents/haiku-worker.md
  - agents/planner.md
  - agents/second-opinion.md
  - settings.json
tokens_always_on: "+1909"
tokens_how: estimated chars/2.6
quality: untested
risk: Text and settings in your config folder; sets the main model and effort and sends sub-agents to Sonnet. No code runs, no network.
undo: Roll back this run (rollback --last)
needs: []
after: []
settings:
  - /model
  - /modelSettings/claude-opus-5-5/effortLevel
  - /modelSettings/claude-fable-5-2/effortLevel
  - /modelSettings/claude-sonnet-5-5/effortLevel
  - /env/CLAUDE_CODE_SUBAGENT_MODEL
runs_code: false
ask_alone: false
---

## What changes

This card replaces four parts: Sub-agents and model roles, Planner, second opinion and Haiku worker, Models and effort, and Orchestration. The new Orchestration part ships one rule, one skill, five agent files and the model settings. Ownership of the rule, the agents and the settings moves to Orchestration; nothing is deleted or reset. The new sonnet-worker agent is added.

Accept this card together with the three removal cards: "Sub-agents and model roles - merged into Orchestration", "Planner, second opinion and Haiku worker - merged into Orchestration" and "Models and effort - merged into Orchestration". Accept the Clarify card too: it adds the clarify skill that the rule asks before a big plan, and this part needs it. If you skip or postpone this card after accepting the removals, the part does not come back by itself: add Orchestration from the parts list.

## Why

Four parts described one way of working, and their rules overlapped. One part keeps the roles, names and models in one place.

## How it affects the agent

The main session (MO, Opus) decides, writes briefs and checks results. sonnet-worker does the main work and haiku-worker the mechanical parts. Big tasks get clarify questions, then a planner, and hard ones a second-opinion. Sub-orchestrators lead streams of big jobs. It adds the tokens shown on this card to every session (the rule plus the skill and agent descriptions); the three removal cards take back what the old parts used.

## Undo

Roll back this run (`rollback --last`).

---
id: 2026-12-08-subagents-cheaper-workers
title: Sub-agents - cheaper workers, sub-orchestrators follow the same rules
kind: change
level: recommended
part: subagents
touches:
  - rules/claude-manners--subagents.md
  - skills/delegation/SKILL.md
tokens_always_on: "+130"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only; a rule in every session and a skill loaded before sub-agents start. No code runs, no network.
undo: Roll back this version; the earlier rule and delegation skill come back.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- Sonnet workers run at effort medium by default, high when the part is tricky, never above high.
- Haiku workers run at medium, high or xhigh for long or error-prone mechanical parts. They never get judgment work.
- Acceptance goes in a chain: worker, then sub-orchestrator, then main session.
- Jira, `gh` and status checks go to Haiku. Workers send no messages and never put a `Claude-Session` line in a commit.
- The main orchestrator of a big task never does a part itself, even when it is faster than briefing it.
- Sub-orchestrators follow the delegation rules and never spawn `planner` or `second-opinion`.

## Why

Workers ran at higher effort than their parts needed, and cheap lookups ran on larger models. Setting effort by difficulty and using Haiku for checks lowers cost without lowering quality.

## How it affects the agent

The rule and the delegation skill get slightly longer. Workers cost less per task. Sub-orchestrators follow the same rules as the main session.

## Undo

Roll back this version; the earlier rule and delegation skill come back.

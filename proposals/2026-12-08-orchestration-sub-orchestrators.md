---
id: 2026-12-08-orchestration-sub-orchestrators
title: Orchestration - sub-orchestrator agents instead of lane sessions
kind: change
level: optional
part: orchestration
touches:
  - rules/claude-manners--orchestration.md
  - skills/orchestration/SKILL.md
  - agents/sub-orchestrator.md
tokens_always_on: "-137"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only: a rule in every session, a skill and an agent file loaded when used; agents in one session message each other. No network.
undo: Roll back this version; the lane-session rule and skill come back, and agents/sub-orchestrator.md is removed.
needs: [part:subagents, part:agents, part:skill-grilling, claude>=2.1.339]
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- Before every big task, Claude grills you with questions, then writes the plan. Each plan has an `Orchestration:` line: the sub-orchestrators with their streams and effort, or workers directly.
- The main session runs one Sonnet sub-orchestrator per stream (at least one) and does no hands-on work itself, even when that looks faster: a failed part goes to a new worker with a better brief.
- The main session is the team lead and you are the CEO: it reports only to you and answers for the whole result. Any miss (split, brief, context, an agent's error) is its own; it checks quality before it reports and never blames an agent. Its progress updates say how much of the whole job is done and how much is left in percent, in at most 2-3 short sentences.
- Each sub-orchestrator leads its own Sonnet workers (medium or high) and Haiku workers (medium, high or xhigh), and checks their results. Sub-orchestrators message each other and report milestones (at most 3 per stream) and questions to the main session.
- Lane sessions are retired: no extra terminals, no pasted session ids, no `ORCHESTRATOR` message rule.

## Why

Last night's job with 3 Opus lane sessions used about 53% of the weekly limit. Each Opus turn re-read about 340k tokens. The lanes made about 2,700 shell calls themselves and used no Haiku workers.

## How it affects the agent

The rule stays loaded in every session. The skill and the agent file load only when used. Each sub-orchestrator and worker counts toward usage, but Sonnet and Haiku cost far less than Opus lanes.

## Undo

Roll back this version; the lane-session rule and skill come back, and `agents/sub-orchestrator.md` is removed.

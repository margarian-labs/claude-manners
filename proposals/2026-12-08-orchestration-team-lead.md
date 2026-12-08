---
id: 2026-12-08-orchestration-team-lead
title: Orchestration - main is the team lead, progress in percent
kind: change
level: optional
part: orchestration
touches:
  - rules/claude-manners--orchestration.md
  - skills/orchestration/SKILL.md
  - agents/sub-orchestrator.md
tokens_always_on: "+142"
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; a rule in every session, a skill and an agent file loaded when used. No code runs, no network.
undo: Roll back this version.
needs: [part:subagents, part:agents, part:skill-grilling, claude>=2.1.339]
after: [2026-12-08-orchestration-sub-orchestrators]
settings: []
runs_code: false
ask_alone: false
---

## What changes

- The main session is the team lead and you are the CEO: it reports only to you and answers for the whole result. Any miss (split, brief, context, an agent's error) is its own; it checks quality before it reports and never blames an agent.
- It never does a part itself on a big task, even when that looks faster: a failed part goes to a new worker with a better brief.
- Progress updates say how much of the whole job is done and how much is left in percent, in at most 2-3 short sentences, from step weights set in the plan.
- At most 3 milestone reports per stream. Sub-orchestrators never run tests themselves and never message a sibling that is done.

## Why

In the live test the main session redid a failed merge itself, a sub-orchestrator ran a test itself, and a message to a finished sibling woke it for nothing. You also asked for the main session to own the whole result and to report progress in percent.

## How it affects the agent

Slightly longer rule in every session. Big tasks: shorter progress updates with percentages and no hands-on work by the main session.

## Undo

Roll back this version.

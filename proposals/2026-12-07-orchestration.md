---
id: 2026-12-07-orchestration
title: Orchestration - one main session, sub-orchestrator agents per stream
kind: add
level: optional
part: orchestration
touches:
  - rules/claude-manners--orchestration.md
  - skills/orchestration/SKILL.md
  - agents/sub-orchestrator.md
tokens_always_on: "+568"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only: a rule in every session, a skill and an agent file loaded when used; agents in one session message each other. No network.
undo: Roll back this version, or delete skills/orchestration, agents/sub-orchestrator.md and rules/claude-manners--orchestration.md.
needs: [part:subagents, part:agents, part:skill-grilling, claude>=2.1.339]
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- New rule, skill and agent `orchestration` / `sub-orchestrator`. Before planning a big task, Claude interviews you with the grilling skill.
- After you approve the plan, the main session writes a job folder with one brief per stream and starts one Sonnet sub-orchestrator agent per stream.
- Each sub-orchestrator leads its own Sonnet and Haiku workers, keeps a status file, messages its sibling sub-orchestrators and reports to the main session.
- The main session is the team lead and you are the CEO: it reports only to you and answers for the whole result. Any miss (split, brief, context, an agent's error) is its own; it checks quality before it reports and never blames an agent. Its progress updates say how much of the whole job is done and how much is left in percent, in at most 2-3 short sentences.
- The main session answers their questions or asks you, merges the streams and checks the result. Push, merging into your branch and pull requests happen only after your yes.

## Why

Big tasks were planned on guesses, and long jobs had one expensive session doing every step itself. Now Claude asks first, and cheaper Sonnet and Haiku agents do the hands-on work in parallel streams.

## How it affects the agent

One rule is loaded in every session. The skill and the agent file load only when used. Each sub-orchestrator and worker counts toward usage, but Sonnet and Haiku cost far less than Opus.

## Undo

Roll back this version, or delete `skills/orchestration`, `agents/sub-orchestrator.md` and `rules/claude-manners--orchestration.md`.

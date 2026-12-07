---
id: 2026-12-07-orchestration
title: Multi-session orchestration - one main session runs several lane sessions
kind: add
level: optional
part: orchestration
touches:
  - rules/claude-manners--orchestration.md
  - skills/orchestration/SKILL.md
tokens_always_on: "+582"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only; a rule in every session and a skill loaded when used; sessions on this PC message each other. No network.
undo: Roll back this version, or delete skills/orchestration and rules/claude-manners--orchestration.md.
needs: [cmd:node, part:subagents, part:inbound-sessions, part:session-id, part:handoff]
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- New rule and skill `orchestration`. When an approved plan has 2 or more independent work streams, each big enough for its own team of workers, Claude asks you to open one extra session per stream (no cap) and paste their session ids.
- The main session writes a job folder in `~/.claude/orchestration/` with a brief per lane and sends each lane a message that starts with `ORCHESTRATOR <job>:` and says it is an instruction, not information.
- The rule makes a lane follow that brief without asking you, but only when the job folder holds a brief for that exact session, and never beyond your request. Lanes never ask you anything: their questions go to the main session, which answers or asks you.
- Each lane leads its own Sonnet and Haiku workers by the delegation skill. In a git repo each lane has its own worktree and branch; the main session merges them one at a time through its sub-agents and checks the result.
- Push, deploy, merging into your branch and messages to people happen only after your yes in the main session.

## Why

Big jobs with separate streams ran one by one in one session, or needed several sessions steered by hand. A message from another session counts only as information, so a fresh session stopped to ask before acting. Now one main session runs them all and you talk only to it.

## How it affects the agent

About 582 tokens in every session for the rule; about 3,450 more when the skill is used. Each lane is a full Opus session with its own workers, so weekly usage grows with every lane; the main session says so when it suggests sessions.

## Undo

Roll back this version, or delete `skills/orchestration` and `rules/claude-manners--orchestration.md`.

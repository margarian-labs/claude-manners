---
id: 2026-12-07-orchestration-ask-while-planning
title: Orchestration - ask about lanes while planning, then stop for the session ids
kind: change
level: optional
part: orchestration
touches:
  - rules/claude-manners--orchestration.md
  - skills/orchestration/SKILL.md
tokens_always_on: "+123"
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; a rule in every session and a skill loaded when used. No code runs, no network.
undo: Roll back this version; the earlier rule and skill come back.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- The lanes question now comes while planning, before the plan is shown: if the task has 2 or more independent work streams, each big enough for its own team of workers, Claude asks whether to run one extra session per stream, then writes the plan for your answer.
- Every plan for a big task has a `Sessions:` line: one session, or N lanes with the stream of each and why.
- After a plan with lanes is approved, the main session sets up the job, then stops and asks you for the session ids. It does no stream work before they arrive.

## Why

The rule asked only after a plan was approved, so a session showed a one-session plan for a big job with 4 independent streams and never offered lanes. Lanes change the plan itself, so the question belongs in planning.

## How it affects the agent

About 123 more tokens in every session for the longer rule. Planning a big task includes one more question when it has independent streams.

## Undo

Roll back this version; the earlier rule and skill come back.

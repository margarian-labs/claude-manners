---
id: 2026-12-07-namer-whole-job
title: Session names - the whole job, orchestrator and lane names, notices no longer counted
kind: change
level: recommended
part: session-namer
touches:
  - hooks/session-namer.js
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Changes the session-namer hook, which runs on every prompt; it also reads small marker files in ~/.claude/orchestration. The Haiku naming call is unchanged. No other network.
undo: Roll back this version; the earlier namer comes back.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

- Names describe the overall job of the whole session: the approved plans (every plan of the session now, not only the last), the work done and your messages. A name changes only when the session clearly moves to a different job, not with every new message, and a short warm-up first message no longer names the session.
- A main orchestrator session (orchestration part) is always named `<KEY> Orchestrator <job title>`, also over a name you set yourself. The title comes from the job's `main-session` file, so it never drifts. The name is applied at the next prompt the session gets, also a message from a lane.
- Names of the form `<KEY> Orchestrator ...` and `<KEY> Lane <n> ...` are never changed by the naming model.
- Cross-session idle notices and "[Request interrupted by user]" lines no longer count as your messages.

## Why

Names followed the latest message, so a long job got renamed after each side step. Idle notices from other sessions were counted as your words and pulled names off the real work.

## How it affects the agent

Nothing changes for the agent. No tokens: the hook adds no text to the conversation.

## Undo

Roll back this version; the earlier namer comes back.

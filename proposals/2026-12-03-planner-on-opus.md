---
id: 2026-12-03-planner-on-opus
title: Planner and second opinion run on Opus at effort xhigh
kind: change
level: recommended
part: agents
touches:
  - agents/planner.md
  - agents/second-opinion.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: untested
risk: Agent definitions only - the model and effort lines of two read-only agents; no code runs, no network.
undo: Roll back this version, or run values set planner_agent_model=fable and then install --parts agents.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

`planner` and `second-opinion` run on Opus at effort `xhigh` instead of on Fable 5.2. For critical work the planner gets `max` from the spawn. The value `planner_agent_model` now defaults to `opus`; you can still set another model.

## Why

Fable now runs only on purpose, and Opus at `xhigh` plans and advises. The sync tool no longer checks whether your plan includes Fable. This card belongs with the two other model cards of this release (models and sub-agents): accept all three together.

## How it affects the agent

The agents are used as before; they run on Opus. A plan or second opinion on Opus at `xhigh` can take a little longer than before.

## Undo

Roll back this version, or run `values set planner_agent_model=fable` and then `install --parts agents`.

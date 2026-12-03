---
id: 2026-12-03-opus-plans-haiku-mechanical
title: Sub-agents - Opus plans and advises, Haiku takes every mechanical part, Fable only on purpose
kind: change
level: recommended
part: subagents
touches:
  - rules/claude-manners--subagents.md
  - skills/delegation/SKILL.md
tokens_always_on: "+183"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only - the sub-agents rule (loaded in every session) and the delegation skill; no code runs, no network.
undo: Roll back this version, or restore rules/claude-manners--subagents.md and skills/delegation/SKILL.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- Opus runs the main session at effort `high`, plans (`planner`, `xhigh`; `max` for critical work) and gives second opinions (`second-opinion`, `xhigh`).
- When a task splits, Claude cuts it into judgment parts for Sonnet and mechanical parts for Haiku: lookups, literal edits, builds, tests and commands, format changes, copy, rename, fetching a page. Explore and web-fetch run on Haiku for find-and-list.
- Claude picks the effort of each worker itself (Haiku usually `medium`, Sonnet `high`, `xhigh` for critical parts, `max` only when `xhigh` fell short) and still passes it on every spawn.
- Fable 5.2 runs only when you name it, or after Claude suggests it in one line (at most once per task, when an Opus result fell short) and you say yes.

## Why

Fable ran every day as the planner and the second opinion; now it runs only on purpose. More of the work goes to Haiku, the cheapest model, and Sonnet keeps the parts that need judgment. This card belongs with the two other model cards of this release (models and planner): accept all three together.

## How it affects the agent

More, smaller Haiku spawns. Opus still checks every result itself and reads test logs, not only Haiku's report. The rule that loads in every session grows by about 180 tokens.

## Undo

Roll back this version, or restore `rules/claude-manners--subagents.md` and `skills/delegation/SKILL.md` from the previous version.

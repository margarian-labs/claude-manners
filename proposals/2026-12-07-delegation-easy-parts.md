---
id: 2026-12-07-delegation-easy-parts
title: Sub-agents - every task, a hard one too, is cut into easy parts
kind: change
level: recommended
part: subagents
touches:
  - rules/claude-manners--subagents.md
  - skills/delegation/SKILL.md
tokens_always_on: "+75"
tokens_how: estimated chars/2.6
quality: untested
risk: Text only; a rule loaded in every session and a skill loaded before sub-agents start. No code runs, no network.
undo: Roll back this version; the earlier rule and delegation skill come back.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

- The sub-agents rule now holds in every session, also lane sessions of the orchestration part.
- Opus cuts every task, a hard one too, into easy parts. It keeps the hard thinking itself: what to read, the cause, the design and every choice. Sonnet does the main work and Haiku every easy, mechanical or trivial part, each from a detailed brief.
- The delegation skill's table: a hard part is never handed over whole; critical work is cut the same way, with its Sonnet parts at effort xhigh. Easy parts go to Haiku; Sonnet only when a part needs understanding of code.
- "One unsplittable task: do it yourself" is gone. Opus now does a part itself only when that is faster than briefing it.

## Why

Hard parts handed to one worker as they were led to weak results and long reruns. When Opus makes the hard calls first and workers get small, fully decided parts, the results come back right the first time, on cheaper models.

## How it affects the agent

More, smaller workers, each with every choice already made: Sonnet for the main work, Haiku for the rest. About 75 more tokens in every session; the delegation skill grows by about 250 tokens when it loads.

## Undo

Roll back this version; the earlier rule and delegation skill come back.

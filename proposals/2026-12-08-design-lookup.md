---
id: 2026-12-08-design-lookup
title: Design lookup - the old skill under its new name
kind: add
level: recommended
part: skill-design-lookup
touches:
  - skills/design-lookup/
tokens_always_on: "+120"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder in your config folder. When you use it, it runs a local Python script (process launching); no network.
undo: Roll back this run (rollback --last), or delete skills/design-lookup/.
needs: [part:skill-ui-ux-pro-max]
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

The design database skill comes back as Design lookup (`skills/design-lookup/`): the same searches over styles, palettes, font pairings, UX rules, chart types and stack guides, under a new name and folder. Accept this card together with "Old design lookup - removed, it is now called Design lookup". If you skip or postpone this card after removing the old skill, it does not come back: add Design lookup from the parts list.

## Why

The new name marks it as part of claude-manners. Keeping both would load two copies of the same skill.

## How it affects the agent

It still runs the local search script (Python 3, no extra packages) when you ask about a UI style, colour palette, font pairing, chart type or UX rule. Tokens per session are about the same as before.

## Undo

Roll back this run (`rollback --last`), or delete `skills/design-lookup/`.

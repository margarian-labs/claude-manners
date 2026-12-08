---
id: 2026-12-08-grilling-no-docs-step
title: Grilling - no docs step
kind: change
level: recommended
part: skill-grilling
touches:
  - skills/grilling/SKILL.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; no code runs, no network.
undo: Roll back this version, or restore skills/grilling/SKILL.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The "With docs" paragraph is removed from the grilling skill. It sent the agent to the domain-modeling skill, which is no longer offered (see the card "Domain modeling - removed"). The rest of the skill is unchanged.

## Why

The skill it called is gone, and the owner's usage check (5,651 sessions since 2026-10-05) never loaded it.

## How it affects the agent

Grilling works as before. Asking for docs no longer makes it write a glossary or decision records by itself.

## Undo

Roll back this version, or restore `skills/grilling/SKILL.md` from the previous version.

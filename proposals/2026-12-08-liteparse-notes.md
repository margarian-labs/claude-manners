---
id: 2026-12-08-liteparse-notes
title: LiteParse - no author lines in the skill header
kind: change
level: recommended
part: skill-liteparse
touches:
  - skills/liteparse/SKILL.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; no code runs, no network.
undo: Roll back this version, or restore skills/liteparse/SKILL.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The author and source-address lines are removed from the header of the skill; `license: MIT` stays, and the part's license field now says MIT. Nothing else changes.

## Why

License texts of outside work are in one notices file, THIRD-PARTY-NOTICES.md, installed in the config folder, not in each skill header.

## How it affects the agent

Nothing changes.

## Undo

Roll back this version, or restore `skills/liteparse/SKILL.md` from the previous version.

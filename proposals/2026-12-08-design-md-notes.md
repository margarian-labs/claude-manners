---
id: 2026-12-08-design-md-notes
title: Design MD - no outside source line
kind: change
level: recommended
part: skill-design-md
touches:
  - skills/design-md/
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; no code runs, no network. Two info files are removed from the skill folder.
undo: Roll back this version, or restore the skills/design-md/ folder from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The DESIGN.md that the skill writes now starts with the line `Inspired by <brand>'s public design language.`, without a source credit. The notes at the end of the skill no longer point to a credit file. The credit file and the license file are removed from the skill folder. The brand files are unchanged.

## Why

License texts of outside work are in one notices file, THIRD-PARTY-NOTICES.md, installed in the config folder, not in each skill folder.

## How it affects the agent

It writes the same DESIGN.md as before, with a shorter first line.

## Undo

Roll back this version, or restore the `skills/design-md/` folder from the previous version.

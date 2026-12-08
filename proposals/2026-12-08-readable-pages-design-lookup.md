---
id: 2026-12-08-readable-pages-design-lookup
title: Readable pages - points to Design lookup
kind: change
level: recommended
part: core-rules
touches:
  - skills/readable-pages/SKILL.md
  - THIRD-PARTY-NOTICES.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; no code runs, no network.
undo: Roll back this version, or restore skills/readable-pages/SKILL.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The readable-pages skill names `design-lookup` where it named the old design database skill, and the line that pointed to the diagram-craft skill is removed (see the card "Diagram craft - removed").

- Installs THIRD-PARTY-NOTICES.md with the original copyright notices and licenses of the open-source work some skills include.

## Why

Design lookup is the new name. The old name would point the agent at a skill that is no longer installed.

## How it affects the agent

Nothing else changes.

## Undo

Roll back this version, or restore `skills/readable-pages/SKILL.md` from the previous version.

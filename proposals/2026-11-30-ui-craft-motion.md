---
id: 2026-11-30-ui-craft-motion
title: UI craft - motion rules for exits, speed and press feedback
kind: change
level: recommended
part: skill-ui-craft
touches:
  - skills/ui-craft/SKILL.md
  - skills/ui-craft/SOURCES.md
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: untested
risk: Text only - two lines in the skill and one in its sources note; no code runs, no network.
undo: Roll back this version, or restore skills/ui-craft/SKILL.md and skills/ui-craft/SOURCES.md from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The motion section of the ui-craft skill gets clearer rules:

- **Easing:** one ease-out curve for enters and exits, never ease-in. Exits are shorter than enters.
- **Speed:** all UI motion stays under 300 ms. A hero entrance or a scroll sequence may run longer.
- **Press:** press feedback is `scale(0.97)`.
- **Technique:** state changes are CSS transitions, which can be interrupted, and entry without JS uses `@starting-style`.
- **Origin:** a menu grows from its trigger; a modal stays centred.

"No bounce or overshoot" stays.

## Why

The rules come from comparing the skill with emilkowalski/skills (MIT) on 2026-11-30 and are written in our own words. The old line named one curve but did not say what exits do or where the speed limit is.

## How it affects the agent

Menus, popovers and dialogs in app screens open and close quickly and can be interrupted. Nothing loads into every session; the skill costs about 130 more tokens when it is used.

## Undo

Roll back this version, or restore `skills/ui-craft/SKILL.md` and `skills/ui-craft/SOURCES.md` from the previous version.

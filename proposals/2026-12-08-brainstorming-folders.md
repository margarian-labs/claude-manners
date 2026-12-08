---
id: 2026-12-08-brainstorming-folders
title: Brainstorming - own folder names, no brand footer
kind: change
level: recommended
part: skill-brainstorming
touches:
  - skills/brainstorming/
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Skill text and a local mockup server (node, on 127.0.0.1 only) that starts only if you accept browser mockups. It writes design docs to docs/specs/ and mockup files to .brainstorm/ in the project you work on. No network.
undo: Roll back this version, or restore the skills/brainstorming/ folder from the previous version.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

The Brainstorming skill now writes its design docs to `docs/specs/` and its mockup files to `.brainstorm/` in your project. The mockup page loses its brand footer and shows the title "Brainstorm Companion"; the server code that built the footer is removed. The credit file in the skill folder is removed.

## Why

The skill is now this setup's own, so it uses its own folder names and shows no outside brand.

## How it affects the agent

New sessions use the new folders. Folders made by an earlier version stay where they are; move or delete them if you like. The mockup server still starts only if you accept browser mockups.

## Undo

Roll back this version, or restore the `skills/brainstorming/` folder from the previous version.

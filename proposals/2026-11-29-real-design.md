---
id: 2026-11-29-real-design
title: Real Design - the website design skill
kind: add
level: recommended
part: skill-real-design
touches:
  - skills/real-design/
  - rules/claude-manners--real-design.md
tokens_always_on: "+216"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder and a rule file in your config folder. When you run it, it starts local Node scripts (process launching) and the pages it builds load fonts and photos from the web (network); it writes a .real-design/ folder, tokens.css and base.css in the project you work on, which is outside the config folder.
undo: Roll back this run (rollback --last), or delete skills/real-design/ and rules/claude-manners--real-design.md.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

Real Design (version 2.1.0) is the website design skill of this setup: `/real-design`, `/real-design redesign <path>` and `/real-design audit <path>`. Inside, the project folder is `.real-design/`, the CSS stamp starts with `Real Design ·`, and the env vars are `REAL_DESIGN_*`.

It also adds eight design lessons:

- **60-30-10:** the Committed colour posture can now be read as a 60-30-10 split.
- **The signal:** it may also mark the price, the chosen option and progress.
- **The signal from the product:** it is taken from a real colour on the product, whose photo stays untreated.
- **The main button:** it carries the price when you gave one.
- **Specs:** a row of real specs replaces a features grid.
- **Parts of a product:** a new section, built only from your own exploded image.
- **Avoid row:** the Picks block names the category's clichés before the build.
- **Menus:** they grow from 0.95 at the control that opened them.

## Why

Real Design stands on its own and takes its own design lessons.

## How it affects the agent

The agent still asks before it builds a new website or landing page (about 4-6 minutes per page), now naming `/real-design`. For a project made with the older version of this skill, it first renames the project's old design folder to `.real-design/` and the old stamp prefix to `Real Design ·`, so old logs and waivers keep counting. Tokens per session are about the same as before.

## Undo

Roll back this run (`rollback --last`), or delete `skills/real-design/` and `rules/claude-manners--real-design.md`.

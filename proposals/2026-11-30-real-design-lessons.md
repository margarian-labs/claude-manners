---
id: 2026-11-30-real-design-lessons
title: Real Design - motion, review and check lessons from three public skills
kind: change
level: recommended
part: skill-real-design
touches:
  - skills/real-design/SKILL.md
  - skills/real-design/VENDOR.md
  - skills/real-design/references/craft.md
  - skills/real-design/references/microinteractions.md
  - skills/real-design/references/interaction-and-states.md
  - skills/real-design/references/gates.md
  - skills/real-design/references/fonts.md
  - skills/real-design/references/review-finish.md
  - skills/real-design/references/review-hero.md
  - skills/real-design/references/redesign.md
  - skills/real-design/scripts/sloplint.mjs
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: untested
risk: Text in the skill's rule files, plus one entry in the tier table of its sloplint script so the new gate 86 can be waived. Nothing new runs and nothing uses the network.
undo: Roll back this version, or restore the skills/real-design/ folder from the previous version.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

Real Design takes lessons from three public skills, written in our own words:

- **Motion:** exits use ease-out and are shorter than enters; ease-in is never used on UI. UI state stays under 300 ms; only modals, drawers, accordions, toasts and the one reveal take the long duration. State changes are transitions, entry can use `@starting-style`, a press may be `scale(0.97)`, and a modal stays centred.
- **Gates:** glass panels now count under gate 29. A new gate 86 names the hard offset shadow outside a neobrutalist look. Gate 46b also names the hero-metric template (a big figure, a small label, a row of stats). Gate 1 judges a longer list of first-answer display faces on custom builds.
- **Reviews:** each finding in the hero review, the finish review and the audit carries a severity from P0 to P3.
- **Check:** every concrete thing the brief names (feature, number, asset, ask) must land on the page. After the linter is clean, the agent looks at the page at 1440 and 375 wide, reads the 320 findings, and fixes the top three problems, for three rounds at most.

Facts are still never inferred.

## Why

A comparison with emilkowalski/skills (MIT), pbakaus/impeccable (Apache-2.0) and Leonxlnx/taste-skill (MIT) on 2026-11-30 found these gaps. Our old rule put ease-in on exits, which makes closing feel slow. The credits are in the skill's VENDOR.md.

## How it affects the agent

Pages close menus and modals faster, the reviews say how bad each finding is, and the last check has a fixed loop instead of one pass. Nothing loads into every session; the skill costs about 80 more tokens when it is used.

## Undo

Roll back this version, or restore the `skills/real-design/` folder from the previous version.

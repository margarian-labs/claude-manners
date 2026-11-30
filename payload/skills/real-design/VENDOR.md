# Vendor note

- Source: https://github.com/nutlope/hallmark, folder `skills/hallmark`
- Commit: 04977e1 (read line by line on 2026-11-20 before install)
- Licence: MIT (see LICENSE). LICENSE keeps the upstream copyright line unchanged.
- Name: renamed from Hallmark to Real Design on 2026-11-29. This folder is a renamed, modified copy, not the upstream project.

## Patches
- 2026-11-20: removed the upstream image generator script, its comp reference and its image fixtures. They sent prompts to the Together AI image API when TOGETHER_API_KEY was set.
- 2026-11-20: removed the upstream installer, hook installer and edit-time lint hook scripts.
- 2026-11-20: SKILL.md, references/flow.md, references/imagery.md: removed the lines that pointed at those files (signal 9 comp step, edit-time hook, generated stills).
- 2026-11-20: made model-invocable at the user's request; the description became a short trigger line. Claude asks the user before using it (cost).
- 2026-11-29: renamed to real-design. Changed: the skill folder and name, the command (/real-design), the project folder `.real-design/` (was `.hallmark/`), the CSS stamp prefix `Real Design ·` (was `Hallmark ·`), the env vars `REAL_DESIGN_*` (were `HALLMARK_*`), the page global `realDesignSlots` (was `hallmarkSlots`), the screenshot class `real-design-shot` and the photo User-Agent. Dropped the "Powered by Together AI" line.
- 2026-11-29: version 2.1.0, design lessons added in our own words after watching public design shorts by @quanovaai: the 60-30-10 reading of the Committed posture, the signal on price, selection and progress, the signal taken from the product, the price on the primary action, the specs row, the parts-of-a-product pattern, the Avoid row in the Picks block, and menus that grow from 0.95 at their trigger. The 60-30-10 split follows Nielsen Norman Group (https://www.nngroup.com/articles/color-enhance-design/).
- 2026-11-30: design lessons added in our own words; no text, code or assets copied. From emilkowalski/skills (https://github.com/emilkowalski/skills, commit cdc447a, MIT): exits on ease-out and no ease-in on UI, UI state under 300ms, `scale(0.97)` as a press, transitions for state, `@starting-style` for entry, modals that stay centred. From pbakaus/impeccable (https://github.com/pbakaus/impeccable, commit 89dd7ea, Apache-2.0, Copyright 2025 Paul Bakaus), ideas only: glass panels under gate 29, the hard offset shadow as gate 86, the hero-metric template under gate 46b, the P0 to P3 severity scale, the longer first-answer face list under gate 1. From Leonxlnx/taste-skill (https://github.com/Leonxlnx/taste-skill, branch v2.5.4, commit 0f9ed13, MIT): every thing the brief names lands on the page, the look at two widths plus the narrow findings, three fix rounds of three problems. Its rule of writing assumed facts was not taken: facts are never inferred.

## Known behaviour
- Built pages load Google Fonts and Wikimedia photos in the visitor's browser (public reads).
- May try `npm i puppeteer-core` for its own browser check.
- Writes `.real-design/` (log with a short prompt summary), `tokens.css`, `base.css` and a stamp comment at the top of the CSS in the project.

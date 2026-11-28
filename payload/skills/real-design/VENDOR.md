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

## Known behaviour
- Built pages load Google Fonts and Wikimedia photos in the visitor's browser (public reads).
- May try `npm i puppeteer-core` for its own browser check.
- Writes `.real-design/` (log with a short prompt summary), `tokens.css`, `base.css` and a stamp comment at the top of the CSS in the project.

# claude-manners: guide page plan

Written 2026-12-08 from a design review with Arthur. Do this AFTER the setup redesign (`plans/2026-12-08-guest-redesign.md`) and the README (`plans/2026-12-08-readme.md`) are done. The guide describes the setup as it really ships, never as planned.

Status words: **Decided** (do it), **Verify** (check before relying on it), **Open** (ask Arthur).

No em dash or en dash anywhere (repo rule).

## 1. Goal (decided)

The guide page (`https://margarian-labs.github.io/claude-manners/`, built into `docs/index.html`) has **two parts**:

- **Part 1, the teaser.** Short, plain and light. After reading it, a newcomer clearly understands what the repo is, what problem it solves and that it will not take over their machine, and gets the feeling "I am in the right place, this could make my setup better". It touches on everything briefly but deliberately does not give the whole picture. No specific details, no numbers tables, no file paths.
- **Part 2, every detail.** Everything a careful reader may want before installing: how install works, what is always on, each of the 13 choices with what it is, when you need it, what you gain, what it costs and a real example, what it changes on the machine, update and removal, FAQ.

Both parts follow the best current UX practice for a product page that must be skimmed: summary first, progressive disclosure, strong visual hierarchy, plain words.

## 2. Single source (decided)

- Card text comes from `catalog/*.json` only (fields defined in the guest redesign plan, section 8). `owner/build-site.mjs` builds Part 2's cards from it. Never retype card text into the site files.
- Part 1's moments live in one small data file (replace `owner/site/story.json` with `owner/site/teaser.json`), validated by `build-site.mjs`: every moment names an existing part id, and the build fails if a part id is missing or dropped.
- The output stays one self-contained file, `docs/index.html` (GitHub Pages, `docs/.nojekyll` stays).

## 3. Part 1: the teaser (decided unless marked)

Top to bottom:

1. **Headline that names the problem**, in plain words. Direction: "Claude Code, with good habits, without taking over your machine." One short line under it saying what it is. Final wording: Open G1.
2. **Three or four before-and-after moments.** Each is two short lines: a situation the reader knows, then what happens with the setup. Each moment links straight to its card in Part 2 (deep link to the card, which opens expanded). Candidates, pick three or four (Open G1):
   - Away mode: "You give Claude a big task, add -away and leave for lunch. You come back to a finished task and a report."
   - Clarify: "Before a big change, Claude asks the questions you did not know were still open."
   - Long sessions: "A long session gets compacted. Claude still knows your exact words and where everything is."
   - Systematic debugging: "A bug shows up. Claude finds the cause before it touches the code, instead of guessing."
   - Flags: "Add -d and Claude only discusses. Add -p and you get a plan first."
3. **The guest promise in one line**, for example: "It lives in its own folder, shows every change before making it, and removes cleanly."
4. **Two buttons:** "Install" (jumps to the install section in Part 2) and "See every detail" (jumps to the start of Part 2).
5. Optional: the real install summary screenshot (the same one the README uses), small, as proof that install is calm.

6. **Three animations (section 3a).** One big orchestration animation right under the headline, then away mode and flags as two smaller ones below it. The before-and-after moments in item 2 then cover other parts (for example Clarify, Long sessions, Systematic debugging), so nothing is shown twice.

Rules for Part 1:
- **Honest.** Every moment must be true of the shipped part. Check each one against the part's files before publishing. If a part promises less than the line, change the line. Overselling one part costs trust in the whole setup.
- **Short.** Part 1 should be readable in about 30 seconds and fit in roughly one to one and a half screens on a laptop.
- **No detail:** no costs, no token numbers, no file paths, no part count except "13 choices" if useful.

## 3a. Animations (decided)

Arthur's view: well-structured orchestration is the setup's strongest part, so it gets the big animation.

**Layout:** in Part 1, directly under the headline. The orchestration animation full width; away mode and flags side by side below it on desktop, stacked on phones.

**1. Orchestration (big).** A short story, under about 20 seconds, that loops:
1. The user types a big task with `-o` (an example task, labelled as an example, for instance "Add dark mode to the settings screens -o").
2. Clarify asks two sharp questions; the user picks answers.
3. The lead (the main Opus session) splits the work into parts: Sonnet workers for the main work, Haiku workers for mechanical parts. A sub-orchestrator appears only if the example has two or more independent streams (match the shipped rule).
4. Workers run in parallel.
5. The lead checks each result against the real artifacts (diff, build, tests) and sends one failed part back with a better brief.
6. Progress shows as "x% done".
7. A final report lands.

**2. Away mode (small).** A timeline: the user adds `-away`, Claude asks its questions in one round, the user leaves, Claude works, a usage limit hits, a wake-up timer runs, work continues after the reset, a report is waiting. One honest line on it: it will not push, merge, deploy or message anyone unless the task asked.

**3. Flags (small).** The same message with different flags typed at the end (`-d`, `-w`, `-p`, `-rc`), and Claude's behaviour changing each time in one short line: only discusses, searches the web first, plans before acting, verifies end to end.

**Rules for all three:**
- **True to what ships.** Every step must match the shipped skill and rules after the redesign (the orchestration skill behind `-o`, the away-mode skill, the core flags). Check each step against the files before publishing. Example prompts and outputs are illustrations and are labelled as examples; no invented numbers presented as measurements.
- **Built into the page:** inline SVG, CSS and a little JS inside `docs/index.html`. No video files, no heavy GIFs, no animation libraries.
- **Readable text:** the words in the animations are real HTML text, so screen readers and translation tools can read them.
- **Controls:** each animation has a visible pause and replay button (anything that moves for more than five seconds must be pausable, WCAG 2.2.2).
- **Reduced motion:** with `prefers-reduced-motion`, show each animation as a static storyboard with all steps visible, no movement.
- **Calm:** smooth and slow enough to follow; no flashing.
- **Performance:** animations start only when scrolled into view and stop when off screen.
- Each animation ends with a link to its card in Part 2.

## 4. Part 2: every detail (decided unless marked)

A clear divider between the parts (a heading like "Every detail"). From here a sticky side navigation helps the reader jump around; on phones it becomes a compact menu at the top.

Sections, in order:

1. **How install works.** The three choices (core plus recommended, core only, let me pick), the one summary screen, the single yes. The three layers: summary for everyone, cards on request, suggestions later only when useful. How to install (the same steps as the README).
2. **What is always on.** The core rules in plain words (honest and factual with pushback, minimal-change coding, verification, project rules win, how it asks questions, comments and docs, no bare interpreter) and the flags as a compact list with one line each.
3. **The 13 choices.** One card per choice, built from the catalog: what it is, when you need it, what you gain, what it costs (tokens always on and when used, disk, extra installs, network, anything written into projects) and a real example where there is one. Rules:
   - "Recommended" is a quiet badge, never a loud one.
   - Cards are collapsed to one line (title, one-sentence "so what", small badges) and open on click. A deep link opens its card.
   - Groups with sub-options (Design, Coding skills, Extra abilities, Terminal look, Settings, Your setup) show their sub-parts inside the card.
   - Away mode's card shows the Bypass question inside it, with the docs warning.
   - Costs say "not measured" where nothing was measured. No invented numbers.
4. **What it changes on your machine.** The guest folder, the single entry point (the one rule file `~/.claude/rules/claude-manners.md`; the user's own CLAUDE.md is never touched), the settings entries, skills and agents, and anything outside the Claude folder that a part may install after its own yes (npm globals, `.venv`s, the Playwright plugin, shell profile blocks for multiple accounts). Then how removal puts each back. A simple diagram is fine if it shows one mechanism with big labels; reuse the idea of today's `flow.html` diagram.
5. **Update, roll back, remove.** The exact words to say, and that updates are shown before they apply.
6. **FAQ.** Short answers, for example: Will it change my CLAUDE.md or my project files? What if my project has its own rules? What does it cost me in usage? Can I add a part later? Is it Windows only? How do I report a problem?
7. **Credits.** Third-party work and licenses (link to `payload/skills/THIRD-PARTY-NOTICES.md`), MIT license, the Margarian Labs name and logo note.

## 5. Look and feel (decided unless marked)

- Calm, readable and scannable: summary first, generous type and spacing, short paragraphs (max three sentences), one accent colour used rarely, status shown with small chips.
- Light and dark mode, both checked.
- Works on phones: no horizontal scroll, the side navigation collapses.
- Accessible: text contrast at least 4.5:1, every interactive element reachable by keyboard with a visible focus ring, card toggles are real buttons with `aria-expanded`, respects reduced motion.
- Fast: one file, small inline JS only for collapsing, navigation and deep links; the page must read fine with JS off (cards then simply open).
- Use the repo's own design guidance while building: the ui-craft and readable-pages skills, and plain-writing for every sentence. Real design may be used for the visual direction if Arthur wants (Open G4).
- Real images only: the screenshot from the test-mode run. No mockups, no stock pictures pretending to be the product.

## 6. Files

- `owner/site/page.html`: new two-part layout.
- `owner/site/teaser.json` (new) replaces `owner/site/story.json`; update `validateStory` in `owner/build-site.mjs` (rename it to fit) and its tests in `tests/unit/build-site.test.mjs`.
- Today's fragments: `explorer.html` and `explorer.js` become the Part 2 cards; `flow.html` becomes section 4.4's diagram; `session.html`, `session.js` and the "One session, moment by moment" section are dropped unless Arthur wants them back (Open G2); `start.html` (starts gallery and flag picker) is replaced by section 4.2's flags list.
- CSS files in `owner/site/` (`tokens.css`, `base.css`, `shared.css`, `site.css`, `widgets.css`, `explorer.css`, `session.css`): keep what the new layout uses, delete the rest.
- `docs/index.html`: rebuilt only with `node owner/build-site.mjs`, never edited by hand.
- `docs/share.png` (the social preview image): regenerate with `owner/build-images.mjs` if its text no longer fits.

## 7. Checks before calling it done

- `node owner/build-site.mjs` builds without errors; `node owner/check.mjs` and `node --test tests/unit/*.test.mjs` pass.
- Serve `docs/` over a small local http server (the Playwright plugin blocks `file://`) and screenshot desktop and phone widths, light and dark. Look at each: would a tired person read Part 1 to the end? Is any section a wall of text?
- Every teaser moment opens the right card. Every link works, including the README's guide link and any anchor it promises.
- Each animation: checked step by step against the shipped files; pause and replay work by mouse and keyboard; reduced-motion shows the static storyboard; it stops when scrolled off screen.
- Each teaser line checked against the shipped part (section 3 rules).
- Arthur has seen the screenshots and said yes.

## 8. Open

- **G1.** Final headline and which three or four teaser moments. Draft two options and ask.
- **G2.** Keep a short "one session, moment by moment" view in Part 2, or drop it.
- **G3.** One page with two parts (planned), or Part 2 on its own page.
- **G5.** The example task shown in the orchestration animation.
- **G4.** Visual direction: keep today's look (the current page was built with Real design, dark with an amber accent) or a fresh one.

# Final review

Run it when a new or improved screen is ready, before you hand it over. Skip it for a small change: check that one thing instead.

## 1. Is it visibly better?
For an existing screen, put the old and the new picture side by side. Without a browser, compare the order and grouping in the old and new template. Answer in one line each:
- What do I see first now, and is it the main job? What was it before?
- Which daily task takes fewer steps or less searching?
- What is gone from the first view because nobody needs it there?
- Is every field, action, link and permission of the old screen still there? Go through the old template line by line.

If the first three answers are "the same as before", this is a polish, not an improvement: go back to section 3 of `SKILL.md`, unless the request set that limit. For a new screen, answer only the first: is the main job what I see first?

## 2. Use it
Open it in a browser if you have one, else read the code as if you did. At 320, 390, 768 and 1440 wide:
- Nothing scrolls sideways, overlaps or is cut off. Button labels and main navigation links stay on one line.
- Do the main job once with the keyboard only: focus is always visible, the order makes sense, Escape closes, focus returns to where it was.
- Force every state: empty, loading, error, one item, very many items, a very long name, no permission. In what you built, a missing state is a bug, not polish; in a screen you were only asked to review, it goes in the report.
- Every button and link you built does something. What is only simulated says so in your report.
- Compare every fact, name, date and promise on the screen with the brief: cut what nobody gave you.
- Look for parts that should be hidden at the start (a remove button without a file, an empty message box) and for cut labels at 375px.
- Compare things of one kind with each other: the gap under every group heading, label against grid line, the height of fields in a row. One that differs is a bug. Without a browser, work these out from the CSS, above all where you used `transform`, absolute positions, `fieldset` or automatic grid columns.
- The rest of `checklist.md`, in each theme you ship.
- With reduced motion on, nothing moves and nothing stays hidden.

## 3. Let the script look
<!-- if part:skill-real-design -->
For HTML, CSS and SCSS:
`node <skills>/real-design/scripts/sloplint.mjs <file or folder> --scope app --json` (`--scope page` for a website; `<skills>` is the folder that holds this skill, usually `~/.claude/skills`). It needs Node.
- SCSS is read in a limited way: what comes from mixins, other files, maps or functions is skipped, not guessed. Pass a template together with its SCSS. With SCSS in the run, check the focus ring (26a), reduced motion (27) and wrapping buttons (49a) yourself. Styles and templates inside `.ts` files are not read.
- Ignore on a page not built with Real Design: 20, 42 and 44 (they ask for its stamp), 7a, 7b, 24a and 48 (pure white or black and values outside its token block), 70 when the sending is simulated on purpose. Never add a Real Design stamp to silence it.
- `tier: floor` is broken use or a clear tell: open the place, decide, fix. Most common: 26a focus ring, 40 and 41 contrast, 27 reduced motion, 49a wrapping button.
- 34 only asks for a clip on `html` and `body`. A clip hides a fault: measure at 320px first and fix what sticks out; when nothing does, 34 is explained. 58 (a headline over seven words) counts for websites, not for a report title.
- `reflex` and `finish` are suggestions: fix what the project's own system does not settle otherwise.
- Fix one finding, run again, go on. Stop when no floor finding is left that you cannot explain in one sentence.
<!-- endif -->
Also search the code yourself for: `transition: all`, `outline: none`, `100vw`, `100vh`, `href="#"`, a placeholder used as the only label, emoji used as icons, text under 12px.

## 4. Look at it like an art director
A page with no faults can still look like a template. Take a screenshot, or picture the rendered page, and answer in one line each:
1. What do I see first, second, third? Is that the order of importance for this user?
2. Blur it: is there one clear focus, or five equal boxes?
3. Swap in another product's name: does the page still fit? Then what could only belong to this one?
4. Which element would nobody miss? Remove it.
5. Where does the eye stumble: a stray edge, a gap unlike its neighbours, one word alone on the last line?
6. Does it feel like its subject (a clinic, a game, a ledger), or like "software"?

Pick the two or three changes that matter most, make them, and look once more. Then stop: a third round changes taste, not quality. This limit is for the polish only, never for part 1.

## 5. Report
In a few lines: what was checked and how (browser or code), what you fixed, what is simulated, missing or not checked.

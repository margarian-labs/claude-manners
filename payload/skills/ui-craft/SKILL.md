---
name: ui-craft
description: Use when designing, building, improving, redesigning or reviewing a user interface in code - an existing app that should look or work better, app screens, phone and desktop apps, admin panels, dashboards, forms, websites, landing pages, HTML reports - in any stack (Angular, React, plain HTML/CSS), and when the user says a UI looks bad, generic or hard to use. Ten ranked rules, steps that make an existing screen visibly better, and a final checklist. Not for pure logic bugs or framework API questions.
---

# UI craft

## 1. Pick the path

- **Improve what exists:** every request to improve, redesign, restyle or fix the look or use of a screen or app, also "improve this form". Follow section 3.
- **New screen, page or app:** section 4.
- **Small named change** (add a button, fix this gap, one more field): do it in the style of the screen around it, with the rules below that fit.

Before a new screen, an improvement of a whole screen or app, or when the user is unhappy with the result: look which installed UI skills fit and ask one question with up to 3 best matches, each with why, plus "None, just do it". One match is enough to ask, and a pick counts as the yes for that skill. Do not ask when the user already named a skill or a brand look, when you asked in this task already, or when nobody can answer (away mode, a sub-agent): choose yourself and say what you chose. Whatever is picked, also "None", the path above still runs.
<!-- if part:skill-real-design -->
- `real-design`: a new website or landing page (about 4-6 minutes per page).
<!-- endif -->
<!-- if part:skill-design-md -->
- `design-md`: only when the request names a brand look (Linear, Stripe) and the project has no design system.
<!-- endif -->
<!-- if part:skill-readable-pages -->
- `readable-pages`: a report, an artifact or any page people mostly read.
<!-- endif -->

Files in `references/`, opened when you need them:

| File | Open it |
| --- | --- |
| `patterns.md` | before you rearrange or lay out an app screen: weak and better versions |
| `checklist.md` | at the end: the small rules. For a new screen also before you choose colours and type |
| `tokens.md` | only when the project has no design system |
<!-- if part:skill-ui-craft-full -->
| `angular-material.md` | the project uses Angular Material |
| `dashboards.md` | charts, tables, admin screens |
| `components.md` | forms, dialogs, navigation, loading, screen readers, other languages |
| `mobile.md` | phones and tablets, native or in the browser |
| `websites.md` | a website or marketing page, unless `real-design` builds it |
| `desktop-apps.md` | windowed desktop apps (Electron, Tauri, native) |
| `artifacts.md` | reports, documents, one-page HTML |
| `motion.md` | animation, transitions, gestures |
| `ux-laws.md` | a flow that feels long, slow or confusing |
| `final-review.md` | once per new or improved screen, when it is ready |

From `dashboards.md` to `ux-laws.md` open two at most, the ones that fit the screen's main job. `angular-material.md` and `final-review.md` do not count.
<!-- endif -->

After a compaction only this file comes back: open the others again before you go on.

## 2. What decides the result

**First, it has to work:** readable contrast, visible keyboard focus, no sideways scroll, and loading, empty and error states. Show only facts and figures you were given: no invented totals, dates or promises. Report a control that looks dead, do not remove it.

Then ten rules, most important first. When two pull apart, the higher one wins.

1. **One job leads.** Say who uses the screen and what they came for. That thing is first and strongest; the rest steps back.
2. **Shorten the daily path.** Fewer clicks and page changes for what people do every day: the detail beside the list, actions in the row, filters kept.
3. **Group by meaning.** Things used together sit together. Space inside a group is about half the space between groups. Use space and headings before lines and boxes.
4. **Take away.** Remove repeats, boxes in boxes and decoration. Rare options go behind "More"; daily ones never do.
5. **One main action.** One filled button per view, where the job ends. The others are calm; dangerous ones sit apart.
6. **Three levels of emphasis.** Title or key figure, normal text, quiet details. Size, weight and text tone come before colour. One accent for the main action and the selection; quiet status colours, always with a word.
7. **Density fits the work.** Daily tools are compact, with the main job in the first screen. Reading pages get air.
8. **Line things up.** Few vertical edges, one 4px spacing scale, equal height for equal things, numbers to the right.
9. **Same thing, same look.** One pattern per job in the whole app: page header, filters, table, form, dialog, empty state.
10. **Plain words.** Titles name the thing, buttons say what they do, errors say how to fix it.

**The project's system.** Keep its component library and its brand. Change the look through the theme: type, density, surfaces, radius. New values only as theme tokens. Layout styles for one screen are fine; overriding a library's inner classes is not. Where the system itself fails on contrast or focus, report it.

## 3. Improve an existing screen

Goal: someone who knows the old screen sees at a glance that it is better, and still finds everything. Polishing details is not the job; that comes last.

1. **Look.** Take a screenshot, or read the template and styles if that is not possible. Read the theme, the shared components and two neighbouring screens.
2. **Decide.** One line each: who uses it, their main job, what shows first now, what should show first.
3. **Name the 3 to 5 biggest problems,** worst first. At least two are about what leads, the daily path or the grouping (rules 1 to 4). If none are, show why from the screenshot. A missing hover or a radius is not a big problem.
4. **Recompose.** Open `patterns.md`. You may move, merge and regroup parts, split them into tabs, and pick a better component (a table instead of cards). Never split one form with one save button over tabs unless its errors stay easy to reach.
5. **Keep** every feature, field, label meaning, value, link, route, permission and role check, handler, binding, loading order and test id, the brand colours, the logo and the component library. Two copies of a control become one only when action, conditions and screen size are the same.
6. **Work from big to small:** structure, then theme and shared parts, then components, then `checklist.md`. Before a shared change, list the screens it reaches and check two of them; if you cannot, keep it to this screen. With several screens, finish one as the pattern and bring the others to it.
7. **Compare before and after.** If what shows first, the grouping and the path to the main job are all the same as before, go back to step 3.
8. **Report** the problems, what changed, what moved where, and what you could not check.

Limits in the request win ("only the colours", "do not move anything"). A request that only asks for a review gets the list from step 3, without changes.

## 4. New screen

1. Name the subject, the audience and the main job. Use the project's system; without one, start from `tokens.md`.
2. Open `checklist.md` for colours, type and the usual signs of a generated look. Write a short plan: the layout in one sentence, what leads, the type roles, the neutral ramp and the accent, and the one place that gets the craft (the main chart, the product's real object). Navigation, borders and labels stay plain.
3. Ask: "Would I make this for any similar page?" Change the part that says yes.
4. Build it with all its states, then go through `checklist.md` again.

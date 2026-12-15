---
name: ui-craft
description: Use when designing, building, redesigning or reviewing the look of a user interface in code - app screens, phone and desktop apps, admin panels, dashboards, forms, websites, landing pages, HTML reports - in any stack (Angular, React, plain HTML/CSS), and when the user says a UI looks bad, generic or hard to use. Rules that keep a UI from looking AI-generated, plus an audit procedure for redesigns. Not for pure logic bugs or framework API questions.
---

# UI craft

## 1. Start here

- **Small change** (a button, a spacing fix, one state, one more field or filter): use the rules that fit and name them in one line of your reply.
- **New screen, app, page or redesign, or the user is unhappy with how something looks or works:** look at what is there first: the project's design system, the installed UI skills and the guides below, if there are any. Ask one question with up to 3 best matches, skills and guides alike, each with why it fits this request, plus "None, just do it". One match is enough to ask. A pick counts as the user's yes for that skill. Then use what was picked.
- **Do not ask** when the user already named a skill or a brand look (use that one), when you asked in this task already, or when nobody can answer (away mode, a sub-agent, a run without a user). Choose yourself then and say what you chose.
<!-- if part:skill-real-design -->
- `real-design`: a new website or landing page (about 4-6 minutes per page).
<!-- endif -->
<!-- if part:skill-design-md -->
- `design-md`: only when the request names a brand look (Linear, Stripe) and the project has no design system.
<!-- endif -->
<!-- if part:skill-readable-pages -->
- `readable-pages`: a report, an artifact or any page people mostly read.
<!-- endif -->
<!-- if part:skill-ui-craft-full -->

Before you build, open the guide for the kind of screen: two at most, not counting the final review. A small change opens one only when it touches its subject.

| File in `references/` | Open it for |
| --- | --- |
| `mobile.md` | phones and tablets, native or in the browser |
| `websites.md` | a website or marketing page, unless `real-design` builds it |
| `desktop-apps.md` | windowed desktop apps (Electron, Tauri, native) |
| `dashboards.md` | charts, tables, admin screens |
| `artifacts.md` | reports, documents, one-page HTML |
| `components.md` | forms, dialogs, navigation, loading, screen readers, other languages |
| `motion.md` | animation, transitions, gestures |
| `ux-laws.md` | a flow that feels long, slow or confusing |
| `final-review.md` | once per new screen or redesign, when it is ready |

After a compaction only this file comes back: open the guide again before you go on.
<!-- endif -->

## 2. The project's system wins

Look for a component library (Angular Material, PrimeNG, shadcn), theme tokens, SCSS variables, a `DESIGN.md`. If there is one, keep its fonts, colours, radii and components, and apply only the rules on use, hierarchy, spacing, states, data and words inside it. Never restyle a library component just to look different. Where the system itself fails section 3, report it instead of changing it silently. Add no colour, font, radius or shadow the project does not have. No system: start from `references/tokens.md`.

## 3. It has to work

These come before taste.
- Text contrast 4.5:1 (3:1 from 24px up), icons, focus rings and field edges 3:1, in every theme. On a coloured surface, text is white or a dark shade of that colour, never grey.
- Nothing scrolls sideways from 320px up: `minmax(0, 1fr)` tracks, `min-width: 0` on flex children, `width: 100%` instead of `100vw`, wide tables scroll inside their own box. Long names wrap with `overflow-wrap: break-word`. Figures, short labels and buttons get `white-space: nowrap` and enough room; never set `overflow-wrap: anywhere` on the page, it cuts them into letters.
- On touch screens targets are 44px, the main button 48px, 8px apart; with a mouse 32-36px is right. Never under 24px. The drawn icon may be smaller than its target.
- Every control has hover, visible keyboard focus, pressed, disabled and, when it waits, loading. The focus ring appears at once, 2px, and changes no size. Only clickable things react to the pointer, and nothing needs hover to be found.
- Every button and link you build does something and is a real `button` or `a`. In an existing project, report a control that looks dead; do not switch it off, it may be wired elsewhere. Button labels stay on one line: shorten them or stack the buttons.
- Meaning never sits in colour or position alone: add a word or an icon ("Past due", "Free", "Taken").
- Design empty, loading, error and very full, not only the perfect case. Say "Sent" or "Saved" only after it happened.
- **Say only what you were told.** No added day names, dates, deadlines, promises ("we reply in 5 days"), steps, brand names or conclusions the data does not show. When the screen cannot work without sample data, keep it plain and list it in your report.
- Full-height sections use `100svh`, never `100vh`.

## 4. Where the richness goes

- Keep the chrome plain (nav, buttons, borders, labels). Put colour and craft into one or two moments of content: the main chart, the product's real object, a real photo. Keep everything people need.
- One focus per view.
- Never replace removed decoration with the next trend: no glass, grain, noise, neon, bento, dithering or halftone dots, ASCII art, stacked see-through layers.

## 5. Colour

- One neutral ramp for every surface, border and text, all in one hue; a grey that drifts from warm to cool looks broken. No pure black page; white cards need a slightly tinted page. Three text roles: primary, secondary, muted (meta and captions only).
- One accent, about 5% of the screen: the primary action, the selection, the one number that matters.
- No hue-to-hue gradients, gradient text, glows, radial washes, blobs or neon borders. A gradient is allowed only as a small tone shift in one neutral, as a faint fade under the main chart line, or as an eased fade over a photo (several stops, never two).
- Semantic colours carry meaning only, toned down.
- Hairlines (dividers, card edges) are the text colour at 6-10% opacity. A field edge is its own border at 3:1, about 50% of the text colour. One depth cue per surface: an edge or a shadow, not both. Light theme: soft shadows on floating things only, tinted with the background when that is coloured. Dark theme: lighter surface steps instead of shadows, designed on its own, never an inverted light theme.
- Theme the small things too: text selection, caret, scrollbar.

## 6. Spacing and layout

- A 4px scale (4, 8, 12, 16, 20, 24, 32, 40, 48, 64). Space inside a group is smaller than between groups; a heading has twice the space above it as below.
- Compact beats airy wherever people work or decide: the main job shows in the first screen, fields 20-24px apart, field groups 32-40px. Short blocks that belong together sit side by side on a wide screen. Length is a cost.
- The answer the person came for is the first and strongest thing ("6 lockers to visit today"), then what is their own (their booking, their task). Never spend a card or a line on something already shown. A small fixed set (7 days, 4 filters) is fully visible, not cut off by a scroll.
- Equal things equal: one row height, gap and padding for siblings; fields side by side start on the same line, so hints go under the field. As few vertical edges as possible; icons in one column, numbers right-aligned.
- Vary card sizes; equal cards with the same kind of content read as a template. Most content needs no box; never a card inside a card.
- Separate sections with space or a surface step before lines or shadows; data tables keep their row lines.
- Long headlines and all reading text align left; centre only one or two short lines.
- One filled primary button per view; the other actions share one calmer style.
- Small screens: stack in reading order and simplify, do not shrink. Interface text at least 12px.

## 7. Typography

- A few sizes from a scale, headings at least 1.25 times the body. Weights 400 and 500 (600 at most), at most three.
- Choose a typeface for the subject, not by habit. Defaults that give a page away: Inter, Roboto, Open Sans, Poppins, Montserrat, Space Grotesk, Instrument Serif, Playfair. One family plus at most one partner with one job; mono only for code and figures.
- Sentence case, upright. No ALL-CAPS labels, no italic or coloured accent word in a headline.
- Letter spacing 0. Only headlines from 40px may go to -0.02em, never tighter.
- Reading text 16px, 60-75 characters per line, line height 1.5-1.7. Headings: `text-wrap: balance`, so no word is left alone on the last line.
- Figures use `tabular-nums`; codes use a slashed zero.

## 8. Components

- Radius by size (tag 4-6, input and button 8-10, card 12-16). Nested radius = outer minus padding, never below 4. Not everything is a pill.
- Icons: the project's one set, one size and stroke, in a text colour, without a tile behind them. No emoji or sparkles as icons, also on AI features. Drop icons that add nothing.
- No decorative tags ("New", "Beta", a category over a card). A small chip is fine when it shows a state the user acts on.
- Callouts, quotes and cards: a tint, space or a full outline, never a coloured bar on one side.
- The active nav item has full contrast and a thin marker; the others are dimmed but readable.
- `[hidden] { display: none !important; }` belongs in the base styles: a class with `display: flex` shows a hidden button again.
- Forms: a visible label above every field, help text under it; the error sits under its field and says what to type; a failed submit keeps what was typed.
- A logo is the real file, or the product name in plain type.

## 9. Data

- One main chart, clearly the biggest thing. Trend = line, comparison = bars, share = stacked bar or a list with bars, one goal = progress bar.
- One accent per chart; everything else neutral, with muted grid and labels. One number format per screen.
- Under a key figure or gauge, a short sentence says what it means for the user ("about 8 hours left").
- Stat card: a label, a big figure, a change with its reference ("+12% vs last month"). No sparklines, mini bars or icons inside.
- Never invent a number, quote, customer or logo: ask, or leave a marked gap. Samples in a mock-up look plausible and are consistent.

## 10. Motion

- Motion shows what changed after an action. The more often something is used, the less it moves: menus used all day and keyboard actions change at once.
- Animate only opacity, transform and colours, never size, position or `transition: all`. Ease-out `cubic-bezier(0.22, 1, 0.36, 1)`; hover and press 120-180ms, menus 160-220ms, all under 300ms; only a sheet or drawer (250-400ms) and the one entrance on load (300-500ms) may take longer. Exits are shorter than enters.
- Pressed is `scale(0.97)`. State changes are CSS transitions, so they can be interrupted.
- No loops on things that are not live, no bounce (only a list or sheet dragged by touch may spring), parallax, moving carousel or reveal on every section. At most one entrance on load, with the content visible without it.
- `prefers-reduced-motion`: no movement, but state changes still show.

## 11. Words on screen

- Titles name the thing, without a greeting. No exclamation marks anywhere, no full stop after titles, labels and buttons. Cut hype: seamless, powerful, robust, unlock, supercharge, AI-powered.
- Buttons are a verb plus the thing ("Export CSV"), never "Learn more", "Click here" or "Submit". An action keeps its name through the flow (Publish, then "Published").
- Errors say what went wrong and how to fix it, without codes, blame, apologies or jokes. Empty states say what will be here and offer the first step.
- One word for one thing everywhere. Say each thing once, inside one row too ("98% full", not "Full, 98% full"). No notes to yourself on the screen: no colour names, "(accent)", "(calculated)" or "(sample)" behind a label.
- Name things by what users understand, not by how the system works inside.
<!-- if part:skill-plain-writing -->
- For longer copy follow the `plain-writing` skill.
<!-- endif -->

## 12. Looks that say "generated"

Avoid unless the brief asks:
- Purple-to-blue, glows, grids or blobs behind the hero; cream paper with a serif and a clay accent; near-black with one neon colour.
- Identical rounded cards with an icon tile, a heading and two lines.
- Template chrome: a small label above every heading, sections numbered 01 02 03, "A · B · C" strings, code-style breadcrumbs, an arrow on every button, status dots that show no status, rows of trust avatars.
- Template test: swap in another product's name. If the screen still fits, it says nothing about this product.

## 13. Redesign or review

1. Render it and look at a screenshot, not only the code (if a browser tool is available).
2. List what is wrong against sections 3-12, each with where it lives.
3. Heavy problems get the full pass, light ones polish. A good screen gets "it is fine" plus the 2-3 refinements its user would notice; everything else goes in the report as a suggestion. Never change a good screen to make it different. Keep the sections, their order, names, links, fields and data.
4. Fix across the whole screen, one kind of problem at a time: use, spacing, colour, icons, words, type, layout, motion.
5. Render again, compare with the list, fix what remains. Report in a few lines.

## 14. New screen

Name the subject, the audience and the main job. Write a short plan: a neutral ramp plus one accent (hex values), type roles, the layout in one sentence, the one moment that gets the craft. Then ask: "does any part read like what I would make for any similar page?" and change that part.

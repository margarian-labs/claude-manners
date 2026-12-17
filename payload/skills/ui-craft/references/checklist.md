# Checklist: the small rules

Use at the end, when the structure is right. On an existing app the project's own system wins over taste here; fix what is broken, keep what is a choice. Working through this list is never the improvement itself.

## It has to work
- Text contrast 4.5:1 (3:1 from 24px up); icons, focus rings and field edges 3:1, in every theme. On a coloured surface text is white or a dark shade of that colour, never grey.
- Nothing scrolls sideways from 320px up: `minmax(0, 1fr)` tracks, `min-width: 0` on flex children, `width: 100%` instead of `100vw`; wide tables scroll inside their own box. Long names wrap; figures, short labels and buttons stay on one line (`white-space: nowrap`) with enough room. Never `overflow-wrap: anywhere` on the page.
- Small screens: stack in reading order and simplify, do not shrink. A small fixed set (7 days, 4 filters) is fully visible, not cut off by a scroll.
- Touch targets 44px, the main button 48px, 8px apart; with a mouse 32-36px. Never under 24px.
- Every control has hover, focus, pressed, disabled and, when it waits, loading. The focus ring is 2px, shows at once and changes no size. Nothing needs hover to be found.
- Every button and link you build works and is a real `button` or `a`.
- Meaning never sits in colour or position alone: add a word or an icon.
- Design empty, loading, error and very full. Say "Saved" or "Sent" only after it happened.
- `[hidden] { display: none !important; }` in the base styles. Full-height sections use `100svh`.

## Colour and depth
- Every surface, border and text grey comes from one ramp in one hue. Three text tones: primary, secondary, muted. No pure black page; white cards need a slightly tinted page.
- The accent covers about 5% of the screen. Status colours are toned down and mean one thing each.
- No hue-to-hue gradients, gradient text, glows, blobs, neon borders, glass, stacked see-through layers, grain, dithering, halftone dots or ASCII art. A fade over a photo is eased, with several stops.
- Dividers are the text colour at 6-10%. One depth cue per surface: an edge or a shadow. Shadows only on floating things, tinted when the background is coloured. Dark theme: lighter surface steps, not shadows.

## Type
- A few sizes from a scale, headings at least 1.25 times the body; weights 400 and 500, 600 at most. Interface text at least 12px.
- Sentence case, upright: no ALL-CAPS labels, no italic or coloured accent word in a headline.
- Letter spacing 0; only headlines from 40px may go to -0.02em.
- Reading text 16px, 60-75 characters per line, line height 1.5-1.7, left aligned. Headings use `text-wrap: balance`, figures `tabular-nums`.
- New design without a brand font: choose for the subject. Inter, Roboto, Open Sans, Poppins, Montserrat, Space Grotesk, Instrument Serif and Playfair give a page away.

## Components
- Radius by size: tag 4-6, input and button 8-10, card 12-16. Not everything is a pill.
- Icons: one set, one size and stroke, in a text colour, no tile behind them. No emoji or sparkles, also on AI features. Drop icons that add nothing.
- No decorative tags ("New", "Beta", a category over a card). A chip is fine when it shows a state the user acts on.
- Callouts, quotes and cards: a tint, space or a full outline, never a coloured bar on one side.
- Forms: a visible label above every field, help under it, the error under its field, and a failed submit keeps what was typed. Fields side by side start on the same line.
- A logo is the real file, or the name in plain type.

## Data
- Trend = line, comparison = bars, share = stacked bar, one goal = progress bar. One accent per chart, quiet grid and labels.
- A key figure has its label and what it is compared with ("+12% vs last month"). One number format per screen.
- Never invent a number, quote, customer or logo: ask, or leave a marked gap. Sample data is listed in your report.

## Motion
- It shows what changed after an action. The more often something is used, the less it moves; keyboard actions change at once.
- Only opacity, transform and colours, never `transition: all`. Ease-out `cubic-bezier(0.22, 1, 0.36, 1)`; hover and press 120-180ms, menus 160-220ms, sheets and the one entrance up to 500ms. Pressed is `scale(0.97)`.
- No loops, bounce, parallax or reveal on every section. `prefers-reduced-motion`: no movement, the state still changes.

## Words
- No greeting as a title, no exclamation marks, no full stop after titles, labels and buttons, no hype (seamless, powerful, unlock).
- Buttons are a verb plus the thing ("Export CSV"), never "Submit", "Click here" or "Learn more", on one line. An action keeps its name ("Publish", then "Published").
- Errors without codes, blame or jokes. Empty states say what will be here and offer the first step.
- One word for one thing everywhere, each fact once per row. Names as users say them, not as the system does. No notes to yourself on the screen ("(sample)", colour names).
<!-- if part:skill-plain-writing -->
- For longer copy follow the `plain-writing` skill.
<!-- endif -->

## Looks that say "generated"
Avoid in new designs unless the brief asks:
- Purple-to-blue; grids or blobs behind the hero; cream paper with a serif and a clay accent; near-black with one neon colour.
- Rows of identical rounded cards with an icon tile, a heading and two lines.
- Template chrome: a small label above every heading, sections numbered 01 02 03, "A · B · C" strings, code-style breadcrumbs, an arrow on every button, dots that show no status, rows of trust avatars.
- Swap in another product's name. If the screen still fits, it says nothing about this product.

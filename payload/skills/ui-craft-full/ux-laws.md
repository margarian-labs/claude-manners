# UX laws

Use when a flow feels slow, long or confusing: many options, long forms, waiting, checkout, onboarding, empty first use. These explain why; the rules in `SKILL.md` still say what to build. A law never justifies hiding a price, a cost or a way out.

## Choosing
- **Fewer options, faster choice (Hick).** One target action per screen, two at most. Split a long list into named groups, mark one sensible default, put rare options behind "More". Never hide an option people need every day.
- **About seven things in the head (Miller).** This is a limit on memory, not on menus: never make people remember a value from the last screen, show it. Group long numbers and codes in blocks of 3 or 4.
- **Someone carries the complexity (Tesler).** Before adding a field or a setting, ask if the software can work it out: city from the postcode, card type from the number, a default from last time.

## Reaching and finding
- **Big and near is fast (Fitts).** The main action is the largest target and sits where the hand or pointer already is: at the end of the form, in the row it acts on, in the lower half of a phone. Keep a dangerous action away from a frequent one.
- **People expect what they know (Jakob).** Logo top left leads home, search at the top, cart top right, settings under the avatar or last in the list. Spend originality on content, not on where the menu is.
- **Near means related (Proximity).** The gap inside a group is clearly smaller than the gap between groups, about half. A label sits closer to its own field than to the field above. Check again at phone width.
- **The different one is remembered (Von Restorff).** One thing per view may stand out by colour or size. With three highlights there is none.

## Waiting
- **Answer within 400ms (Doherty).** For a cheap action that can be undone (a like, a switch, a new order in a list) show the new state at once and take it back if the server refuses. Never for payments or deletion, and never write "Saved" or "Sent" before it is true.
- **0.1, 1 and 10 seconds (Nielsen).** Up to 0.1s feels instant and up to about 0.3s needs no sign of waiting. After that show that work is going on: a skeleton in the shape of the content, or the button's own loading state. From 10s show real progress, a way to cancel, and let people leave and come back.

## Finishing
- **Progress pulls (goal gradient, Zeigarnik).** Show how much is left ("Step 2 of 3") and count what people have already done. Save unfinished work and lead straight back to it. Never invent progress.
- **The end is remembered (peak and end).** Design the last screen: what happened, what comes next, when, and how to change it. Treat the worst moment (declined card, lost upload) with the same care: what was kept, what to do now.
- **Accept loosely, show strictly (Postel).** Take spaces in card numbers, phone numbers in any form, dates as people type them; tidy them yourself and show one format everywhere.

Sources: Nielsen Norman Group on Hick, Fitts, Jakob, proximity, peak-end, Zeigarnik and response times; Miller 1956; Kivetz, Urminsky and Zheng 2006; RFC 761. The 400ms figure is attributed to an IBM report of 1982; we read it only in later sources.

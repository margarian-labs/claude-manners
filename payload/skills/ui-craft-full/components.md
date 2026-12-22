# Components in detail

Use when you build or fix forms, dialogs, navigation, loading, messages, or an interface in several languages. Structure comes first (`SKILL.md` section 2), then these. Use the project's component library: its tested dialog, menu and date picker instead of your own.

## Forms
Start from these styles when the project has none. They keep fields in line, the gaps even on a phone, and hidden parts hidden:
```css
[hidden] { display: none !important; }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
legend { padding: 0; margin-bottom: 16px; }
.fields { display: grid; gap: 24px; }
.pair { display: grid; gap: 24px 16px; align-items: start; }
@media (min-width: 640px) { .pair { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.field { display: grid; gap: 6px; align-content: start; min-width: 0; }
.choices { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 144px), 1fr)); }
```
In a `.field` the order is always label, input, help or error. Space comes from `gap`, never from margins that a last child takes away. Make the choice columns wide enough for the longest label with its box and padding.
- From about eight fields on a wide screen, put a short intro (what it is for, what to have ready) beside the form, where it stays in view, instead of one narrow column on an empty page. On a phone that intro is two lines at most, so the first field shows at once.
- Offer every real choice: all seven days, unless the brief leaves some out.
- Ask only for what is needed now; the rest later or never. One column, short pairs (email and phone, amount and unit) side by side on wide screens, related fields together, a long new form in named steps with a way back. An existing form keeps its one save.
- Required or optional is written in words. Format help stands under the field from the start, not only in the placeholder, and only where people get it wrong.
- Check a field when the person leaves it, then live while they fix it. Never on the first letter.
- Check only what must be right. An address without a house number or a short name is valid.
- After a failed submit: say how many fields are wrong, link to each, focus the first, keep every value. Let people press the button and tell them what is missing; a button that is dead without a reason helps nobody.
- While sending: the button shows it and cannot be pressed twice. After: say what happened, show everything that was sent, then what comes next. If nobody told you the next step, say what the person can do now (print it, send another) and ask for the rest in your report.
- The right `type`, `inputmode` and `autocomplete`. Pasting always works. Passwords can be shown.
- A step with a time limit warns before it ends and offers more time.
- A button that does not send the form has `type="button"`.
- Input and button beside it have the same height. The border keeps its width in every state. The error takes the place of the hint; do not reserve an empty line under every field, it makes the form long.

## Dialogs, menus, tooltips
- First try it in place: edit in the row, open a panel, offer undo. A dialog is for a decision that cannot wait.
- Confirm only real loss. The question names the thing and the result ("Delete 3 invoices?"), the buttons name the action ("Delete", "Keep").
- Dim the page by 40-60%. Focus goes in, stays in and returns; Escape and the close button work; the page behind does not scroll.
- Menus and tooltips open above everything (popover or portal), never cut off by a parent. A tooltip only adds; it never holds the only copy of something needed.

## Navigation
- Every screen answers: where am I, what can I do, how do I get out. Each has its own address; back returns to the same place, scroll and filters included.
- Names say what is inside ("Invoices"), no umbrella words ("Resources"). Filter tabs carry their count when it helps to choose. Icons in the main navigation have labels.
- One pattern per level. The same place on every page. Breadcrumbs from three levels on.
- Something the person may not use: say why, or leave it out completely.

## Loading and messages
- Under 300ms show nothing. Then a skeleton with the size and shape of the content. Waiting inside a button shows in the button. Known length: real progress.
- Nothing jumps: reserve space for images, messages and late content; `scrollbar-gutter: stable` when a dialog hides the scrollbar; hover, focus and selection change no size; new banners lie on top; keep the place when items load above.
- Success shows where the person is looking (the label turns into "Saved"). A toast is for what they cannot see or can undo: 4-6 seconds, longer with a button, stops under the pointer. Errors stay until they are solved, next to their cause, with a way to try again.
- Offline and failed parts: keep what works, keep what was typed.

## Screen readers and keyboard
- Real elements first: `button`, `a`, `nav`, `main`, `label`, headings in order. ARIA only for what HTML cannot say.
- Icon-only buttons have a name. Pictures have alt text; decoration is hidden from screen readers.
- Errors while typing and results are announced politely without moving the focus; only a failed submit moves it, to the first wrong field. A count after typing is announced after a short pause.
- The tab order follows the order on screen. No keyboard traps. Hover content also opens on focus and tap. When a button disappears after use, move the focus to the result beside it.

## AI features
- Say what is written by AI, where the reader could mistake it. Show the answer as it is written. Let people stop, try again, edit and undo.

## Other languages
- Leave room: translations run about a third longer. No fixed widths, no text in pictures, no sentences glued from pieces; plurals, numbers and dates from the platform's language functions.
- Choose fonts drawn for the script, with real weights, and check that they load. Arabic, Hebrew, Chinese, Japanese, Korean, Armenian and others never fall back by accident. No faked italic or bold, no letter spacing in Arabic, more line height (1.6-1.8) where letters are tall.
- Changing case follows the language: `lang` on the text for CSS, the locale in code (Turkish i becomes İ). Never change the case of ids, keys or addresses.
- Right to left: `dir` and `lang` on the root, logical properties (`margin-inline-start`, `text-align: start`). Arrows and progress turn around; logos, media buttons, clocks and code do not. Wrap foreign words and numbers in `bdi`.

## Speed people feel
- Pictures at the size shown, never wider than their box (`max-width: 100%`), modern formats, lazy below the first screen. Only the fonts the first screen needs, with a fallback of similar width.
- Typing and scrolling never wait for heavy work.

## Small layout faults
- One scroll area per view; no scrolling box inside a scrolling box, except a wide table.
- Fixed bars never cover content or a focused field: give the scroll area padding and `scroll-padding`.
- Cut text ends with an ellipsis and can be read in full somewhere.
- Each control sits next to what it changes.
- A row highlight sticks out past the text, so text never jumps when a row becomes active.

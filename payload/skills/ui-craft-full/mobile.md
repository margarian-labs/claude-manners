# Mobile

Use for phones and tablets, in the browser or native. The app's own design system and the platform's habits win over taste here. The general rules in `SKILL.md` still apply.

## Broken without these
- **Keyboard:** the focused field and its button stay visible above the on-screen keyboard.
- **Safe areas:** fixed bars and buttons clear the notch, the home indicator and the status bar: `viewport-fit=cover` in the viewport tag plus `env(safe-area-inset-*)` (without the tag the value is 0). Scrolling content gets the same padding, so the last item is not hidden behind a bar.
- **Height:** full-screen sections use `100svh`, so a hiding address bar moves nothing. Only an app shell with its own bottom bar uses `100dvh`.
- **Zoom stays on.** Inputs are 16px or larger, because smaller ones make iOS zoom in; never block zoom to fix that.
- **Back works.** Keep edge swipe, Android's back gesture and the browser's back button. Every screen can be left.
- **No gesture-only actions.** Swipe, long press and drag always have a visible button too.
- **No hover.** Put hover styles behind `@media (hover: hover) and (pointer: fine)`; show on touch what hover would reveal.
- **Text grows.** Layouts survive large system text: sizes in rem, sp or iOS text styles, boxes that grow with their content.
- **Rotation and split screen** clip nothing. Lock the orientation only for a clear reason.

## Reach and touch
- Main action in the lower half, full width or nearly, 48px or taller. A fixed bar at the bottom appears when there is something to do, not as a dead button that covers the list. Destructive actions away from the thumb's path.
- 44pt on iOS, 48dp on Android, 8px apart. A 20px icon gets its target from padding.
- Pressed feedback on touch down, within 100ms; the action fires on release.
- `touch-action: manipulation` on controls; `pan-y` on a carousel, so the page still scrolls; `none` only on a real drag surface.
- `user-select: none` on controls only, never on the page. Turn the grey tap flash off only when you show your own pressed state.
- `overscroll-behavior: none` on the page when pull-to-refresh gets in the way of an app screen; do not block it with a touch listener.
- One gesture per area. Main content scrolls vertically; nothing fights the system's edge swipes.
- Haptics: once, for success, an error or a snap, always together with something visible. Never on scroll.

## Layout
- One column, 16px side padding (12px under 360px). One main thing per screen, the rest one tap away. What is already theirs (next booking, open order) sits on top with its action, and its key fact ("Friday 17:00") is the largest text after the title.
- Tab bar: 2-5 places, icon and label, never actions, only on top-level screens. One way of navigating per app.
- A week, a few tabs or filters fit the width completely: seven days are seven equal columns, with a mark on the days that hold something of theirs. Scroll sideways only through long sets, with the next item clearly cut.
- Filters, sort and extra options open in a bottom sheet. A sheet closes by swipe, button and back.
- Settings are grouped lists, not stacks of cards.
- Choices say their state in words ("Taken", "Yours") under clear column names; one that can be tapped at once says the action ("Book"). A day strip can show how much is free per day. Times and ranges stay on one line.
- Tables become a list of rows with the 2-3 values people compare, or scroll inside their box with the first column fixed.
- In landscape, rearrange (two columns, wider side padding) instead of stretching. Layout follows the width, not the device model. What matters on the desktop also works here.
- On Android one floating button per screen at most, for the main action only.
- Tablets get their own layout (list beside detail, a side rail instead of the bottom bar), never a stretched phone.
- Charts: fewer ticks, upright labels, the key value written out.

## Typing
- The right keyboard: `type="email"`, `type="tel"`, `inputmode="numeric"`, `autocomplete` on every field it knows, one-time codes included.
- Choose instead of type where there are few options. One column of fields, labels above.
- `enterkeyhint` names the next step (next, search, send).

## Native feel
- Use the platform's own controls, icons, type roles and back behaviour: Material 3 on Android, system components on iOS. Theme them, do not rebuild them, and do not move one platform's idioms to the other.
- Colours come from semantic roles, with a dark value for each; the status bar follows the theme (`theme-color` per scheme on the web).
- A list stretches past its end and springs back. That and a dragged sheet are the only places for a spring with bounce.

## Speed
- First screen fast: nothing heavy on launch. Long lists reuse their rows. No heavy work in scroll or drag handlers. Avoid big blurs on cheap phones.

## Check
At 320, 375 and 430 wide, once in landscape, with the keyboard open and with large text. Touch feel and speed can only be judged on a real phone, in a release build: say so if you had none.

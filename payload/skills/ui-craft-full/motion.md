# Motion

Use when you add or fix animation, transitions or gestures. `SKILL.md` section 10 has the base values; this file adds the rest. The project's own motion tokens win.

## Should it move at all?
1. How often is it seen? 100 times a day, or started from the keyboard: no animation. Tens of times a day: nearly none. Now and then: normal. Once: there is room for a moment.
2. What does it explain? Where something came from, what changed, what is connected. "It looks nice" is not an answer on a screen people work in.
3. Reading text, figures and data keep still.
4. A bad animation is fixed, not just deleted, when it explains a jump the user would otherwise lose track of.

## Never in the way
- The state changes on the click; the animation only shows it. Input works during the movement, and a second click is never lost.
- Everything can be interrupted: a new movement starts from where the element is now, not from the start. So use CSS transitions or springs, not keyframes, for toasts, toggles, menus and anything dragged.
- Nothing is hidden until a script runs. Use `@starting-style`, or hide only under a class the script sets.
- Focus rings do not animate.
- What has faded out takes no clicks (`visibility: hidden` after the fade).

## Values
| What | Time | How |
| --- | --- | --- |
| Hover, press | 120-180ms | colour or a surface step; press `scale(0.97)` |
| Menu, tooltip, popover | 160-220ms | from its trigger, scale 0.95 to 1 |
| Dialog | 200-250ms | stays centred, scale 0.96 to 1 |
| Sheet, drawer | 250-400ms | leaves the way it came |
| Page entrance on a website | 300-500ms | once |

- Ease-out for coming and going; `ease-in-out` only for something that moves from A to B on screen; linear only for progress and spinners.
- Start from scale 0.9-0.97 plus opacity, never from 0. Move 8-16px, not 40.
- Leaving is faster and simpler than coming, all at once.
- One effect per element, one or two moving things per view.
- Stagger a list by 30-50ms, at most six items, only the first time, by importance.
- Tooltips wait about 800ms on hover, appear at once on focus, and the next one nearby appears at once.

## Good moves
- **Grow the same element** into its new state (a card into its detail) instead of swapping it for another.
- **Swap an icon** with opacity, scale 0.8 to 1 and a blur of 2-5px, so it reads as one thing changing. Blur only on small things.
- **Success:** a drawn check and one pulse, once, where the user is looking.
- **Reveal with a mask or wipe:** one entrance on a website, never in apps or dashboards.
- **Tabs:** slide the marker; move text colour with a clip so that nothing flickers.
- **Numbers:** let digits roll only when the change itself is the news.
- **Overlapping things** (an avatar stack) fade as one group, not one by one.
- **Theme change:** an even, short fade of colours.

## Dragging
- The element follows the finger one to one, from the point where it was grabbed. Position is set directly; a spring starts only on release, with the speed of the finger.
- A quick flick counts as much as distance. Near an edge it resists more and more instead of stopping dead.
- Bounce only after a drag on touch screens. Menus, dialogs and everything else never overshoot.
- Ignore a second finger during a drag. Declare the axis, so vertical scrolling keeps working. Escape or letting go early puts it back.

## Smooth
- Aim for 60 frames per second on a mid-range phone; under 24 it looks broken: remove the effect.
- Only `transform`, `opacity` and colours; a small `clip-path` or `filter` change on a small element is the one exception. Animated blur stays under 20px; for moving shadows fade a second layer.
- Set per-frame values on the element itself, not on a CSS variable of a parent and not through framework state.
- `will-change` only on the element that moves, only when you saw a problem.
- `IntersectionObserver` instead of scroll listeners.
- React with a motion library: check that it animates `transform` outside the render loop. React Native: Reanimated on the UI thread, the native stack for screen changes.

## Reduced motion
Under `prefers-reduced-motion: reduce` drop movement, springs, parallax and whole sequences; keep short fades and colour changes that explain a state. Nothing flashes more than three times a second. What moves by itself longer than 5 seconds has a pause button.

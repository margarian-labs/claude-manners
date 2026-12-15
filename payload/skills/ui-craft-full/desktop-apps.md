# Desktop apps

Use for windowed apps on Windows, macOS or Linux: Electron, Tauri, native. People work in them for hours, with mouse and keyboard, beside other windows. The platform's habits win over web habits.

## Window
- Design for the space the window has, not the screen. It works from about 800 x 600, and has a minimum size under which nothing gets unusable.
- Making it bigger shows more (rows, columns, detail), not bigger things. Use the full window, not a narrow web page in the middle. Only reading text and settings keep a maximum width.
- Remember size, position, open panels and the last place. Check that the saved position is still on a connected screen.
- With your own title bar: empty space drags the window, double-click maximises, right-click opens the system menu, the system's window buttons stay in place and visible. About 32px tall on Windows. Leave room for the macOS buttons on the left.

## Keyboard
- Everything can be done without a mouse. Tab order follows reading order; a group (tabs, toolbar, radio buttons, list) is one stop with arrow keys inside.
- Standard shortcuts keep their meaning: copy, paste, undo, find, save, new, close, settings. Command on macOS, Ctrl elsewhere. Show the shortcut in the menu and the tooltip.
- Enter does the main action, Escape closes or cancels, also during a drag. F6 moves between main areas in big Windows apps.
- A shortcut is never the only way to do something.

## Mouse
- Dense is fine: rows 28-32px, controls 28-36px, targets never under 24px. Offer a roomier density when touch is likely.
- Hover may add (row actions, a tooltip with name and shortcut) but never hides the only way.
- Right-click opens a menu with the actions of that item; the same actions exist elsewhere too.
- Select like the system: click, Ctrl or Command click, Shift click, Select all, Delete.
- Drag where it is natural (reorder, files into the window, split panels). Show where it will land, with a drop area big enough to hit, and offer another way too.

## Where commands live
- Few commands: a toolbar. Many: a menu bar, plus a command palette for people who type. On macOS the menu bar always exists and holds every command.
- A command that is not possible now is dimmed, not gone.
- Undo for everything that can be undone. Ask only before real loss.

## Windows and dialogs
- Everything works in one window; a second window is a convenience. Closing one leaves the others open.
- A dialog blocks only when the answer is needed now. It opens centred over its window, buttons name the action, Escape is the safe way out. On Windows the main button comes first, on macOS last.
- Long or repeated work belongs in a panel beside the content, not in a dialog.
- A problem with one field shows at that field.

## Settings
- Their own page or window, at the place the platform expects. Each change applies at once, without a Save button. Switch for on and off, radio buttons for up to five choices. Good defaults instead of more options.

## Background and notifications
- Say clearly whether closing the window quits the app or leaves it in the tray. The tray menu has Open and Quit.
- Notify only about something the person waits for or must act on, never to advertise. Respect focus mode, group many into one, at most three buttons, and the same action exists in the app.

## Feel
- Use the system font for dense working screens unless the product has its own. Follow the system's theme and accent where the platform does.
- Opens in under a second or shows its frame at once. Motion shorter than on the web, mostly none.
- Offline is a normal state: keep working, save locally, say what is not synced.

## Check
At the minimum size, half a screen, full screen on a large monitor, at 100% and 150% scaling, light and dark, once with the keyboard only.

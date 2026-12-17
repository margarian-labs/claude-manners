# Angular Material

Use when the project uses Angular Material. Material stays; its default look does not have to. The structure of the screen comes first (`SKILL.md` section 3), this file is for the theme and the choice of components.

Names of theme functions, mixins, tokens and attributes differ by version, and this guide was not checked against the docs or any version. Before you write any of them, look it up in the installed package: `node_modules/@angular/material/` (its `_index.scss` files, and `package.json` for the version). Never write a name from memory. If the package is not installed, use only names the project's own styles already use, and put the rest in your report.

## Find out first
1. The version in `package.json`.
2. How the app sets its theme. Search the styles for `mat.`, `define`, `theme`, `--mat-` and `--mdc-`.
   - An older theme builds palettes and passes them to theme mixins (often called Material 2).
   - A newer one sets design tokens as CSS variables (Material 3).
   - Stay in the system the app has. Moving to the other one is a migration: suggest it, do not start it.
3. What fights the theme: `::ng-deep`, `.mat-mdc-` or `.mdc-` classes, `!important`, colours typed into component styles. Count them and put them in the report. Replace only those the screens you work on need.

## Change the theme in this order
Each step reaches every screen, so do them once and in one place. Check two other screens after each.
1. **Type.** Set the app's font and a few clear sizes. Default sizes are often close together; make page title, section title, body and detail clearly different.
2. **Density.** Work screens get compact tables, fields, buttons and lists through the density setting, not through heights in component styles. Where the app is used by touch, keep 44px targets.
3. **Surfaces.** A quiet page colour, plain content areas, hairlines instead of shadows. Shadows stay on menus, dialogs and things that float.
4. **Radius.** One small set for fields and buttons, cards, dialogs. Use the shape tokens if the version has them.
5. **Colour roles.** The brand colour is for the main action, the selection and focus. A toolbar in full brand colour takes the attention from the content: a plain surface with the logo is often better, if the brand allows it.

If one component needs its own look, use the override mixins or tokens the installed version offers for it. If there are none, wrap it in a component of your own.

## What makes an app look like default Material
- A shadowed card around everything, also around a single table. Remove the card, keep a heading and space.
- Several filled buttons in a row. One filled, the next outlined or plain text, the rest in a menu.
- Field styles mixed in one app. One appearance everywhere; `outline` is easy to read in dense forms. An empty hint line under every field stretches a form: look for the setting that makes that space dynamic.
- A tall coloured toolbar, then a title, then tabs, then a card title. Keep one header line.
- Icon buttons in every row without words. One visible action with a word, the rest in a row menu; icon-only buttons have a name for screen readers.
- A snackbar for every result. Show success where the person is looking; errors stay next to their cause.

## Which component for which job
| Job | Use | Not |
| --- | --- | --- |
| Compare many records | table with sort, sticky header, quiet row lines | a grid of cards, an expansion panel per record |
| Look at one record and go on | a side panel beside the list | a new page or a dialog for every row |
| Edit one or two values | in the row, or a small panel | a dialog with ten fields |
| A decision that cannot wait | dialog | snackbar |
| Choose one of 2-5 | radio buttons or a button toggle | select |
| Choose one of many | autocomplete | a select with 100 entries |
| Filter that is on | removable chip | a hidden field in a closed panel |
| On or off, at once | slide toggle | checkbox with a Save button |
| Parts of one record | tabs, when people need one at a time | tabs inside tabs |

## Keep it working
- Reactive forms, validators, `formControlName`, `matSort`, `matColumnDef`, paginator and data source connections, structural conditions and test ids stay as they are when you move a part.
- Moving content into a tab, menu, dialog or expansion panel can change when it is created and loaded. Check that its data and its errors still appear.
- The panel of a dialog, menu or select is drawn outside your component: component styles do not reach that panel. Use its panel class option and the theme.
- Build the app and run the tests of the components you changed; if that is not possible, say so. Look at the light and the dark theme, if there are two.

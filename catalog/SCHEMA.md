# Catalog format (version 2)

One JSON file per part: `catalog/<id>.json`. One JSON file per question: `catalog/questions/<id>.json`. The sync engine reads both. The validator is `sync/lib/catalog.mjs`: an entry that passes `validateEntry` and a catalog that passes `validateCatalog` is valid. Write nothing that the validator would reject.

Rules that hold everywhere:
- No em dash and no en dash anywhere in a catalog file. Use a hyphen, a comma or a new sentence.
- Every key is required and the keys must come in exactly the order below. The only optional key is `condition`. Unknown keys are rejected. The old version 1 keys are rejected too (see the end of this file).
- Texts are plain sentences for a person who does not know the tool. Say what happens, not how it is built.
- Never invent token numbers. Leave `null` with `"not measured yet"`; the estimator (`owner/estimate-tokens.mjs`) writes numbers.

## Example

```json
{
  "id": "skill-clarify",
  "title": "Clarify",
  "question": "planning",
  "parent": null,
  "level": "recommended",
  "default_ticked": false,
  "card": {
    "what": "A skill that asks the questions you did not know were open before a big task starts.",
    "when": "Before a large or vague task, when you say clarify or when Claude sees open choices.",
    "gain": "Fewer wrong turns: the open choices are settled before any work is done.",
    "cost": {
      "tokens_always_on": { "value": null, "how": "not measured yet" },
      "tokens_on_use": { "value": null, "how": "not measured yet" },
      "disk": "Not measured",
      "installs": [],
      "network": "None",
      "writes_to_projects": []
    },
    "example": "You say: build a login page. Claude first asks which sign-in methods you want and what happens after a failed login."
  },
  "use_when": "The user starts a large or vague task, or says clarify, grill me or ask me first.",
  "always_on": null,
  "needs": [],
  "files": [
    { "src": "payload/skills/clarify", "dest": "skills/clarify", "mode": "managed" }
  ],
  "settings": [],
  "mcp": [],
  "plugins": [],
  "values": [],
  "user_steps": [],
  "machine_steps": [],
  "verify": ["test -f \"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills/clarify/SKILL.md\""],
  "license": null
}
```

## Key order

```
id, title, question, parent, level, default_ticked, [condition], card, use_when, always_on,
needs, files, settings, mcp, plugins, values, user_steps, machine_steps, verify, license
```

`condition` sits right after `default_ticked` when it is present. Anywhere else it is an error.

## Fields

- `id`: kebab-case, the same as the file name, and one of the fixed part ids in the table below.
- `title`: non-empty, at most 60 characters.
- `question`: one of the 14 question ids, or `core`, or `outside`. The id must be listed under that question in the table below.
- `parent`: `null`, or the id of another part in the same question whose own parent is `null`. A part with a parent is shown only after its parent is chosen. One level only. A part cannot be its own parent.
- `level`: `core`, `recommended` or `optional`. `core` if and only if `question` is `core`. `bypass-mode` must not be `recommended`.
- `default_ticked`: `true` or `false`. `true` is allowed only for `setting-utf8`, `update-check` and `orchestration`.
- `condition` (optional): `null` or one line of at most 80 characters, for example `"1M model only"`. The engine does not check it. The sync skill asks the person whether it applies before it offers the part. Left out means no condition.
- `card`: what the person sees before choosing. Exactly these keys in this order:
  - `what`, `when`, `gain`: non-empty plain sentences, at most 160 characters each.
  - `cost`: exactly these keys in this order:
    - `tokens_always_on` and `tokens_on_use`: `{ "value": <finite number or null>, "how": <text> }`. `how` is one of `"measured /context"`, `"estimated chars/2.6"`, `"estimated chars/4"`, `"not measured yet"`. When `value` is `null`, `how` must be `"not measured yet"`.
    - `disk`: non-empty, at most 100 characters, for example `"About 40 KB"` or `"Not measured"`.
    - `installs`: 0 to 6 items, each non-empty and at most 60 characters: extra programs the part needs (Python, ffmpeg, uv, lit, npm globals).
    - `network`: non-empty, at most 100 characters. Write `"None"` if there is none.
    - `writes_to_projects`: 0 to 6 items, each non-empty and at most 80 characters: anything the part writes into a project (`.brainstorm/`, `DESIGN.md`, research notes).
  - `example`: `null`, or a non-empty text of at most 320 characters.
- `use_when`: one non-empty line (no line break), at most 200 characters. A concrete trigger for the index (what the person says or does), not a topic.
- `always_on`: `null`, or a relative repo path (no `..`, no drive, no leading slash) to a `.md` file with the part's always-on lines.
- `needs`: conditions checked before the part is shown. Allowed forms only: `windows`, `macos`, `linux`, `second-profile`, `memohopper-connected`, `fable-access`, `haiku-access`, `part:<id>`, `plugin:<name>`, `cmd:<executable>`, `claude>=<version>`. `part:<id>` must name another part that exists in the catalog.
- `files`: list of `{ src, dest, mode }` in that key order.
  - `src`: relative repo path (a file or a folder).
  - `dest`: relative to the Claude config dir (`~/.claude`). Allowed: anything under `claude-manners/` except `claude-manners/state/` and `claude-manners/backups/`; anything under `skills/<name>/` (or the folder `skills/<name>` itself); `agents/<file>`. Never allowed: `rules/...`, `settings.json`, `.claude.json`, `..`, absolute paths, drive letters, the old `{memory_dir}` form. The engine itself owns `rules/claude-manners.md`, the state folder and the backups folder.
  - `mode`: `managed` (the engine owns the file, replaces it on update, restores it on rollback), `rendered` (managed, and `values` are filled in), `seed` (written once if absent, then it belongs to the person; never updated or rolled back).
- `settings`: relative repo paths to settings fragment files. Each must end in `.json`. They are merged into the person's `settings.json`.
- `mcp`: list of `{ "name": "...", "config": { ... } }`. Secrets only as `${ENV_VAR}`.
- `plugins`: list of `{ "name": "...", "marketplace": "owner/repo" }`. Installed from their marketplace, nothing is shipped.
- `values`: typed fill-ins, see the next section.
- `user_steps`: list of non-empty plain sentences: steps the person does alone (making a bot, creating a key).
- `machine_steps`: list of `{ run, undo, ask, [skip_if] }` in that key order, the first three non-empty strings. They cover anything outside the Claude config dir (a global install, a scheduled task, a user environment variable). `run` is the command. `undo` is the command, or a plain instruction, used when the part is removed. `ask` is the plain question shown before it runs, for example `"Install puppeteer-core with npm install -g?"`. `skip_if` is optional and has the form `cmd:<exe>` (as in `needs`): when that command is found on the PATH, the step is left out of the plan and is not run. Never run in test mode.
- `verify`: list of non-empty commands that must exit 0 after install. They run in the config folder on the installed copies (`$CLAUDE_CONFIG_DIR` is a shell variable: programs a command starts see it only when it was already exported). A part with hooks needs at least one command that runs a hook, not only `node --check`. The clone is in `$CLAUDE_SETUP_REPO`, for test input only.
- `license`: SPDX id for third-party content, else `null`.

## Typed values

Each item of `values` has these keys in this order. `min`, `max`, `whole`, `silent` and `detect_dirs` are optional.

```
key, type, default, ask, target, [min], [max], [whole], [silent], [detect_dirs]
```

- `key`: letters, digits and underscores, not starting with a digit, for example `PLANNER_MODEL`. It is also the name in `{{KEY}}` placeholders.
- `type`: `string`, `number` or `list`.
- `default`: must have the type. `string`: a string (may be empty). `number`: a finite number. `list`: a list of non-empty strings (may be empty).
- `ask`: non-empty plain question shown to the person.
- `target`: exactly one of these three shapes.
  - `{ "file": "<dest>" }` or `{ "file": "<dest>", "frontmatter": "<key>" }`. The value fills a file. `<dest>` must be allowed as a `files` dest and must equal the dest of a `files` entry of the same part with mode `rendered`, or lie inside such a folder entry (it starts with that dest plus `/`). Without `frontmatter`: `{{KEY}}` placeholders in a `.md` or other text file are filled; in a `.js` file the line `const KEY = <value>;` is replaced with the value written as a JSON literal (a string whose trimmed text starts with `[` or `{` is read as JSON and written back as a literal). With `frontmatter`: that frontmatter key of the file is set to the value's text.
  - `{ "setting": "/json/pointer" }` or `{ "setting": "/json/pointer", "map_to": "<text>" }`. The value is written to the person's `settings.json` at that JSON Pointer (RFC 6901), for example `/cleanupPeriodDays`, `/env/PYTHONUTF8`, `/skillOverrides`. The pointer must start with `/`, must have no empty step, must use `~` only as `~0` or `~1`, and must not start with `/hooks` or `/statusLine` (those come only from fragments). `map_to` is allowed only when `type` is `list`: each list item becomes a key of an object whose value is `map_to`. Example for `skillOverrides`: the items map to `"off"` or `"user-invocable-only"`.
  - `{ "always_on": true }`. `{{KEY}}` placeholders are filled in the part's `always_on` markdown text. The part's `always_on` must not be `null`.
- `min`, `max`: only when `type` is `number`. Finite numbers, `min` at most `max`. Input outside the range is rejected.
- `whole`: only when `type` is `number`. `true` means the value must be a whole number.
- `silent`: `true` keeps the default without asking during install or update; the value can still be set with `--values key=value`. Default `false`.
- `detect_dirs`: only when `type` is `string`. A non-empty list of relative folder paths under the home folder, written with `/`. When the engine asks for the value, it offers the listed folders that exist as directories (in the listed order, at most 4), or `Desktop/Projects` if none exist, as `options` of the question.
- A number `default` must satisfy `min`, `max` and `whole`.
- Two definitions in one part may share a `key` (one value written to two files) only if `type` and `default` are equal. Two different parts that use the same `key` must use the same `type`.

How a value turns into text for `{{KEY}}`: a string as it is, a number as its digits, a list as its items joined with a comma and a space.

Typed fill in settings fragments: when a string in a fragment is exactly `{{KEY}}` (nothing else in the string), the typed value replaces it, so a number stays a number and a list stays a list. When `{{KEY}}` sits inside a longer string, the text form is used.

Values with a `setting` target become extra settings: a nested object built from the pointer. A list with `map_to` becomes `{ "<item>": "<map_to>", ... }`. An empty list writes nothing. A list without `map_to` writes the array.

Input is coerced to the type: a string by `String(v)`; a number must be finite and satisfy `min`, `max` and `whole`; a list may be an array of strings, a JSON array text, or a comma separated text (items trimmed, empty items dropped). Input that does not fit is refused with an error that names the key.

## Questions and parts

The questions, in the order the person sees them, and the part ids in each. The ids are fixed: adding, removing or renaming one needs the owner's decision.

| question | parts |
|---|---|
| `core` (no file, always installed) | `core`, `sync-engine`, `compact-window` |
| `outside` (no file, asked outside the questions) | `update-check`, `contribute` |
| 1 `planning` | `skill-clarify`, `orchestration` |
| 2 `long-sessions` | `compact-recovery`, `compact-summary`, `handoff` |
| 3 `away-mode` | `away-mode`, `bypass-mode` |
| 4 `coding-skills` | `skill-systematic-debugging`, `skill-test-driven-development`, `skill-research`, `tidy` |
| 5 `work-habits` | `habit-plan-mode`, `habit-use-skills` |
| 6 `answer-style` | `style-short`, `style-no-dashes` |
| 7 `writing` | `skill-plain-writing`, `skill-pr-description` |
| 8 `design` | `skill-ui-craft`, `skill-ui-craft-full`, `skill-readable-pages`, `skill-real-design`, `skill-design-md` |
| 9 `extra-abilities` | `plugin-playwright`, `skill-video-analysis`, `skill-liteparse` |
| 10 `terminal-look` | `status-line`, `jq`, `fullscreen`, `session-names` |
| 11 `sessions` | `inbound-sessions`, `remote-control` |
| 12 `cc-settings` | `setting-utf8`, `setting-no-cron`, `setting-transcript-days`, `setting-worktree-fresh`, `skill-overrides` |
| 13 `your-setup` | `two-accounts`, `memohopper` |
| 14 `security` | `skill-security`, `skill-security-full`, `plugin-claude-security`, `tool-skillspector` |

The catalog is complete when it holds all 47 ids. A part with a `parent` must sit in the same question as its parent, and the parent must have `parent: null`. For example `bypass-mode` has `parent: "away-mode"` and `jq` has `parent: "status-line"`.

## Question files

`catalog/questions/<id>.json`, one per question, 14 in all. Keys in this order:

```
id, title, order, kind, intro, condition
```

- `id`: one of the 14 question ids; the same as the file name.
- `title`: non-empty, at most 40 characters.
- `order`: a whole number from 1 to 14, unique across the folder (the numbers in the table above).
- `kind`: `yes-no`, `multi` or `one-of`. `yes-no`: first a yes or no for the question; after a yes the parts that have a parent or are listed below the first part are offered as a multi-select. For `design` and `security` the yes-no comes first and then a multi-select over their parts. Before that yes-no the sync tool asks its pack question (None, Minimum or Full): UI/UX with the flag `--ui`, Security with `--security`. For `away-mode` the yes-no is for the part `away-mode`, then `bypass-mode` is offered (its parent is `away-mode`). `multi`: the person ticks any parts. `one-of`: the person picks at most one (for `sessions`: none, this PC only, or all sessions).
- `intro`: non-empty plain sentences, at most 200 characters.
- `condition`: `null`, or a plain text of at most 80 characters. A question level condition; the engine does not evaluate it. All 14 files use `null`.

The question files are already written. Part authors do not edit them.

## Folder layout and what the engine owns

Paths in `dest` are relative to the Claude config dir (`~/.claude`, or `CLAUDE_CONFIG_DIR`).

- `claude-manners/` is the guest folder. Parts put files in `claude-manners/hooks/`, `claude-manners/tools/` and `claude-manners/scripts/`. The engine ships itself in `claude-manners/sync/`.
- `claude-manners/state/` and `claude-manners/backups/` belong to the engine: state, `parts.json` (the list of installed part ids that hooks read) and run backups. No part may write there. Hooks may keep their own runtime files in `claude-manners/state/` but a catalog `dest` there is rejected.
- `rules/claude-manners.md` is the one rules file. The engine writes it (header, core text, each chosen part's `always_on` text and the index built from `use_when`). No part may write there.
- Order inside `rules/claude-manners.md`: the header, then the text of the `core` part (its `always_on` is `payload/core/core.md`), then the `always_on` text of every other chosen part in the order of the part id table above, then the index. The core text is the `core` entry's own `always_on`; the engine adds only the header and the index itself. By convention a part's `always_on` file is `payload/always-on/<part-id>.md`.
- `skills/<name>/` and `agents/<file>` hold skills and agents. If a skill folder or agent file of that name exists and is not recorded as ours, the engine skips that part and tells the person.

## Conditional text in markdown

Every shipped `.md` file (mode `managed` or `rendered`, not `seed`) and every `always_on` file may hold conditions that depend on which parts are chosen. Directives are HTML comments:

- `<!-- if part:a -->` keeps the lines up to the matching `<!-- endif -->` only when part `a` is chosen.
- `<!-- if part:a,part:b -->` keeps them only when both are chosen (and).
- `<!-- if !part:a -->` keeps them only when `a` is not chosen. It can be mixed in a list: `part:a,!part:b`.
- Blocks may be nested. Spaces inside the comment do not matter. A directive alone on its line is removed with its line break.
- Conditions are resolved first, then `{{KEY}}` values are filled in.

Two small examples:

```
<!-- if part:status-line -->
The status line shows the usage figures.
<!-- endif -->
```

```
Say -away to leave.<!-- if part:bypass-mode --> Bypass mode skips permission prompts.<!-- endif -->
```

This works in `.md` files only. It is not applied in `.js`, `.sh`, `.json` or any other file type; hooks decide at run time from `claude-manners/state/parts.json` instead. Directives are also processed inside code fences. An `if` without `endif`, an `endif` without `if` and an unknown term are errors.

## Pitch lines

`catalog/cards/pitches.json` holds one short line per part. Setup questions show it on the part's card. Format: one JSON object, `{ "<part id>": "<pitch>" }`, with a pitch for every part and no other keys. A pitch is at most 70 characters, in plain words, with no em or en dash. The step "pitch lines valid" in `node owner/check.mjs` fails otherwise.

The file lives in `catalog/cards/`, not inside the part files, because older sync tools read only `catalog/*.json` and reject any field they do not know: a new field in a part file would make them skip that part.

## Before lines

`catalog/cards/before.json` holds one line per part saying what Claude Code does without the part. Format: one JSON object, `{ "<part id>": "<one line>" }`, with a line for every part and no other keys. A line is not empty, is at most 70 characters, and has no em or en dash. The step "before lines valid" in `node owner/check.mjs` fails otherwise. After a sync the line is shown as Before in the table; After is the pitch.

## Change rows

`catalog/cards/changes.json` holds, per release tag (for example `v1.4`), a row for each installed part whose behavior changed in that release. Format: `{ "<tag>": { "<part id>": { "before": "...", "after": "..." } | "no visible change" } }`. A row is either the text `no visible change` or an object with exactly the keys `before` and `after`; each is not empty, is at most 70 characters, and has no em or en dash. Unknown part ids are allowed. The release refuses a tag when a part changed and has no row. The step "change rows valid" in `node owner/check.mjs` fails on a bad row.

## Removed version 1 keys

These keys are rejected: `group`, `summary`, `benefit`, `solves`, `use_cases`, `details`, `use`, `trigger`, `rules`, `drop_settings`, `quality`, `risk`, `ask_alone`, `cost_note`, and `tokens_always_on` / `tokens_on_use` at the top level (they live in `card.cost`). The `{memory_dir}` form in `dest` is gone, and `dest` can no longer point into `rules/`, `state/` or `backups/` as before.

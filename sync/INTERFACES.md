# Sync engine: interfaces (v2)

Node 18+ ESM, no npm dependencies. Every write goes through `lib/fsx.mjs`. Windows first; paths use `node:path`. The engine is a guest: it writes only inside its own folder, plus the files a part ships (see `destAllowed` in `lib/layout.mjs`).

## Hashing
`hashFile(path)`: sha256 hex of the bytes with `\r\n` replaced by `\n` when the file has no NUL byte (text); raw bytes otherwise. Used for state, local-edit detection and plan checks. Folders: hash of the sorted `relpath + "\0" + hashFile` lines (`hashTree`). `hashBuffer` does the same for bytes in memory.

## Paths (`lib/layout.mjs`, relative to `CONFIG_DIR`)
- `CONFIG_DIR`: `process.env.CLAUDE_CONFIG_DIR` or `~/.claude` (`configDir()` in `fsx.mjs`).
- Guest folder `claude-manners/` with `sync/` (the engine, `ENGINE_DEST`), `hooks/`, `tools/`, `scripts/`, `state/`, `backups/`.
- `claude-manners/state/state.json` (+ `state.json.bak` before every save) and `claude-manners/state/parts.json` (`{ "parts": [sorted installed ids] }`, written with every save).
- `claude-manners/backups/<yyyy-mm-dd>/<runId>/`: `state-before.json`, `journal.jsonl` and `files/` (copies of every file before sync touched it, once per run).
- Entry point `rules/claude-manners.md` (`ENTRY_POINT`): rendered by `lib/entry.mjs` from the installed parts, tracked in `state.files`. Engine-owned dests (entry point, state, backups) cannot be shipped by a part.
- A part may ship files only under `claude-manners/`, `skills/<name>`, or `agents/<name>.md`.
- Engine skill: `skills/claude-manners-sync/` (`ENGINE_SKILL`). The clone path is `--repo` or `state.repo.path`.

## State schema (`state.json`, version 1)
```json
{
  "version": 1,
  "repo": { "path": "...", "commit": "<sha of last applied version>", "tag": "v2026.11.23.1" },
  "engine": { "version": "3.2.0", "sha256": "..." },
  "facts": { "fable_access": true, "checked_at": "ISO" },
  "values": { "<key>": "<string | number | list>" },
  "parts": { "<partId>": { "installed": true, "at_commit": "<sha>" } },
  "files": { "<dest>": { "hash": "<hashFile after write>", "commit": "<sha>", "part": "<id>", "mode": "managed|rendered|seed", "existed_before": false, "backup": "<path or null>", "held": false } },
  "settings": { "<pointer, or pointer#command for hooks>": { "part": "<id>", "pointer": "/...", "value": "<written>", "prev": "<value before or {\"$absent\": true}>", "run": "<runId>" } },
  "mcp": { "<name>": { "part": "<id>", "prev": { "$absent": true } } },
  "steps": [ { "part": "<id>", "index": 0, "at": "ISO" } ],
  "seen": [ "<partId of every part the catalog had at the last full sync>" ],
  "seen_recommended": [ "<partId of every recommended part at the last applied install or update>" ],
  "never_ask": [ "<partId the person said never to suggest>" ],
  "runs": [ { "id": "<runId>", "kind": "apply|rollback|remove", "at": "ISO", "from": "<sha>", "to": "<sha>", "status": "started|done|rolled-back", "backup": "<dir>", "undoes": ["<runId>"] } ]
}
```
`runId` = `yyyymmdd-hhmmss`. A run is `started` until it finishes; a run found `started` on the next command is a crash: the tool asks (`--crash finish`, or `rollback --crashed`). `steps` lists the machine steps the person ran (`steps --done`). `seen` makes `update` offer only parts that did not exist at the last full sync. `seen_recommended` holds every recommended id at the last applied install or update: `update` offers a recommended part that is not installed and not in it once, with `now_recommended: true`. A state without it (installed before the field existed) starts from the recommended ids of the commit it was installed at. `never_ask` holds the parts the person said never to suggest (`offers --never`): `update` leaves them out of `not_added` and the rule file marks their index line `never suggest`; an applied install or update drops every id that is now installed. `facts` caches `fable_access` for a week.

## Modules (lib/)
- `fsx.mjs`: `configDir`, `assertAllowed` (test-mode path guard), `hashFile`, `hashBuffer`, `hashTree`, `walk`, `readJson`, `writeFileAtomic`, `writeJsonAtomic` (temp file + rename), `copyAtomic`, `relInside`, `backupFile(runDir, abs, cfg)`, `removeFile` (prunes empty folders), `journal(runDir, event)`, `readJournal`.
- `layout.mjs`: guest folder constants, path helpers, `isEngineOwned`, `destAllowed`, `writePartsJson`.
- `state.mjs`: `emptyState`, `load`, `save`, `installedIds`, `newRun`, `finishRun`, `findCrashedRun`, `runDirOf`.
- `repo.mjs`: `git`, `headCommit`, `resolveVersion`, `showFileAt` (bytes via `git cat-file --filters`), `lsTree`, `listTags` (newest first), `isAfter`, `diffNames`, `fetchAndUpdate` (`git fetch --tags`, then `merge --ff-only`).
- `catalog.mjs`: the 13 question ids and `PART_QUESTIONS` (which question each part belongs to), `NEEDS_RE`, `validateEntry`, `validateQuestion`, `validateCatalog`, `loadCatalog`, `loadQuestions`, `questionsAt(repo, commit)`, `missingParts`. Schema: `catalog/SCHEMA.md`.
- `conditions.mjs`: `check(need, ctx)` for the `needs` forms (`windows`, `macos`, `linux`, `second-profile`, `memohopper-connected`, `fable-access`, `haiku-access`, `part:`, `plugin:`, `cmd:`, `claude>=`); `defaultCtx`, `defaultRun` (runs `claude`, with a bash fallback on Windows), `runVerify`; `fable_access` is cached in `state.facts`.
- `conditional.mjs`: `resolveConditions(text, chosen)` keeps or drops the blocks between an `if part:id` marker comment and an `endif` marker comment, each on its own line (`!part:id` negates) in rule text.
- `values.mjs`: typed values (`string`, `number` with `min`/`max`/`whole`, `list`): `coerceValue`, `mergedValues`, `fillText`/`fillTyped` (`{{key}}` placeholders), `settingValueFragments`, `renderAlwaysOn`. A list is passed as comma separated words or a JSON list. A value with `detect_dirs` gets `options` on its `value` question: the listed folders that exist under the home folder, at most 4, else `Desktop/Projects`. A machine step with `skip_if` (`cmd:<exe>`) is left out of `steps` when that command is found; the other steps keep their index.
- `entry.mjs`: `renderEntry` (rules of the chosen parts plus a short index of parts to add), `entryStatus` (`ok|missing|not-a-file|edited|absent`), `ENTRY_MARK`.
- `settings-merge.mjs`: `planMerge(settings, fragment)` returns ops `{op: add|change|keep|conflict, pointer, value, prev}` per leaf pointer; `applyOps(path, ops, { accept })`; `revert(path, entries)` (restores `prev` only where the current value still equals what sync wrote, else returns a conflict); `pruneSkillOverrides`. Hook arrays merge by command string. String lists under `permissions` (for example `permissions.deny`) merge item by item: an item op has pointer `.../-` and `match: { item }`, apply adds the item only if absent, revert removes only that item and prunes the list (and empty parents) only when sync created them.
- `install.mjs`: `planPart(entry, ctx)` (file, settings, MCP, plugin and step ops), `applyPlan(plan, ctx)`, `planDropped` (files an installed part no longer ships), `findCollisions` (a skill or agent the person already has is skipped), `expandFiles`, `bytesFor`, `installedSkills`, `BUILTIN_SKILLS`, `setFrontmatter`, `setConstLine`.
- `rollback.mjs`: `catalogAt(repo, commit)`, `planRollback(state, target, ctx)` (state based; also used by uninstall with a null target), `planUndo(state, ctx, { runs })` (undo from the saved `state-before.json` and journals), `applyRollback(plan, ctx, answers, { tailOps, afterSettings, partial, kind })` (`tailOps` are applied last, so a failure leaves the engine in place; `partial` keeps `state.repo` and earlier runs as they are, used by `uninstall --parts`; `kind` is the run kind, default `rollback`, `remove` for `uninstall --parts`).
- `changes.mjs`: `parseChanges` reads `CHANGES.md` (`## <tag> - <date>`, `- line`, `- Settings:` with nested lines); `entriesBetween(text, fromTag, toTag)`, `changesSummary`, `compareTags`, `entryFor`.
- `display.mjs`: `unifiedDiff`, `riskyPointers` (`/env`, `/permissions`, `/apiKeyHelper`, `/mcpServers`, added MCP servers), `hookPointers`, `partCard`.
- `cli.mjs`: `parseArgs`, `ok|ask|fail` result helpers, `boot`, `loadCat`, `planPartItem`, `execute`, `finalize`, `crashGuard`, `stepsOf`, test-mode runner. `ENGINE_VERSION`, `ENGINE` (`sync-engine`), `CORE` (`core`).
- `cmd-install.mjs`: `cmdCatalog`, `cmdInstall`, `cmdUpdate`. `cmd-remove.mjs`: `cmdUninstall`, `cmdStatus`. `cmd-misc.mjs`: `cmdBootstrap`, `cmdRollback`, `cmdVersions`, `cmdValues`, `cmdVerify`, `cmdSteps`.
- `compact.mjs`: `compactCheck(cfg, state, { env, cwd, managedPath })` returns `{large, reported, answered}` (saved `autoCompactWindow` values above 400000, other places that set one and are only reported, and whether the person already kept these exact values), `compactForPlan`, `applyCompactChoice(b, run, 'auto'|'keep', large, res)` (inside the run: per-model values become `"auto"`, a top-level key is deleted, each recorded as a setting of `compact-window`; `compact-window` is a core part and the check runs on every install and update, also where the part is not installed), `legacyWindow` (the old fixed 400000 window, reset by `update`). `settings-merge.mjs` `applyEdits(path, [{pointer, value}])` sets a value or, when `value` is undefined, deletes the key (recorded as `value: {"$absent": true}`); `revert` puts `prev` back for such a record.

## CLI (`sync.mjs`), JSON output with `--json`
Common flags: `--repo --no-fetch --plan --keep <dest> --overwrite <dest> --accept-settings <pointer> --answers dest=keep|revert,... --confirm-risky <part> --values key=value (repeat) --crash finish`. `--plan` writes nothing. `--accept-settings /statusLine` is expanded to the leaf pointers on install and update; uninstall wants the leaf pointer.

| Command | Does and returns |
|---|---|
| `bootstrap --repo <clone>` | installs only the sync-engine part and records `repo.path` (`engine`, `skill`, `run`, `result`) |
| `catalog` | `head, tag, first_run, core, outside, choices{core-recommended, core-only}, choice_previews{core-recommended}, install_cards, install_options[4]{label,description,preview} (Core Recommendations, Core Recommendations + optionals, Let me pick everything, Show details; `core-only` is still accepted by `install` but not offered), questions[{id,title,order,kind yes-no\|multi\|one-of,intro,parts[],cards}], unavailable[{id,unmet}], warnings`; a part row has `id,title,question,level,default_ticked,parent,condition,card,use_when,installed,available,unmet_needs,needs_parts,values[],pitch,preview`; `install_cards` is ready-made text (header, one `▸` card block per part of Core Recommendations, footer naming how many optional parts are left) and a question's `cards` is the same for that question's parts, both pasted unchanged above the question; a block is `▸ Title`, a pitch line and `Adds: ...` (counted skills, agents, hooks, settings, files) |
| `install --choice core-recommended\|core-only\|pick [--parts a,b] [--without a,b] [--compact auto\|keep]` | `--plan`: `mode:'plan', choice, parts, confirm[], compact_check, summary[], short_summary[] (the "will install N new parts" line, a blank line, one `▸` card block per new part, a blank line, then the confirm, skipped, steps and undo lines), files, settings[{part,pointer,op,value,prev,conflict,accepted}], mcp, steps, added_needed, unavailable, skipped, questions, warnings`; applied: `mode:'applied', run, parts, steps, result` |
| `update [--parts ids] [--only ids] [--diff dest\|all] [--compact auto\|keep]` | `--plan`: `from_tag, tag, compact_check, changes[{tag,date,lines,settings}], new_parts[+selected,pitch,preview,now_recommended], install_all[], ask_separately[], new_list[], not_added[], not_added_list[], never_ask[], confirm[], retired, nothing_to_do, parts, rules_changed, settings, files, steps, questions, summary, diffs`; `engine_update:true` (with `engine_files`) means the engine is updated first; applied: `applied, pending, repo_advanced, steps, result`. New parts are installed only with `--parts`. `ask_separately` holds the new parts that need their own question (`bypass-mode`, `skill-real-design`, `skill-design-md`, a part with a `condition`, a part of a one-of question), `install_all` the rest. `new_list` and `not_added_list` are ready lines, one per part, recommended first: `- <title>: <pitch> [Recommended.] <token cost in every session>.` `not_added` are parts that existed at the last full sync, are not installed, are available and are not in `never_ask`. `confirm` is the text of the final question: what is new, the parts `--parts` adds, settings and confirm lines, then `Nothing is written until you choose Update.` |
| `uninstall [--parts ids] [--delete-backups]` | `--plan`: `parts, files[{dest,action put\|delete\|untrack,why,ask}], settings, mcp, problems, outside[{kind plugin\|machine\|mcp,part,text,undo}], stays{clone,backups,files}, questions`; applied: `removed, restored, kept, settings_reverted, settings_conflicts, outside, stays`. With `--parts a,b`: removes only those parts and the rest stays (`core` and `sync-engine` cannot be removed this way; the entry point is rendered again in the same run, so `rollback --last` undoes the whole removal; `partial:true, removed_parts`; `install` and `update` refuse two parts of a one-of question). Without `--parts`: removes everything in one run, engine files last, then deletes `claude-manners/state/` (backups stay unless `--delete-backups`); works without a clone |
| `status [--entry restore\|remove]` | `installed, repo{path,commit,tag}, tag, engine, entry{state,...}, crashed_run, held, update{installed_tag,latest_tag,available}, problems`; asks `entry-missing` when the rule file is gone |
| `rollback --last \| --redo \| --runs N \| --to <tag\|sha> \| --crashed` | `--plan`: `plan{kind,target_tag,files,asks,settings,mcp,problems,undone_runs}`; applied: `run, result, plan, tag, commit` |
| `versions` | `current, tags[{tag,sha,message,current}], runs[{id,kind,at,status,from_tag,to_tag}]` |
| `values [set k=v]` | lists fill-ins (`key, ask, type, default, parts, current`) or stores them (`set, apply_with`) |
| `verify` | runs each installed part's `verify` (the clone is in `CLAUDE_SETUP_REPO`); fails on a missing installed file; `notes` lists hooks not in settings.json |
| `steps --done part:index,...` | records machine steps the person ran (`recorded`) |
| `offers --never ids \| --ask-again [ids]` | adds ids to `never_ask` or removes them (no ids: clears all) and renders the rule file again in one run, so `rollback --last` undoes it; `--plan`: `never_ask_before, never_ask_after, files`. An unknown id, or an installed or core part with `--never`, is an error; no change writes nothing |

The engine never runs a step: `steps` (kind `machine`, `user`, `plugin`) are for the skill to offer. Settings merge per leaf pointer; an existing different value is a `conflict` and stays unless the pointer is accepted.

Applied `install`, `update`, `uninstall` and `rollback` also return `before_after`: a ready-made markdown table `| Part | Before | After |` (or null) for the parts this run added, removed or changed, with one footer line; a full uninstall gives the line "Everything is back to how it was before claude-manners.". Before comes from `catalog/cards/before.json` (or the person's own earlier setting value), After from the pitch; removed parts are reversed; changed parts come from `catalog/cards/changes.json` for the tags the run moved across. Texts are read at the clone's HEAD. Plans never carry it.

`install --plan` also returns `confirm[]`: the line `<Core Recommendations|Core only|Your pick> installs these N parts:`, one `- <title>: <pitch>` line per part that will be installed (core parts first), then `Nothing is written until you choose Install.`. `install --plan` and `update --plan` return `compact_check{large[{pointer,value}], reported[{source,value,tokens}]}` only when the Compaction window part is in the set, a saved window is above 400000 and the person has not already kept those exact values. `--compact auto|keep` on `install` and `update` (apply runs) answers it: `auto` sets per-model windows to `"auto"` and deletes a top-level one, in the same run (undo, rollback and remove put the old values back); `keep` stores the pairs so they are not asked again. Without the flag nothing about compaction changes. `update` also resets a fixed 400000 window written by an older version of the part (plan line `Compaction window: back to Claude Code's auto (400K today).`).

## Exit protocol
0 done. 2 needs an answer: JSON `{ ok:false, status:'needs-answer', questions[] }`, each question has `kind` (`value`, `local-edit`, `local-edit-remove`, `risky`, `crash`, `settings-conflict`, `rollback-ask`, `entry-missing`), `text` and the `flag` that carries the answer. 1 error: `{ ok:false, error }`. A missing or unknown command prints the usage as an error with exit 2. Without `--json` the output is plain lines.

## Test mode
- `CLAUDE_SETUP_TEST=1`: every write path must be under `CLAUDE_SETUP_TEST_ROOT` (else error); `claude` calls go to a fake, other commands are not run.
- `CLAUDE_SETUP_TEST_ROOT`: the temp folder that guard allows; also holds the default `fake-claude.json` and the default test home (`<root>/home`).
- `CLAUDE_SETUP_TEST_HOME`: the home folder the engine uses (second-profile check) instead of the real one.
- `CLAUDE_SETUP_TEST_FAKE`: path of the fake `claude` state file (version, `fable`, `mcp`, `calls`).

---
name: claude-manners-sync
description: Use when the user says sync my setup, update my setup, add <part>, remove <part>, ask me again about parts, roll back my setup, go back to version, remove claude-manners, uninstall my setup, or follow START.md. Drives the claude-manners sync tool for the first run, updates, adding and removing parts, rollback and removing everything.
---

# claude-manners sync

You drive a command line tool. The tool changes files, you talk to the person. Never edit settings.json, rules, hooks, the rule file `rules/claude-manners.md` or any other config file by hand for this job. Never run git yourself in the config folder.

## The tool

Run it with Bash. Resolve the path on every call (shell state does not persist). In a second-profile session (`CLAUDE_CONFIG_DIR` set to another folder) the tool is not there, so the second line falls back to the main `~/.claude` and unsets the variable for this call:

```
SYNC="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/sync/sync.mjs"
[ -f "$SYNC" ] || { unset CLAUDE_CONFIG_DIR; SYNC="$HOME/.claude/claude-manners/sync/sync.mjs"; }
command -v cygpath >/dev/null && SYNC="$(cygpath -m "$SYNC")"
MSYS_NO_PATHCONV=1 node "$SYNC" <command> --json
```

On Windows, `MSYS_NO_PATHCONV=1` stops Git Bash from turning settings pointers such as `/statusLine` into Windows paths; `cygpath -m` gives node a path it can open. On Windows, pass any other path (`--repo`) as a Windows path.

Always add `--json` and read the JSON. Exit codes: 0 done, 2 the tool needs an answer (`questions`: each has a `kind` and the flag that carries the answer), 1 error (show `error` in plain words and stop, unless the fix is obvious).

Commands (START.md runs `bootstrap`, you do not):
- `status`, `catalog`, `versions`, `verify`
- `install --choice core-recommended|pick [--parts a,b] [--without a,b] [--compact auto|keep] [--ui none|minimum|full] [--security none|minimum|full]`
- `update [--parts new-ids] [--only ids] [--diff <dest>|all] [--compact auto|keep] [--ui none|minimum|full] [--security none|minimum|full]`
- `uninstall [--parts ids] [--delete-backups]`
- `rollback --last | --redo | --runs N | --to <tag> | --crashed`
- `values` and `values set key=value`; `steps --done part:index,part:index`
- `offers --never a,b` or `offers --ask-again [a,b]`

`--plan` on `install`, `update`, `uninstall`, `rollback` and `offers` shows the plan and writes nothing. `--no-fetch` skips the git fetch. The tool knows the clone; add `--repo <clone>` only when status says the clone is missing.

Answer flags (run the same command again with them): `--keep <dest>`, `--overwrite <dest>`, `--accept-settings <pointer>`, `--answers dest=keep|revert,...`, `--confirm-risky <part>`, `--values key=value` (repeat the flag, one per key), `--crash finish`.

## Asking

Ask every question with AskUserQuestion (at most 4 questions per call, at most 4 options each; the person can always type under Other). Use plain, short English. Never write em or en dashes. Never use the words "risk" or "risky" in a question. Show parts as cards (below), and the full card only after "Show details" or when the person asks; do not reword numbers.

Cards: the sync tool writes the part cards (`install_cards`, a question's `cards`). Paste such a block unchanged in one code block right before its question, never reworded, shortened or skipped. Apart from that, write at most one short plain sentence above a question.
- An option that is a part: `label` is its `title`; `description` is its `pitch` (its `card.what` when `pitch` is null), plus " Recommended." when `level` is `recommended`.
- Only when your AskUserQuestion tool's options have a `preview` field (not every Claude Code version has it; without it, descriptions only): a single-choice question also passes `preview` on its options: a part's `preview`; for the install choice, the `preview` of each `install_options` entry. A yes or no question about a group passes on its Yes option the previews of the group's parts joined by a blank line (at most 4; split a larger group), and on its No option "Nothing from this group is added."
- A multi-select question uses descriptions only; previews do not work there.
- Never pass a preview on a question whose answer is typed under Other (a `value` question, or the bypass-mode confirm): the preview layout can hide the Other row.
- The full card (what, when, gain, cost including `cost.tokens_always_on`, example) is for "Show details", or when the person asks. Token costs: when the cost `how` starts with "estimated", say the number is estimated ("about N tokens in every session, estimated"); a value of 0 is "nothing in every session"; a null value is "not measured yet".

Questions from the tool (exit 2), one at a time:
- `value`: ask the `ask` text. Numbers must respect `min`, `max` and `whole`. A list is words separated by commas. For a list value such as the skills that `skill-overrides` switches off or makes call-only, the person names the skills, an empty answer means none, and nothing is chosen for them. Pass `--values key=value`. One question per key, even when several parts use it. A value with a default is asked only when the person wants to change it. When the question has `options` (folders found on this PC, for Session names): with two or more, ask a multi-select with them pre-ticked; with one, ask a single choice with that folder (Recommended) and "Another folder" (description "Type it under Other."), and ask for the path if nothing was typed. Other takes a plain path. Pass one folder as it is and several as a JSON list such as `["Desktop/code","Desktop/Projects"]`; the person never types JSON.
- `local-edit`: the person edited a file the tool wrote. Keep theirs or overwrite it (a backup is kept): `--keep <dest>` or `--overwrite <dest>`.
- `local-edit-remove`: a file the tool is about to remove or put back was edited. Keep it or remove it: `--answers <dest>=keep` or `=revert`.
- `risky`: sensitive settings (see `pointers`). Say what changes in plain words. This applies only to the part `bypass-mode`. The question text says: To add Bypass mode, type "confirm" under Other. Accept the word with or without quotes. Then pass `--confirm-risky <part>`. Without it, do not apply: offer to leave that part out (`--without <part>` on install) or stop.
- `settings-conflict` (uninstall only): the person changed a setting after the tool set it. Leave it (`--keep <pointer>`) or put back what it was (`--accept-settings <pointer>`, the leaf pointer as given).
- `crash`: a run did not finish. Finish it (run the command again with `--crash finish`) or undo it (`rollback --crashed --plan`, show it: paste it unchanged in a code block, the person cannot see command output; apply only after a yes).
- `compact`: a saved compaction window is above 400K and the run got no `--compact`. Ask the Compaction window question (below), also under away mode (there take its recommended option), and run again with `--compact auto` or `--compact keep`. Never skip it.
- `ui` and `security`: the pack questions (also in `catalog` and in an `update --plan` as `ui_question` and `security_question`). Both can come at once. Ask each as in the Pack questions section below, also under away mode (there take `none`), and run the command again with `--ui <choice>` and `--security <choice>`, first with `--plan` (show it and ask as usual) and then without it; for the choice `never`, run `offers --never` with that option's parts instead and then the command again without that flag. Never skip one.
- `entry-missing` (from `status`): the rule file is gone. Put it back (`status --entry restore`) or remove all of claude-manners (go to Remove everything).

Existing settings: a `settings` row with `conflict: true` means the person already has that setting. Ask ONCE per top-level setting (the first word of `pointer`), for example: "You already have a status line. Replace it? Yours is saved and put back when you remove claude-manners." On yes pass `--accept-settings /statusLine` (install and update expand it to every leaf pointer of that setting). On no pass nothing: theirs stays.

Condition: a part whose `condition` is not null has a plain sentence the tool does not check. Ask that sentence first as yes or no. Offer the part only on yes. When the part is in a ready set, on no pass `--without <id>`.

Steps: the tool never runs a step. For each entry in `steps` (from `install` or `update`):
- `machine`: say what it is (`ask`), run `run` with Bash only after a yes, then `steps --done <part>:<index>`. If it fails, say why in plain words and give the command for the person to run with `!` in front (for example a step that needs `sudo`).
- `plugin`: say it (`text`); install it with Claude Code's own plugin commands only after a yes.
- `user`: tell the person; they do it themselves.
Never do any of this when `CLAUDE_SETUP_TEST=1` is set.

## Compaction window question

Ask it when `compact_check` is set in an `install` or `update` plan. Text: "Your Claude Code is set to compact at <the largest value in `compact_check.large`, with thousands separators> tokens instead of Anthropic's default of about 400,000. Every message re-sends the whole conversation, so at 900K tokens each message carries about 2.5 times what it does at 367K, and long sessions use your limit much faster. Anthropic's default compacts near 400K for this reason. Switch back to it?" For each `compact_check.reported` entry add one sentence to the text: "<source> also sets it to <value>; the sync cannot change that." Options: "Use Anthropic's default (Recommended)" (description "Sets your saved size back to auto. Removing claude-manners puts your old size back.") and "Keep 1M" when every value in `compact_check.large` is 1000000, otherwise "Keep <size>" with the largest value written like 600K or 1.5M (description "Nothing changes, and this is not asked again for these settings."). The first option means `--compact auto`, the second `--compact keep`.

## Pack questions (UI/UX and Security)

Two questions of the same form: `ui_question` (flag `--ui`, Design parts) and `security_question` (flag `--security`, Security parts). Below, "the question" is one of them and `<flag>` is its `flag`. Ask UI/UX first, then Security, one at a time. Ask one when it is not null: in `catalog` (First run), in an `update --plan`, and when `update` exits 2 with a question of `kind: ui` or `kind: security`. A tool that has just updated itself may be newer than these instructions, so use the fields of the question itself (`text`, `how`, `options`).
1. Paste its `cards` unchanged in one code block.
2. Ask one question: its `header`, its `text`, and its `options` in their order (`label`, `description`, and `preview` when your AskUserQuestion tool has that field). Write nothing else around it.
3. Pass the answer. `none`, `minimum` and `full`: add `<flag> <choice>` to every later `install` or `update` run of this task, the plan and the apply. `never`: run `offers --never <the parts of that option>` once, then run the command again without `<flag>`; the marks hide the question.
4. Under away mode take `none`. Never invent a choice, and never ask a question that is null.
5. Security, Full: each outside tool in `steps` still needs its own yes. After a no, offer once to take that part off again and never suggest it (`uninstall --parts <id>`, then `offers --never <id>`); otherwise its step comes back at the next sync.

## Start of every run

1. `status --json`. If `repo.path` is null, the person has not run START.md: tell them to follow START.md and stop. If a problem is `clone-missing`, ask where the clone is and pass `--repo`.
2. If `crashed_run` is set, handle it as the `crash` question above.
3. If `entry.state` is `missing`, handle it as `entry-missing`; if `not-a-file`, run `status --entry restore`.
4. If `installed` holds nothing except `sync-engine`: go to First run. Otherwise go to the section that matches the request ("sync my setup" is Update).

## First run

1. `catalog --json`. Say in a few lines: claude-manners is a guest in their Claude Code folder, nothing is written until they say yes, and all of it comes off cleanly with "remove claude-manners". The core is installed for everyone and is not a question.
2. Paste `install_cards` unchanged in one code block. Then ask ONE question whose text is exactly "Read the list above first: it is everything Core Recommendations adds. How do you want to install?" and whose options are `install_options`, passed as they are: `label` and `description` unchanged, and `preview` when the tool has that field. Write nothing above the question except at most one plain sentence, and never list the parts yourself.
2b. When the person chose "Core Recommendations" or "Core Recommendations + optionals" (also after "Show details", once they chose one of these two) and `catalog` has a `ui_question` or a `security_question`: ask the pack questions (section above) now, before steps 5 and 6. Keep their flags for the plan and the install in steps 6 and 8.
3. "Show details": for each part show its card (what, when, gain, cost including `cost.tokens_always_on`, example; token costs as in Cards above), then ask the question again.
4. "Let me pick everything": walk `questions` in `order`. For each: paste its `cards` unchanged in one code block, then ask with its `title` as the header, its `intro` as the one sentence, and its `parts` as options. By `kind`: `yes-no` is asked as one yes or no; a yes opens a multi-select of that question's parts and the person picks which, `multi` lets the person pick any parts at once, `one-of` lets them pick at most one (none is fine). A part whose `parent` is not null is shown only after its parent part is picked or already installed. Pre-tick parts with `level: recommended`, `default_ticked: true` or `installed: true`; never pre-tick `bypass-mode`, `skill-real-design` or `skill-design-md`, whatever their flags say. "setting-utf8" is pre-ticked here. Parts with `available: false` are shown as not available, with `unmet_needs`. A question with more than 4 parts is split over several AskUserQuestion questions. Also offer the parts in `outside`.
   For the `design` and the `security` question, ask the pack question (section above) instead of the yes or no, with a fourth option "Pick single parts" (description "Choose each part yourself, as in the other questions.") added after the options of the question. On none, minimum or full pass its flag for the plan and the install and go to the next question; on "Pick single parts" walk that question as described above and pass no flag for it.
4b. "Core Recommendations + optionals": go through steps 5 to 9 with `--choice core-recommended`. After the install is applied and its steps are handled, run `catalog --json` again and walk `questions` as in step 4, showing only parts with `installed: false`; skip a question that has none, and skip the Design and Security questions (the pack questions covered them). For a one-of question with an installed part, follow Add a part (the new one replaces it). Then run `update --parts <picked> --plan --json` and go on as in Add a part (its `confirm` is the question text; no never-added review). When nothing is picked, end with the one-screen report.
5. Ask the `condition` sentences (see above) for parts that are in the chosen set or picked.
6. `install --choice <choice> [--parts <picked>] [--without <ids>] [--ui <choice>] [--security <choice>] --plan --json`. Exit 2 with `value` questions: ask them, run again with `--values`. For `choice` pick, `--parts` is every picked part.
7. The person cannot see command output. Handle existing settings first. If the person answered "Handle existing settings first" (or any question that adds answer flags), run the `--plan` again with those answer flags and use the `confirm` lines of the new plan. If the plan has `compact_check`, ask the Compaction window question (below) first. Keep the Compaction answer for the apply in step 8. Then ask one question whose text is the `confirm` lines joined with newlines, unchanged (never shortened, reworded or moved above the question), with options "Install" (description "Write everything in the plan. All of it comes off with "remove claude-manners"."), "Show every file and setting" (description "The full list: every file, hook and setting, as `pointer = value`.") and "Back" (description "Go back to the choice. Nothing is written."). On "Show every file and setting", list the plan's `files` (each `dest` and `action`) and `settings` (each `pointer` and value) in one code block, then ask the confirm question again. On "Back", go back to step 2; after Back, ask the Compaction question again only if the new plan has `compact_check`.
8. On yes, run the same command without `--plan` and with the answer flags. Pass `--compact auto` or `--compact keep` only when the Compaction window question was asked for the plan being applied. Answer exit-2 questions one at a time.
9. Handle `steps`. If `result.settings_skipped` is not empty, say which settings kept the person's value and offer the new one. End with the one-screen report.

## Add a part

"sync my setup, add <part>": find the part in `catalog` (match `id` or `title`). If `installed`, say so. If `available` is false, give `unmet_needs` and stop. Ask its `condition` if it has one. Ask yes or no with the part as one option card (its `preview` on the Yes option).

One-of questions (`kind: one-of`, for example sessions): at most one of the parts may be installed, never pass two. If a part of the same question is installed, tell the person the new one replaces it and ask yes. Then see Remove one part for the old one (`uninstall --parts <old> --plan`, then apply) and then continue with the add.

If the part is in the plan's `never_ask`, say that adding it removes its never mark. Run `update --parts <id> --plan --json`, show it as in Update (without its steps 4 and 4b: an add never runs the never-added review), with `confirm` as the question text, one yes, then run it without `--plan`. This also brings the other installed parts up to date; the plan says what changes. Before the yes, offer the same three options as First run step 7: "Install", "Show every file and setting" (list the plan's `files`, each `dest` and `action`, and `settings`, each `pointer` and value, in one code block, then ask again) and "Back" (Back cancels the add). If the plan has `compact_check`, ask the Compaction window question before the yes and pass `--compact auto` or `--compact keep` on the run.

Pass `--ui none --security none` on every `update` run of an add (the plan and the apply): the pack questions are not asked there, and the part the person named is added by `--parts`.

## Update

1. `update --plan --json`.
2. If `engine_update` is true: say the sync tool itself has an update (`engine_files`), ask yes, run `update --json` (it updates only the tool), then start Update again. Do not show the `warnings` of this plan: the old tool cannot read newer catalog parts, and the new tool checks them again.
3. The person cannot see command output. Paste the plan unchanged in a code block, then show one short list in plain words: the move from `from_tag` to `tag`; for each entry of `changes` its tag, date, `lines` and Settings lines (`settings`); `rules_changed`; setting conflicts (ask once per setting); `retired` parts (left as they are); parts in `skipped` or `unavailable`. When `tag` is null there is no change list: say so.
3b. Pack questions: when the plan has a `ui_question` or a `security_question` that is not null, ask them (section above) now, before step 4 (under away mode take `none`). Keep their flags on every later `update` run of this update. Their parts are not in `new_parts` or `not_added` while the question is there, so they are not asked twice. A choice other than `none` adds parts: run `update --plan --json` again with the flags before step 7 so `confirm` lists them.
4. New parts, only when `new_parts` is not empty (under away mode take Skip without asking). Ask one question whose text is the sentence "New parts you can add:" and then the `new_list` lines joined with newlines, unchanged (never shortened, reworded or moved above the question). Options:
   - "Install all N", N being the number of `install_all` ids (description "Adds these N parts. Parts that need their own question are asked next."). Leave it out when `install_all` is empty. The `install_all` ids go into `--parts`; then ask each `ask_separately` part as in "Go one by one".
   - "Go one by one" (description "One question per part: add, not now, or never ask again."): one question per part, up to 4 in one AskUserQuestion call; header its title, text its `new_list` line, options "Add", "Not now" (description "Asked about again at the next sync.") and "Never ask about this one" (description "Never suggested again. 'sync my setup, add <part>' still adds it."). Before an Add counts, ask the part's `condition` if it has one, follow Add a part for a one-of part, and for `bypass-mode` the typed confirm (`risky`).
   - "Skip" (description "Nothing is added now. They are asked about again at the next sync.").
   - "Show details": each part's full card as in Cards, then ask again.
   Added parts join `--parts`. A part not added stays out and is asked about again at the next sync (in the never-added review once this update is applied). Nothing is installed without a yes.
4b. Never-added review, only when `not_added` is not empty. Skip it under away mode and when `CLAUDE_SETUP_TEST=1` is set. Ask one question whose text is the sentence "Parts you have not added yet:" and then the `not_added_list` lines joined with newlines, unchanged. Options: "Skip" (description "Asked again at the next sync."), "Go one by one" (as in step 4, the same three options per part), "Never ask again" (description "None of these is suggested again. A part in a later release is still offered once.") and "Show details". Parts answered Add join `--parts`.
4c. Never marks: when step 4 or 4b got any Never answer ("Never ask again" in 4b means every listed id), run `offers --never <ids> --json` once, right away, before step 6. The answer is the person's yes: no extra question. Answer its exit-2 questions as usual and name the marked parts in the report. A later "Not now" on the update keeps the marks.
5. Show diffs only when asked: `update --plan --diff <dest>` (or `all`), then show `diffs`.
6. When `nothing_to_do` is true, no part was picked in steps 4 and 4b, the pack choices added no part and `compact_check` is absent, say it is all up to date (plus any parts marked never) and stop.
7. If the plan has `compact_check`, ask the Compaction window question (below) first; it is reached even when `nothing_to_do` is true. When parts were picked, run `update --plan --json` again with their `--parts` so `confirm` lists them. Then ask one question whose text is the plan's `confirm` lines joined with newlines, unchanged (never shortened, reworded or moved above the question), with the options "Update", "Show every file and setting" (list the plan's `files`, each `dest` and `action`, and `settings`, each `pointer` and value, in one code block, then ask again) and "Not now". On yes run `update --json` with the flags (`--parts`, `--ui` and `--security` when answered, answers, and `--compact auto` or `--compact keep` when the Compaction window question was asked). Answer exit-2 questions one at a time.
8. Handle `steps`. If `repo_advanced` is false, say the recorded version stays until the parts in `pending` or the kept files are dealt with. One-screen report.

## Remove one part

For "remove <part>". Core and sync-engine cannot be removed this way. Run `uninstall --parts <id> --plan --json`. Show `parts`, `files`, `settings`, `mcp`, `outside` in plain words (paste the plan unchanged in a code block; the person cannot see command output), and say the rest stays and the rule file `rules/claude-manners.md` is written again without this part. Answer questions as above. Ask yes or no, then run the same command without `--plan`. The result has `partial: true` and `removed_parts`. Offer the `outside` items as in Remove everything. One-screen report.

If the tool answers that other parts need this one (`<X> needs <Y>: remove it too (--parts ...) or leave both`, or `<A>, <B> need <Y>: remove them too (--parts ...) or leave all of them`), tell the person in plain words which parts need it, and ask whether to remove all of them (pass the `--parts` list from the message unchanged) or leave all of them. Never remove only the part that the others need.

## Roll back

1. "Roll back my last sync": `rollback --last --plan --json` (said again, it goes one more run back). "Undo my rollback": `rollback --redo --plan --json`. "Go back to version X": `rollback --to X --plan --json`. Use `versions --json` (`tags`, `runs`, `current`) when the person is not sure which version.
2. Show `plan` in plain words (paste the plan unchanged in a code block; the person cannot see command output): `files` (what is put back, removed or restored), `settings.pointers` (reverted), `mcp`, `problems`, `target_tag`. Ask yes or no.
3. On yes run the same command without `--plan`. A `rollback-ask` question is a file the person edited: keep it or revert it (a backup is kept): `--answers <dest>=keep` or `=revert`.
4. One-screen report (`tag` is the version now).

## Remove everything

For "remove claude-manners" and "uninstall my setup". Do only steps 1 to 3 of "Start of every run", then:

1. `uninstall --plan --json`. If `nothing_installed` is true, say so and stop.
2. The person cannot see command output. Paste the plan unchanged in a code block, then show in plain words with counts: `parts`; `files` by `action` (`delete`: removed, `put`: the file they had before comes back, `untrack`: already gone); `settings` (revert); `mcp`; `problems`. Then what stays: `stays.clone`, `stays.backups`, `stays.files`, and the folders `~/.claude/handoffs/`, `~/.claude/orchestration/` and `~/.claude/backups/` (they belong to the tidy and handoff tools, not to claude-manners). Name `warnings`. Say that the rule file `rules/claude-manners.md` goes too.
3. Answer `questions` one at a time (edited files, changed settings). Then ask once: "Remove it all" or "Cancel". Do nothing without a yes. Backups stay unless the person asks to delete them too: then add `--delete-backups`.
4. `uninstall --json` with the answer flags. The tool deletes its own files last, so it is gone afterwards. If it stops with an error and the tool is gone, run `MSYS_NO_PATHCONV=1 node "<stays.clone>/sync/sync.mjs" uninstall --json` with the same flags.
5. First the `before_after` line, unchanged. Then report in at most 10 lines: `removed`, `restored`, `kept`, `settings_reverted`, `settings_conflicts` (left as the person has them), every warning.
6. Then offer, one by one and only after a yes, each item of `outside`: show `text` and `undo`, run `undo` yourself only when it is a command. Never do this when `CLAUDE_SETUP_TEST=1` is set.
7. Say what stays. Tell the person to start a new Claude Code session.

## Other commands

- "sync my setup, ask me again about parts": run `offers --ask-again --plan --json`, say which parts lose their never mark, ask yes, then run it without `--plan`. One-screen report. With a part named, pass its id: `offers --ask-again <id>`.
- `values --json` lists fill-ins; `values set key=value` stores one. It takes effect on the next update of that part.
- `verify --json` runs each installed part's checks; report passes and failures. `notes` names hooks that are not in settings.json: say it; it is fine when the person removed them.
- `versions --json` shows tags and the person's runs.

## One-screen report

When the result has `before_after`, paste it unchanged as markdown (not in a code block) first: it is the table of what changed, Before and After, and does not count toward the 10 lines. Under away mode it goes into the final report. Then a plain list, at most 10 lines: what was installed or changed, what was skipped, what was rolled back, files held because of the person's edits (`held`), steps still waiting for them, and the version now. No file-by-file retelling.

## After a change: other sessions on this PC

After any run that wrote something (install, update, add, remove, rollback, remove claude-manners), after its report:

1. Skip this whole step when the environment variable `CLAUDE_SETUP_TEST` is 1. If you have the `ListAgents` tool, list your sessions. Keep only sessions on this machine, never other machines or cloud sessions, and leave out this session. If you do not have the tool, say "Could not list other sessions: this Claude Code has no cross-session messaging." and stop. If no session is left, stop without a word.
2. Ask one question: "Tell your <N> other open sessions on this PC? Each one spends a turn." Options, in this order: "No, just tell me" (description "Nothing is sent.") and "Yes, tell them" (description "Each session gets one line and spends one turn on it.").
3. On "Yes, tell them": send each session with `SendMessage` exactly: "claude-manners on this PC changed: <one line, for example: updated to v2026.12.13.1, or added Away mode>. Start a new session to be sure it is loaded. No reply needed." Then say which sessions were told.
4. On "No, just tell me": say "Other open sessions keep the old setup until you start them again."

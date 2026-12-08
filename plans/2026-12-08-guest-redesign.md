# claude-manners: guest redesign plan

Written 2026-12-08 from a design review with Arthur (the owner). This file is the brief for the agent that does the work. Read all of it before changing anything.

Status words used below:
- **Decided**: Arthur agreed to it. Do it as written.
- **Verify**: a fact nobody has confirmed yet. Check it in the official Claude Code docs (code.claude.com/docs) before building on it, and report what you found.
- **Open**: Arthur has not decided. Ask him (AskUserQuestion) before building that piece. Do everything else meanwhile.

No em dash or en dash anywhere in the repo (existing repo rule, checked by `owner/check.mjs`).

---

## 1. Why

claude-manners today ships Arthur's personal workflow as everyone's default: 32 of 40 menu parts are "recommended" (bypass mode among them), rules are written into `~/.claude/rules/` and load in every project, settings are merged into the user's `settings.json`, some parts change things outside the Claude folder (shell profiles, a scheduled task, global npm installs), and first install asks 40 separate questions that a new user cannot judge.

Goal: a setup that is a **guest, not a landlord**. Useful, opinionated where it helps, but never imposing, never breaking or silently changing what the user has, and fully removable.

## 2. Guest rules (decided; every piece of work must pass all six)

1. **Own folder.** The setup lives in its own folder and never edits a file it did not create.
2. **Project wins.** Everything it adds is a default. The always-on core says outright that the project's own instructions and conventions win. (Background, verified: CLAUDE.md files of all scopes load together, broadest first, and the docs say Claude "may pick one arbitrarily" when two contradict; settings files do have strict precedence: managed > command line > project local > shared project > user, so anything written at user level already loses to project settings.)
3. **Seen before written.** Nothing changes on the machine without the user seeing it first. This includes updates: settings changes and changes to the setup's own rule and skill text are shown in plain words before they apply.
4. **Recorded.** Every write is recorded (file hash, or settings key with its previous value). The existing sync engine already does this; keep it.
5. **Clean removal.** Uninstall puts the machine back exactly as it was: remove only what was recorded, restore backups, and list what it could not undo.
6. **Ask, don't nag.** A suggestion is made once, with a reason. If the user says no, it is not repeated for that task.

"Never write anything" is not the rule; writing only what the user agreed to, never overwriting what is theirs, and being able to restore it exactly is.

## 3. Fresh start (decided)

Treat this as version 1 of a new design. Only Arthur and two friends use the current one; they will remove it and reinstall.

- Delete everything that exists only to upgrade old installs: `migrations/`, `payload/legacy/`, `sync/lib/legacy.mjs` and the rename step it runs, the `adopt` and `repair` commands, every retired stub in `catalog/` (agents, compact-recovery, models, plugin-skill-creator, session-id, session-namer, skill-brainstorming, skill-cro, skill-deprecation-and-migration, skill-diagram-craft, skill-domain-modeling, skill-grilling, skill-prototype, skill-receiving-code-review, skill-ui-ux-pro-max, subagents), and the old `proposals/*.md` history (keep `proposals/TEMPLATE.md` if the update mechanism keeps proposal cards, see section 9).
- Remove the engine 2.5.0 ownership-moving logic for merged parts unless something in the new design still needs it. Prefer the simpler engine.
- **Order matters for existing users:** Arthur and his two friends must run "remove claude-manners" with their CURRENT install before pulling the redesign, because the new engine will not understand the old layout. Put this as the first line of the release note and tell Arthur.

## 4. Target architecture

### 4.1 Where things live

- **The clone:** anywhere the user cloned it. It is the source, never read by Claude at session time. Reason (derived from guest rule 3): if Claude loaded rules straight from the clone, a `git pull` would change behaviour without the approval step.
- **The guest folder:** `~/.claude/claude-manners/` (owned by the setup). Holds hook scripts, tools, shared scripts, state, manifest and backups. Move the current `state/claude-manners/` and `tools/claude-manners/` content here.
- **Skills and agents:** Claude Code finds personal skills only in `~/.claude/skills/<name>/` (verified: also project `.claude/skills/`, `--add-dir` folders and plugins; no setting or variable for extra paths). Symlinks are supported for skill folders; junctions are not mentioned. Decision: copy chosen skills to `~/.claude/skills/<name>/` and agents to `~/.claude/agents/`, recorded as managed files (as today). If a folder or file of the same name already exists and is not ours, do not overwrite: skip that part and tell the user. **Verify** the agents folder location in the subagents docs.
- **Hooks and status line:** settings entries point at scripts inside the guest folder, not at `~/.claude/hooks/` or `~/.claude/statusline.sh`.
- **Plugins:** Playwright stays a plugin from the official marketplace, installed with Claude Code's own plugin commands after a yes (as today). Arthur ruled out shipping claude-manners itself as a plugin.

### 4.2 Door 1: how the always-on text is loaded (decided: rule file)

One small, clearly named, removable entry point; everything always-on goes through it.

**Decided (Arthur, 2026-12-08): the rule file.** The sync tool writes ONE file, `~/.claude/rules/claude-manners.md`, that the setup owns and keeps up to date. It holds the rendered core (section 4.4). No file the user wrote is edited, so the user's `~/.claude/CLAUDE.md` is never touched. Deleting that one file turns the setup's text off.

Why not the pointer line in `~/.claude/CLAUDE.md` (rejected): it edits a user file, and the docs say that in Cowork desktop sessions an import in a user-scope file that resolves outside the session's working folder is skipped, while a plain file in `~/.claude/rules/` still loads (verified: files in `~/.claude/rules/` load in every project).

Make it a real file, not a symlink (the docs say symlinked rules pointing outside the working folder are skipped in Cowork). Its first lines say plainly that claude-manners manages it and how to remove the setup.

`sync status` checks the entry point exists. If it is missing (the user deleted it), say so and ask: put it back, or remove the rest of the setup (hooks, settings, skills) so nothing half-installed stays.

### 4.3 Door 2: settings

- Hooks are added next to the user's own hooks, never replacing them (the engine already merges hook arrays by command string).
- A key the user already has with a different value: show both, ask keep mine or take the new one (as today).
- The status line is a single key: install it only when chosen, back up the user's own `statusLine` exactly, restore it on uninstall.
- Every entry is recorded with its previous value; uninstall reverts only entries still equal to what the setup wrote, and asks about the rest.

### 4.4 The rendered core file

The sync tool renders one always-on file from: the core text (section 5), the always-on lines of the parts the user chose, and the index (section 5.3). That one file is written to `~/.claude/rules/claude-manners.md` (Door 1). Nothing else of the setup loads at session start except skill descriptions, which Claude Code loads itself.

## 5. The always-on core (decided, installed for everyone, no question)

Written in the user's voice like today ("when I ask"). Keep it short.

### 5.1 Core rules

1. **Honest and factual, with pushback.** Take section 2 of today's `payload/rules/claude-manners--core.md` as is: never guess or present uncertainty as fact; say what is unverified; never invent APIs, packages, flags, config keys, paths, commands, sources or statistics; push back once (what, why, recommendation, how sure); agree only with a reason; after the user decides, do it their way.
2. **Minimal-change coding.** Take the "Coding" section of today's `claude-manners--style-and-coding.md`: minimum code for the request, touch only what it needs, match the existing style, no refactoring nearby, mention dead code rather than delete it, remove only what your change left unused.
3. **Verification.** "Before saying work is done, fixed or passing, run the checks and show the output." The verification skill ships with the core (section 6.4).
4. **Project rules win.** "If this project's CLAUDE.md, rules or conventions differ from these, follow the project."
5. **Questions.** "Use the AskUserQuestion tool when there are clear options to pick from; ask in plain text when the answer is open." (Replaces today's "ask questions only with AskUserQuestion".)
6. **Comments and docs.** "Write a code comment only when the code is hard to follow even for another agent, or when I ask. Create or update README and other docs only when I ask. If the project's own rules require comments or doc updates, follow them." Keep "edit existing files rather than create new ones" (close to Claude's default, kept as harmless).
7. **No bare interpreter.** "Never start an interpreter without a script (no bare `python` or `node`, no empty heredoc): it can hang the session." Generic wording, no disk story.

### 5.2 Flags

Keep today's flag grammar: a lowercase `-x` token at the very start or end of a message; several combine; the stricter wins (`-d` blocks edits); other dash text is normal text; do not echo flags.

- `-d` discussion only: no edits or state-changing commands
- `-w` search the web first and cite what you found
- `-nc` no commits until I say so
- `-q` ask (AskUserQuestion) before acting if anything is ambiguous
- `-rc` raise rigor: verify end to end, re-run checks, edge cases, say what you could not verify; in planning, stress-test the plan
- `-a` analyze deeply first: read files, trace logic, weigh options
- `-p` plan mode and a plan for approval, even for small tasks; run Clarify first when installed
- `-m` persist it, generalized: rule to CLAUDE.md by scope, fact to memory; update, don't duplicate; say where. **New:** ask before writing to a file other people share (for example a project's committed CLAUDE.md).
- `-o` orchestrate this task (listed only when Planning is installed; runs Clarify first)
- `-away` / `-back` (listed only when Away mode is installed)

**Remove** today's no-flag default line ("assume sensibly, commit when natural, no web search unless needed"). "Commit when natural" makes Claude commit by default; Claude Code's normal behaviour stands instead.

### 5.3 The index (layer 3 of the install, section 7)

A short list of every part, one line each: name, what it is for, and a precise "use when" line, marked installed or not.
- Installed parts: the line tells Claude when to reach for it.
- Not installed parts: when the user's task clearly matches, Claude mentions the part once, with its card (section 8), and how to add it ("sync my setup, add <part>"). Once per task at most; if the user says no, not again that task.
- The quality of the "use when" lines decides whether this works. Write them as concrete triggers, not topics.

## 6. The menu: 13 questions instead of 40 (decided)

Each question shows its card(s) (section 8). Multi-select where marked. "Recommended" is rare on purpose: only Planning and Systematic debugging carry it (see Open item O2).

### 6.1 Planning (recommended): Clarify + Orchestration

**Clarify** (`payload/skills/clarify`, from obra/superpowers and mattpocock/skills, MIT). Arthur's reason for recommending it: it finds open questions the user never imagined were open.
- Triggers: the user says clarify or ask me everything; `-p`; `-o`; entering plan mode (Shift+Tab or Claude switching); and on its own before a big task only when something important is really unclear (not by file count). When it starts on its own: one line on why, stop at once if the user does not want it.
- **Verify:** whether a hook can detect entering plan mode. If not, rely on the skill description line ("use when entering plan mode").
- Fix: "a big task always gets plan mode" becomes "plan mode if the user uses it or chose the plan-mode work habit".
- Fix: the browser mockups write `.brainstorm/` into the project. Write it to the session scratchpad instead, or add it to the repo's `.git/info/exclude` (never to the committed `.gitignore`).

**Orchestration** (today `catalog/orchestration.json`).
- Turn it from an always-on rule into a skill run by `-o` or by an accepted suggestion. Delete `payload/rules/claude-manners--orchestration.md` as an always-on rule; move what still matters into `payload/skills/orchestration/SKILL.md`.
- Suggestion: after a quick look at the code (not before), if the task is big, ask once with a concrete reason ("this touches about 15 files across 3 modules"); if no, do not ask again for that task. This lives in the orchestration index line.
- Runs Clarify first. Keep the five agent files (sub-orchestrator, sonnet-worker, haiku-worker, planner, second-opinion), installed only with this group.
- **Drop** `payload/settings/fragments/models.json` (global `model`, `modelSettings` effort, `CLAUDE_CODE_SUBAGENT_MODEL`). Model choice is personal and tied to cost and plan limits; never set it.

### 6.2 Long sessions: compaction recovery, summary template, compaction window, Handoff

- **Shared script:** move `extract-user-messages.mjs` and `session-info.mjs` to `~/.claude/claude-manners/scripts/` (shipped from `payload/scripts/` or similar). Compaction recovery and Handoff both use that one copy; neither depends on the other.
- **Compaction recovery** (SessionStart hook, matcher `compact`; verified: its plain-text stdout reaches Claude). Keep the message, short: where the full transcript is, grep it, never read it whole, the command to extract the user's words, the user's words beat the summary. Print the away-mode line only when Away mode is installed.
- **Summary template, sub-option** (PreCompact hook that prints `compact-instructions.md`; verified: PreCompact stdout becomes instructions for the compaction summary; exit code 2 blocks compaction, so keep the hook a plain print). Trim to: (1) user instructions still in force, word for word, dropping ones that are done or superseded (do not copy every message forever: it grows with each compaction; the exact words stay in the transcript and recovery points to them), (2) current task and next steps, (3) decisions, (4) status, (5) tried and failed. Remove hard-coded Claude Code internals (the "~5,000 tokens per skill" and "25,000 total" claims).
- **Compaction window:** drop `autoCompactEnabled` (already the default). Ask about `autoCompactWindow` only when the user uses a 1M-context model; skip the question otherwise. Explain that a smaller context saves usage; options 400,000, 600,000, or their own number. Not a percentage (it would wrongly shrink 200k sessions). **Verify** the key name and behaviour in the settings reference.
- **Handoff** (`payload/skills/handoff`). Keep as is, plus: sending to another session needs question 6.11 (inbound sessions). Without it, go straight to the "paste this start line" fallback; the card says so. Old handoff folders are listed by Tidy (6.4) for the user to delete.

### 6.3 Away mode (with Bypass inside it)

- Keep the part (hooks, skill, wake-up timer, stop point, 72 hour limit).
- Bypass is asked inside this question, honestly: "For away mode to run fully unattended you need bypass mode; without it, it may stop and wait for you." Then the user chooses. Bypass is never recommended anywhere. Bypass = `permissions.defaultMode: bypassPermissions`, `skipDangerousModePermissionPrompt`, and the auto-approve-shell hook; its card quotes the docs warning ("Only use this mode in isolated environments like containers or VMs where Claude Code can't cause damage").
- Remove from the away-mode skill: "This counts as my request to update docs" (contradicts core rule 6).
- Make conditional: "Shell prompts are auto-allowed by a hook" only when Bypass is installed; the `-away 85` stop point only when the Status line is installed (it reads the status line's usage files), otherwise say the stop point is not available; `/tidy` at the end only when Tidy is installed; the "no automatic plan mode for 3+ files" line only when that work habit is installed.
- Card must say its hooks run on every prompt, tool call and stop, even when not away (local, no network, cheap).
- Card example (Arthur's): "You give Claude a big task, add -away and leave. When you come back the task is done and a final report is waiting: done, decided for you, needs you, skipped." Plus: "It won't push, merge, deploy or message anyone unless the task asked for it, and if a usage limit hits, it carries on after the reset."

### 6.4 Coding skills (multi-select)

- **Systematic debugging** (recommended; obra/superpowers). Fixes: an obvious one-line cause with a clear error may be fixed directly, the four phases are for anything not immediately clear; replace leftover wording ("your human partner's signals"); Phase 4 "write a failing test first" becomes "add a test if the project has tests".
- **TDD on request** (obra/superpowers). Change the trigger to "when the user asks for TDD or test-first" so it stops loading on every coding task. Delete the always-on override rule `claude-manners--test-driven-development.md` and its `-p` link. Soften "Write code before the test? Delete it. Start over." Move `writing-good-tests.md` to a place Systematic debugging can also point to, so the guide exists even without TDD.
- **Research** (mattpocock/skills). Write the findings file into the repo only when the user asks or the repo already has a notes folder; otherwise answer in chat with sources or save to the scratchpad. Use only for research that takes real reading; quick facts are answered directly.
- **Tidy.** Keep the read-only report and the "delete only your own throwaways, by exact path" rules. Remove every reference to the disk watchdog (3-day temp and 90-day backup auto-delete). Make containers generic ("containers you started", Docker or Podman). Add: list handoff folders older than a set age for the user to delete. Its one always-on line installs only when chosen.
- **Verification before completion** ships with the core, not in this question. Tone down "Skip any step = lying, not verifying".

### 6.5 Work habits (multi-select, equal choices)

- Plan mode automatically when a task touches 3 or more files (not under `-away`).
- Check the skill list before the first action and use every skill that fits, even unasked; name them in plans.

### 6.6 Answer style (multi-select)

- Short and direct (section 1 of today's core rules, unchanged).
- No em dash or en dash: keep "never write them"; **remove** "replace them in text you edit" (it changes the user's own content).

### 6.7 Writing (multi-select)

- **Plain writing** (blader/humanizer, Leonxlnx/taste-skill). Change "The user's CLAUDE.md wins (dash ban, brevity, PR description format)" to "if the user has rules on these, theirs win". Keep tender text only as one example among many.
- **PR description.** Remove the session-link line and the "Moved from the style-and-coding rules on 2026-11-24" note.

### 6.8 Design (one yes/no; sub-options only after a yes)

- **UI craft** (heydamir/unslop, CC-BY-4.0). Keep rule 0 (the project's design system wins). Mark links to `/real-design` and `/design-md` as "if installed".
- **Readable pages** (moved out of core rules). Its always-on line ("for any page, report, dashboard or Claude Doc, load readable-pages") installs only with it. Links to design skills and Playwright: "if installed". Screenshot check only when a browser tool exists. Remove "Moved from the core rules on 2026-11-24".
- **Real design** (nutlope/hallmark, MIT), off by default. Keep its ask-first rule (about 4 to 6 minutes per page). Its `.real-design/` working folder: scratchpad or `.git/info/exclude`, never committed by accident. `npm i -g puppeteer-core` stays its own yes/no; the card says the rendered checks are skipped without it. Remove `agents/openai.yaml` and the `opencode/slash` metadata.
- **Design MD** (VoltAgent/awesome-design-md, MIT), off by default. Only when the user calls `/design-md` or asks; never offered on its own. Card says plainly it copies real brands' colours and type as inspiration.

### 6.9 Extra abilities (multi-select)

- **Playwright browser** (official plugin). New card wording: "Gives Claude a real browser, for research on sites that need clicking through or JavaScript, testing web apps, and screenshots." Not "frontend only". Cost (verified): with tool search, on by default, only tool names load at session start and full definitions load when used; plugin servers included. **Verify** whether the Playwright plugin marks any tool to load upfront.
- **Video analysis.** Card adds that faster-whisper downloads its speech model the first time it transcribes. The setup checks for `ffmpeg` and `uv`; if missing, skip the part and say what to install. Missing Whisper only means no local transcript.
- **OCR (LiteParse)** (run-llama/llamaparse-agent-skills). Make it generic: keep the workflow (parse once to a file then search it, `--no-ocr` for born-digital PDFs, never send files to cloud OCR without asking); replace the language table with "pass the languages on the page, `--ocr-language <codes>`"; move the Armenian accuracy notes into a separate file the skill reads only for Armenian pages. Card no longer says "for Armenian documents". Needs `lit` and `uv`.

### 6.10 Terminal look (multi-select)

- **Status line** (opt-in, exact backup of the user's own, restored on uninstall). It also writes the usage files away mode reads.
- **Fullscreen** (`tui: fullscreen`), equal choice.
- **Session names** (session-id + namer hooks). Card cost, verified from the code: a small background Haiku call at prompt 1, prompt 3, then at growing gaps (3, 6, up to 12 prompts) and after a long pause. The "MO" title only with Planning installed.

### 6.11 Sessions and remote access (one choice)

- None / This PC only / All my sessions.
- This PC only: `crossSessionInbound: accept`. All my sessions: that plus `remoteControlAtStartup: true`; the card says every session becomes reachable through the account and Claude Code's own usage-limit auto-continue does not start.
- The "notify sessions" wording follows the choice (replaces today's "this PC only, never other machines" line in Workflow).
- Handoff's direct sending depends on this.
- **Verify** how messages reach sessions on other machines; if `remoteControlAtStartup` alone is not enough, say what is.

### 6.12 Claude Code settings (multi-select)

- **Readable text in any language** (`PYTHONUTF8=1`): ticked by default on Windows, still shown.
- **No background schedules** (`CLAUDE_CODE_DISABLE_CRON=1`): optional. Card: stops Claude setting up repeating in-session checks that quietly use usage; you lose scheduling them on purpose. **Verify** whether it also affects `/loop`.
- **Transcript retention** (`cleanupPeriodDays`): the user picks the number. **Verify** the default.
- **Worktree base** (`worktree.baseRef: fresh`, branches new worktrees from the remote default branch).
- **Quiet skills** (`skillOverrides`): the user picks which skills to turn off or make call-only, from a list. Never include `architecture`.
- **Dropped:** `disableWorkflows` (a "for everyone" key in a personal file) and `autoDreamEnabled` (undocumented).
- "Basics" no longer exists as a name.

### 6.13 Your setup (each asked only if it applies)

- **Multiple accounts.** First ask: "Do you use more than one Claude account on this PC and want them signed in at the same time?" Only on a yes, set it up. Make it generic: N accounts with names the user picks, not fixed to two. **Open:** whether N accounts is built now or after (see O4).
- **Memory layer.** Recommend having a memory layer in general. Memohopper is offered as one option, never "the best" and with no sales or contact pitch; if Arthur is connected to it, say so plainly on the card. Its rules and MCP server install only if the user picks it.

### 6.14 Outside the menu

- **Update notice** (once a day, git reads the repo's tags in the background, one line when a new version is out). Installed with the sync tool; only tells, never pulls. Can be turned off.
- **Contribute**, off unless the user asks. **Delete** its always-on rule (`claude-manners--contribute.md`, the "offer once to suggest it" line): it nags. Keep the ways to send an idea or a bug, and the owner's own branch-and-PR path.
- **Park** the issue-to-PR bot: remove `.github/workflows/suggestion.yml` and `.github/ISSUE_TEMPLATE/suggestion.yml` from the active repo (move `owner/suggestion.mjs` to `owner/parked/` with a note). Friends use normal issues or tell Arthur.

## 7. First install (decided): inform in layers, act once

Layer 1, everyone (about 20 seconds):
- A short intro: what the setup is, that it is a guest, that nothing is written without approval, that it all comes off cleanly.
- One question: **Core + recommended** / **Core only** / **Let me pick**.
- One summary screen: every file and setting it will touch, in plain words, plus how to undo it. One yes applies everything.
- A short "try first" note (for example `-d`, `-p`, `-o`).

Layer 2, optional: "show details" opens the cards. "Let me pick" walks the 13 questions with their cards.

Layer 3, later: the index suggests a part the user did not install at the moment it would help (section 5.3).

Rewrite `START.md` and the sync skill's First run section for this flow. Delete the current "ask about every part on its own" rule.

## 8. Cards (decided)

Every offer answers, in about four short lines:
- **What it is.**
- **When you'd need it.**
- **What you gain.**
- **What it costs**, honestly: tokens always on, tokens when used, disk, extra installs (Python, ffmpeg, uv, lit, npm globals), network, and anything it writes into projects (`.brainstorm/`, `.real-design/`, `DESIGN.md`, design docs, research notes). Say "not measured" instead of inventing a number.
- **A real example**, only where the part is not obvious from its name (Away mode, flags, Clarify, Playwright, Handoff). Not for parts like "readable text in any language".

Catalog changes: add fields for the group (question) a part belongs to, `when`, `gain`, `cost` (structured, covering the items above) and `example`; replace `level` values with `core`, `recommended`, `optional`; add a default-ticked flag (used by readable text on Windows); keep `needs`. Update `catalog/SCHEMA.md`, `sync/lib/catalog.mjs` validation and `owner/check.mjs`.

## 9. Sync tool (decided unless marked)

- **Install:** section 7. Write the entry point (Door 1), the chosen settings (Door 2), skills, agents, guest folder files. Everything recorded.
- **Update:** only when the user asks ("sync my setup"). It shows a plain-words change list of everything that would change, including the setup's own rule and skill text, settings changes listed explicitly, and diffs on request. New parts are offered with their card. Nothing applies without a yes (one yes for all, or item by item). Settings are never changed without being shown first.
- **Update notice:** section 6.14.
- **Uninstall:** remove the entry point, recorded settings (only where unchanged, ask otherwise), recorded files, restore backups exactly, then offer the outside items one by one (npm globals, plugin, `.venv`s, shell profile blocks from multiple accounts, `.git/info/exclude` lines it added). Report what stays (the clone, the guest folder's backups if the user keeps them).
- **Entry point missing:** see 4.2.
- **Open (O3):** keep proposal cards (`proposals/*.md`) as the per-change record the update screen reads, or replace them with a simpler per-release change list. Reset the history either way.
- Keep from today's engine: atomic writes, hashes, backups per run, rollback by run, crash detection, test mode (`CLAUDE_SETUP_TEST`).

## 10. Dropped (decided)

| Part or item | Files to delete |
|---|---|
| Telegram notifications | `catalog/notifications-telegram.json`, `payload/hooks/telegram-*`, `payload/settings/fragments/hooks-telegram.json`, `notifications-off.json` |
| Disk watchdog | `catalog/disk-watchdog.json`, `payload/tools/disk-watchdog.ps1`, `disk-watchdog-hidden.vbs` |
| Design lookup, and every mention of its source | `catalog/skill-design-lookup.json`, `payload/skills/design-lookup/`, its THIRD-PARTY-NOTICES entry (nextlevelbuilder/ui-ux-pro-max-skill), its proposal cards, the retired `skill-ui-ux-pro-max` stub, its line in `migrations/` |
| Architecture | `catalog/skill-architecture.json`, `payload/skills/architecture/`, its notices entry (anthropics/knowledge-work-plugins) |
| Lessons | `catalog/lessons.json`, `payload/lessons/` (Arthur keeps them in his own memory) |
| Usage tools | `catalog/usage-tools.json`, `payload/tools/usage/` (move `audit-transcripts.mjs` to `owner/` only if Arthur wants it there; otherwise delete) |
| Housekeeping as a bundle | `catalog/housekeeping.json`, `payload/settings/fragments/housekeeping.json` (two keys move to 6.12) |
| Global model settings | `payload/settings/fragments/models.json` |
| Session-link git rule | in `style-and-coding` and `pr-description` |
| "Commit when natural" | in the flags rule |
| "Never suggest a handoff" rule | in Workflow |
| TDD override rule | `payload/rules/claude-manners--test-driven-development.md` |
| Contribute auto-offer rule | `payload/rules/claude-manners--contribute.md` |
| Issue-to-PR bot | parked, section 6.14 |
| Upgrade machinery | section 3 |

THIRD-PARTY-NOTICES must keep exactly the entries of the parts that remain: mattpocock/skills, nutlope/hallmark, VoltAgent/awesome-design-md, heydamir/unslop, blader/humanizer, Leonxlnx/taste-skill, obra/superpowers, run-llama/llamaparse-agent-skills. MIT and CC-BY-4.0 require the notice to stay with the copied work; do not remove a notice for a part that is kept.

## 11. Links between parts to keep consistent

- `-o` and `-away` appear in the flags list only when their part is installed.
- Away mode: status line optional (stop point), Tidy optional (cleanup), Bypass asked inside, compaction recovery's away line only with Away mode.
- Plan mode appears in four places (work habit 6.5, Clarify, orchestration, away mode's guard). All four follow the user's choice in 6.5.
- Session names' MO titles only with Planning.
- Handoff direct sending only with 6.11.
- Readable pages and UI craft point to other design skills and Playwright only if installed.
- Systematic debugging points to the good-tests guide, which must exist without TDD.
- Clarify and orchestration both fire on `-p`, `-o` and plan mode.
- Quiet skills never lists a dropped skill.

## 12. Repo files to rewrite

- `README.md`: follow `plans/2026-12-08-readme.md` (its own plan), after the setup work is done (section 16, step 9).
- `START.md`, `CONTRIBUTING.md` (no bot; normal issues and PRs).
- The guide page: follow `plans/2026-12-08-guide-page.md` (its own plan), after the README.
- `sync/skill/SKILL.md` (install, update, rollback, uninstall flows above), `sync/INTERFACES.md`, `catalog/SCHEMA.md`.
- `.github/workflows/checks.yml` stays (`owner/check.mjs`, `node --test tests/unit/*.test.mjs`).

## 13. Out of scope

- Mac and Linux support (a later task). Do not add new Windows-only code where a portable way is just as easy, but do not port existing code now.

## 14. Open items for Arthur (ask before building these pieces)

- **O1.** Settled 2026-12-08: the rule file `~/.claude/rules/claude-manners.md` (4.2).
- **O2.** Recommended set: Planning and Systematic debugging only, or also compaction recovery (cheap, cannot break anything)? Is the update notice on by default?
- **O3.** Update records: keep proposal cards or switch to a simpler change list? (9)
- **O4.** Multiple accounts: build N accounts now, or ship two for now with the new ask-first flow?
- **O5.** `audit-transcripts.mjs`: move to `owner/` or delete?

## 15. Things to verify in the docs first (report each result)

1. Agents folder location for personal subagents (expected `~/.claude/agents/`).
2. Whether a hook can detect entering plan mode (for Clarify).
3. `autoCompactWindow`: exact key and behaviour.
4. `CLAUDE_CODE_DISABLE_CRON`: whether it affects `/loop`.
5. `cleanupPeriodDays` default.
6. How cross-session messages reach sessions on other machines.
7. Whether the Playwright plugin marks any tool to load upfront (check `/context` after install).

Already verified on 2026-12-08 (no need to recheck): CLAUDE.md `@` imports (relative, absolute and `~` paths, depth four, no dialog for user-scope files except in Cowork); `~/.claude/rules/` loads in every project; skill locations and symlink support; settings precedence; PreCompact stdout becomes summary instructions; SessionStart stdout reaches Claude; MCP tool search on by default; settings keys `cleanupPeriodDays`, `worktree.baseRef`, `disableWorkflows` exist, `autoDreamEnabled` does not.

## 16. Order of work

1. Verify section 15 and ask Arthur the open items in section 14 (one AskUserQuestion round).
2. Branch. Delete what sections 3 and 10 list.
3. Catalog schema and the 13 groups (section 8, 6).
4. Payload edits per part (section 6), then the core file and index (section 5).
5. Sync engine: guest folder, Door 1, Door 2, install, update, uninstall, status (sections 4, 7, 9).
6. `START.md`, `CONTRIBUTING.md`, `sync/skill/SKILL.md`, `sync/INTERFACES.md`, `catalog/SCHEMA.md` (section 12).
7. Tests: update `tests/unit`, add tests for the entry point, the missing-entry-point check, uninstall restoring a pre-existing status line, and collision skipping for skills. Run `node owner/check.mjs` and `node --test tests/unit/*.test.mjs`.
8. Dry run in test mode (`CLAUDE_SETUP_TEST=1`): the three install choices, an update with one changed rule and one changed setting, uninstall, then compare the config folder with its state before install. Report the result to Arthur with what differs. Keep the screenshot of the install summary screen from this run: the README needs it.
9. **When the setup changes above are complete and step 8 passes, move to the README:** follow `plans/2026-12-08-readme.md`.
10. **After the README, move to the guide page:** follow `plans/2026-12-08-guide-page.md`. The README's guide link must point to sections that exist there.
11. Release note: first line tells existing users to run "remove claude-manners" on their current install before pulling.

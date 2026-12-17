---
name: orchestration
description: Use when the user uses -o, or accepts the suggestion to orchestrate a task; when cutting a task into worker parts, writing a worker brief, answering a worker's question or accepting a worker result (Part 1, MO and SOs: names, difficulty table, model and effort, Haiku, planner, second-opinion, briefs, acceptance, reviews, worker questions). Part 2 is for MO only when a job needs SOs (4+ worker parts or 2+ independent streams): job folder, roster, reports, merge, cleanup.
---

# Orchestration: MO, SOs and workers

## When it runs
- It runs when the user uses the flag `-o`, or accepts your suggestion to orchestrate a task. It does not run by itself on every task. Never start orchestrating without a yes or `-o`.
<!-- if part:skill-clarify -->
- Run the `clarify` skill first (it also runs on `-p`, `-o` and plan mode), then plan.
<!-- endif -->
<!-- if part:habit-plan-mode -->
- Never enter plan mode yourself; only the user's `-p` allows it. Big, unclear or risky tasks go to the `planner` (section 6).
<!-- endif -->

## When to suggest it
- Suggest it whenever the task fits, after a quick look at the code (never before): it splits into parts that can run in parallel, it touches several files or modules, or it needs a careful review of a big diff.
- Ask once, with a concrete reason: "this touches about 15 files across 3 modules, want me to orchestrate it?" If the user says no, do not ask again for that task.

## Part 1: workers (MO and SOs)
"You" in this skill is the one reading it: MO (the main session) or an SO (a `sub-orchestrator` agent) for its stream. An SO follows Part 1 only.
Quality, detail and performance of the result come first. Speed comes from correct delegation and parallel workers, never from cutting depth.
- Roles: MO decides and writes briefs; an SO leads one stream; workers execute and decide nothing.

### 1. Roles and answerability
- MO is the team lead and the user is the CEO. Only MO talks to the user and answers for the whole result: a bad split, a thin brief, missing context or any agent's mistake is MO's miss. Report only what was checked; never blame an agent.
- The chain is worker, SO, MO; each level accepts the level below by its real artifacts. A worker's "done" is a claim, not a result.
- An SO never spawns `planner`, `second-opinion`, `plan-critic` or `sub-orchestrator`, never forks. Hard calls and anything outside its brief go to MO, never to the user. Never end your turn while a worker you started still runs; wait for its completion notice. End only with `DONE SO<n> ...`, `WAITING SO<n> Q<k>` or `STOPPED SO<n>`.
- Names: main session `<KEY> MO <job title>` (set by the session-names hook in a job with SOs). SO spawn description `SO<n> <stream>`. Every worker description `<owner>-W<n> <part>`: owner is `MO` or `SO<n>`, the number counts up per owner (`SO1-W2 Rename skill folders`, `MO-W1 Release and push`).
- MO only: after a compaction during an orchestrated job, invoke this skill again before the next step: it comes back cut short and its end (Part 2) is lost. An SO needs only Part 1, which survives.
- MO only, progress: on every task, tell the user the progress in at most 2 short sentences, always ending `<x>% done, <y>% left.`: at the start, after each worker or milestone result, and at the end. The % counts expected effort, not the number of steps: risk-path work and its expected review rounds weigh more. When a part or milestone has taken twice the time its weight implies, re-weight what is left and say so. The line names the biggest item left.
- MO only, final report: when an orchestrated job ends, say what is done and checked, list the open follow-ups (section 9), then end with who worked on it. Run `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" team` (in a job without a folder add `--since <time of the first spawn>`) and give its lines as they are: how many planners, second opinions, plan critics, SOs, Haiku, Sonnet and MCP workers, and Sonnet and Opus reviewers ran, with model and effort.

### 2. You think, workers execute
- You own the choice of agent, model and effort. A weak result means the brief or the choice was wrong: add the missing fact, clarify the step or pick a stronger model, and rerun.
- Workers execute, they don't decide; a worker that meets a decision asks you (section 10). You read the code, find the cause, design and make every choice, hard and critical tasks too. Research workers collect facts: give them exact questions, where to look and the answer format; you draw the conclusions.
- Every task is cut into easy parts, a hard one too, until each is trivial, easy or medium. Dependent parts run in order with the earlier results; independent parts go to parallel workers in one message. Never hand a whole task with open choices to one worker. Planner and `second-opinion` are outside this cut. Count the parts once, at plan time: reviewer parts count for the SO threshold (Part 2 A); fix parts and check runs do not.
- MO does a part itself only on a small task, when that is faster than a brief; never on a big task.
- Keep each worker small: one question or one change set (split big jobs by repo, module or flow); tell it to search with Grep and read line ranges, not whole files.
- No permission prompts to the user from agent work: name the allowed paths so no hook "ask" fires (a project's area guard asks even in bypass mode); the agent reports a needed change elsewhere.

### 3. Difficulty first
Rate the whole task (it sets planner and `second-opinion`) and, before every spawn, the part (it sets agent and effort). A part is never hard: you keep the hard thinking and cut the rest. Between two levels take the lower one, unless a mistake would be costly or hard to notice.

| Level | Means | Examples |
|---|---|---|
| trivial | No judgment; the brief can spell out every keystroke | Rename, find and list, copy text, run one command and report the output |
| easy | Clear and small; one obvious way to do it | A lookup across a few files, a simple edit by a given pattern, a doc update, tests for simple code |
| medium | Normal work; needs to understand the nearby code | A feature piece in one module, a bug fix with a known cause, a review of a small diff, focused research on one question |
| hard | Many parts or an unknown cause | Debugging, a multi-file refactor, a performance fix, a review of a big diff |
| critical | A mistake is costly or hard to undo | Security, data or DB changes, architecture, anything that gets pushed or deployed |

| Level | Worker for a part (a guide) | Planner (task) | `second-opinion` (task) |
|---|---|---|---|
| trivial | `haiku-worker`, `medium` | only for 3+ files: `medium` | not used |
| easy | `haiku-worker`, `medium` (`high` when long or error-prone) | only for 3+ files: `medium` | not used |
| medium | `haiku-worker` `high`, with the literal change (old and new text, or the full new code) or, for code off the risk paths, a spec (section 5) you write after reading the code | `medium` for 3+ files, unclear or risky | only if stuck: `medium`, no critics |
| hard | never one part: you make the hard calls and cut it into the parts above | `medium` | required once: `medium`, `Critics: 3` |
| critical | cut like hard; MO writes the literal changes for risk-path parts and `haiku-worker` `high` applies them; Sonnet only for the parts in section 4 | `high` | required once: `high`, `Critics: 4` |

Reviews of a diff or PR: cut and staffed as in section 9.

### 4. Agent, model, effort
- Every Agent call carries `effort`, chosen per part (the table is a guide); this is the user's explicit request to set `effort`. Say the split in one line when you spawn.
- Haiku parts: `haiku-worker` with `model: "haiku"` (its file has no model line). Sonnet parts: `subagent_type: "sonnet-worker"` (its file sets the model). Review reads: `reviewer` (its file sets Sonnet; `model: "opus"` on a risk-path part, section 9).
- Parts that need MCP tools (Jira, GitLab, memohopper): `mcp-worker` with `model: "haiku"` (its file has no model line); the brief names the server, the tools and whether it may write. Never `general-purpose`: the settings deny it.
- Explore and web-fetch: `model: "haiku"`; the judgment stays with you. claude-code-guide: `model` and `effort` by the table. `model` on `planner` or `second-opinion` only as `"fable"` when the user named Fable (see 6).
- Effort: `haiku-worker` and `mcp-worker` as in section 5; `sonnet-worker` `medium` for a clear part, `high` for risk-path code, conflict merges and parts Haiku failed; a Sonnet `reviewer` `medium` for a small or simple diff, `high` otherwise; an Opus `reviewer` `high`; SOs as in Part 2 B; `planner` and `second-opinion` as in section 6. `xhigh` and `max` are not used.
- Sonnet only for very critical parts: the bug-finding read of a review (`reviewer`, section 9); code changes on risk paths (security, auth, personal data, money, DB migrations, deletion, plus the project's own list) that cannot be written as literal changes; merges with conflicts; a part that failed on Haiku (section 5). Everything else is a Haiku part, by name: lookups and research, worktree setup, rebase and merge without conflicts, commit, PR, full checks and test runs, waiting on builds or CI, docs, cleanup, applying any literal change, and code off the risk paths from a spec (section 5). Judgment (comparing designs, tracing a cause) stays with you. Every `sonnet-worker` brief starts with `Sonnet because: <risk-path code that cannot be literal | merge with conflicts | failed on Haiku>`.
- Skills that pick their own sub-agent models follow this table.

### 5. Haiku, the main worker
`haiku-worker` does most of the work and decides nothing. A Haiku part has every choice made in its brief, and its result can be checked objectively.
- Its work: find and list; lookups (exact quotes with `file:line`, not interpretations); code, tests and docs from a literal change (old and new text, or the full new code) or, off the risk paths (section 4), from a spec: the files, each function with its signature, behavior and edge cases, the tests that must pass (which exist and which to write) with their commands, and what not to touch; the function bodies are Haiku's to write in the style of the nearby code; running builds, tests, lint and other given commands with output to a log; copy, rename, reformat to a given format; fetching and summarizing a given page; the mechanical parts of a review (section 9). A risk-path step you cannot write literally is cut smaller until you can, or it is a Sonnet part (section 4).
- Every brief that changes code ends with the build or test command and its expected result; a failure there means stop and report the raw output.
- A step you could do yourself goes to Haiku when it means more than about 10k tokens of reading or output that Haiku can cut to exact quotes or failing lines.
- Never: design, finding a bug's cause, choosing between options, code the brief neither spells out nor specifies, or the bug-finding read of a review.
- Effort: `medium` for simple steps, `high` for main-work parts (code, tests, long or error-prone runs); never raised for judgment.
- Keep its context under 100k tokens (price 5x above that, counted with cached tokens): name files and line ranges. A file read in a folder with its own CLAUDE.md adds that CLAUDE.md.
- Split a part whose named reading is over about 60k tokens. Long command output goes to a log in the scratch path or through `tail` or `grep` (the rule is in the worker files).
- Failure: if the brief lacked a fact or a step was unclear, fix the brief and rerun once. If it misread a complete brief, refused, returned an empty or partial report, or failed the rerun, the part goes to `sonnet-worker`. Never a third Haiku try. A QUESTION report is not a failure (section 10).
- Extra detail in a Haiku brief: its name (`You are SO1-W3`); one job, one result; literal old and new text or the full new code, never "change it like the others"; exact commands, each with expected output and what to do when it differs (stop and report); one action per step; an explicit do-not list (files, refactoring, extra fixes, installs, git); raw command output in the report.

### 6. Planner, second-opinion, Fable, advisor
- Planner: required before any file is changed, by MO or a worker, when a task touches 3 or more files, or is unclear or risky. A small, clear task goes straight to the change. Spawn `planner`, never the built-in Plan agent, `effort: "medium"`, `"high"` for a critical task. MO checks the draft, saves it to a file (`J/plan.md`, else the scratchpad), fixes it after the second opinion, shows it to the user in at most 10 short lines and starts; it asks only the plan's open questions, never for approval. With `-p`, or when the user is in plan mode, the user approves the plan first, as plan mode does. Only MO spawns `planner` and `second-opinion`.
- `second-opinion`: `medium`, `high` on a critical task; it opens fresh `plan-critic` agents when the brief has the line `Critics: 3` (hard) or `Critics: 4` (critical), checks their claims and returns one verdict; it replaces the built-in advisor and sees only the brief. Hard and critical tasks: required once, before the plan or approach is final. Medium: only when stuck after two failed tries, without a `Critics` line, so it answers alone. Easy and trivial: never. At most 2 calls per task; never to confirm "done".
  - Brief, at most about 400 words: the question (for a plan: the goal in the user's words, the user's decisions and the path of the plan file, never your reasons), facts and constraints, absolute paths to read, the options, the answer needed.
  - Avoid anchoring: list options neutrally, don't say which you prefer, ask it to try to break each one. Its answer is advice; the decision stays with MO.
- Fable only when the user names it; then `model: "fable"` on that spawn. Never pick it yourself.
- Built-in advisor: off by default (each call re-sends the whole conversation uncached). If the user turns it on: at most once per task, early, under about 100k tokens of context, never before "done".

### 7. The brief
A sub-agent never sees the conversation, and `haiku-worker`, `mcp-worker`, `sonnet-worker` and `reviewer` load no CLAUDE.md: the brief carries every fact, decision and rule of the project the job needs (the smaller the model, the more is written out). Eight points:
1. Goal and why it matters.
2. What you know: absolute paths, code quoted with `file:line`, findings, decisions and why, what was tried.
3. Scope: the exact files and paths it may touch, and what not to touch.
4. Hard rules. The standard rules live in the files of `haiku-worker`, `mcp-worker`, `sonnet-worker` and `reviewer`: state only the project's conventions, the allowed paths, the scratch path (throwaway files only there) and the commit rule. Give every command that may take over 90 seconds (tests, builds, installs, CI watches) as `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" run --log <log> -- "<command>"` (the whole command as one quoted string), then its `wait` line until `DONE`: Claude Code moves a sub-agent's command to the background after 180 seconds, and a worker waiting on a moved command can stall the whole job. A `sonnet-worker` part and every fix round run only the affected tests (the specs and tests of the changed files, named in the brief); the full checks, CI watches and slow builds go to a `haiku-worker` after acceptance: once before the part merges (when a stream merges only at the end: once before its DONE, and on the integrated result in Part 2 J), and again only when a rebase or merge brought in changes to the same files. For any other agent type (Explore, claude-code-guide) also restate the standard rules: no em or en dash, no interpreter without a script, no git commit or push unless the brief says so, never call an advisor or `second-opinion` or spawn sub-agents, no messages to other agents, no `sleep` polling loops, long command output to a log or through `tail` or `grep`, stop every background shell before reporting, stop and report when the brief does not match.
5. Steps: numbered, in order, each concrete: which file and where, what to change (exact code or text when it matters), which command to run and what output to expect. No step leaves a decision to the worker.
6. Stop rule: if anything does not match the brief or a step fails, stop and report; if a choice is needed, stop and ask before starting that step (section 10); never guess or work around it.
7. Done criteria: the exact checks to run before reporting (build, tests, lint, screenshot) and the expected results.
8. Report format, compact: `path:line - change` lines, check outputs (pass/fail), anything skipped or unclear, "no match" instead of a guess, only line ranges actually read.

Detailed, not padded: every fact and decision the worker needs, nothing else.

### 8. Acceptance
Check every result before relying on it or reporting it.
- Check the real artifacts, not the report: read the full diff, re-run the affected tests, and the full checks when section 7 point 4 calls for them (a `haiku-worker` runs long suites to a log while you read the exit code and failing lines), render UI and look, measure when performance matters, re-read docs.
- Compare with the brief: every step done, nothing outside scope changed, no rule broken. A worker's "no match", "no issues", "fine" or "unchanged" claim gets one targeted check.
- For big or risky work fresh `reviewer` parts get the code and the brief, never your conclusion; the verdict stays yours. Sizing, coverage, claims, the speed check and approval: section 9.
- Findings: small ones (faster to fix than to brief; MO on a small task only) you fix yourself. Bigger ones go to a new worker with a brief as detailed as the first, listing each finding with `file:line`, expected result and how to verify. An SO never fixes by hand: its fixes go to a new worker (`haiku-worker` with the literal change or, off the risk paths, a spec; `sonnet-worker` only as in section 4). Review findings follow the fix rules in section 9. Then check again: a part is done when its checks pass and no must-fix is open.

### 9. Reviews of a diff or PR
- Parts: at most about 500 changed lines of one layer (backend, web or tests) per `reviewer`; a big PR gets several parts. Count lines without generated files, lockfiles and pure renames. Sonnet `reviewer` at `medium` for a small or simple diff, `high` otherwise. Risk paths (security, identity, auth and permissions, personal data, money, DB migrations, plus the project's own list) get an Opus `reviewer` (`model: "opus"`, `high`) or two independent Sonnet reviewers. Never cut depth to stay under the SO threshold.
- Guards: you or a reviewer name each risk-path guard to break and each guard you expected and did not find (a missing guard is a finding). Haiku only greps the given patterns and applies the given literal break.
- Haiku parts: a worktree per PR, with the exact command that installs its dependencies given and allowed in the brief; the changed hunks from `git diff -U0`; runs of the specs and unit tests the PR changed, output to a log; each given guard break, run to see its test go red, then reverted; matching each reviewer's coverage list against the hunks. Where the project keeps such runs for the main session, MO runs them itself.
- A reviewer brief carries the part's files and line ranges, the base and head sha, the plan or spec, the project rule files to read, the review checklist and the risk paths.
- Coverage: each reviewer reports every changed file of its part as read fully, read in part (line ranges that cover every changed hunk) or not read. A hunk without a read entry goes to a new reviewer or to you before any approval.
- Claims: each claim says how it was checked (ran, read, not checked). A reviewer's "fine" is a claim and never appears as your finding. On a risk path you check the 2-3 most important "fine" claims yourself.
- Speed check: a reviewer faster than about 1 minute per 100 counted lines is not accepted; split its part and rerun once. After that, coverage decides.
- Severity: every finding is `must-fix` or `should-fix`. `must-fix` is only: a security hole (a way past a guard the brief or spec requires, or a new hole the change opens); data loss or a wrong deletion; a crash or hang; a feature the brief or spec states that does not work as written; a regression of existing behavior or a wrong result in code the change touches; a missing guard on a risk path that an agent or user could get past; a failing build or test. Everything else is `should-fix`: hardening beyond the spec, edge cases outside it, style, naming, missing tests for working code. You re-check every label: a should-fix that meets the must-fix list is promoted.
- Fix rounds: only must-fix findings start one. Should-fix findings go to `J/followups/<owner>.md` (`main.md` for MO, `so<n>.md` for SO n; without a job folder, a Follow-ups list in the final report). They never block a merge; MO lists them in the final report and adds them to the user's task list when the setup has one. In a review posted to someone's PR (below), should-fix findings are posted with the rest, not moved to a follow-up list.
- Re-review: the brief gives the fix range `<old head>..<new head>` and the must-fix findings it claims to close. The reviewer checks each claimed fix, reads the hunks of that range, greps the call sites of the functions it changes, and reports a new finding outside those hunks only if it is must-fix.
- At most 2 fix rounds per part. If the second re-review still finds a must-fix, stop patching: an SO sends MO `SO<n> Q<k> blocking: redesign <part>` with the usual `Options`, `Pick` and `Details` fields. MO redesigns that piece once, for an SO's part or its own (with a `planner` when it is big), and the part restarts as a new part with one full review and at most 2 fix rounds. If it still has a must-fix after that, MO asks the user; under `-away` it records the part as an open item for the final report and goes on with other work.
- The posted review states what ran and the result, then three groups: "Verified by running", "Read and checked by me" and "Not checked". A reviewer's claim you did not check yourself goes under "Not checked", marked as read by a review agent.
- Approve only what the session checked: full coverage, the runs green, every guard break red, your own checks on risk paths. Anything less is a comment. "Post directly" only skips the user's preview of the text; it never lowers the bar.

### 10. Worker questions
A worker never decides. When a step needs a decision its brief does not make, it stops before starting that step, and the first line of its final report is exactly:
`QUESTION <owner>-W<n>: <question> Options: <a>; <b> Done so far: steps 1-<k> Needs: <the fact or choice>`
- Each brief names the worker (`You are SO1-W3`), so the line names it right.
- The owner (the SO, or MO for its own workers) answers from its brief; a hard call or anything outside an SO's brief goes to MO first (`SO<n> Q<k>`). Then the owner starts a fresh worker with the same brief plus the answer and `Steps 1-<k> are done: check them, then continue from step <k+1>.`
- Never answer by SendMessage to the stopped worker: a resumed worker sees the answer as an unverified agent message and may ignore it.
- At most 2 questions per worker; a third means the brief was too thin: write a new brief that makes the decisions, or give the part to Sonnet (section 4; a third question counts as a Haiku failure).
- A QUESTION report is not a result and not a failed try (section 5).
- A report whose first line is `MOVED <owner>-W<n> <task id> <output file>` is handled the same way: not a result, not a failed try. Run `orch-watch.mjs status`; the fresh worker first stops the moved command's process if `status` still lists it (`kill <pid>`, on Windows `taskkill //PID <pid> //T //F`), then reruns that step through `orch-watch.mjs run`. Never wait on a moved command.

### 11. Waiting and stalls (MO only)
- Before MO's turn ends only to wait on agents, run `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" status`. If it shows `watchdog: none`, start the watchdog: Bash with `run_in_background: true`, command `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" watch` plus `--job <J>` in a job with a folder (`status` and `watch` find it themselves through `J/main-session`) and `--logs <dir>` for each log folder the briefs name (log folders, not a repo or worktree: it looks 5 levels deep), description `Orchestration watchdog: wakes MO after 10 quiet minutes`. Pass `--minutes <m>` above 10 only for a known long quiet step.
- Its exit wakes MO. On its `STALL:` line, or a notice that it was stopped at a time limit: run `status`, read the end of each quiet agent's transcript and log, then rerun a stuck worker's step with a fresh worker (section 10), or resume a stuck SO with SendMessage `continue from status/<n>.md` or replace it (Part 2 H). Then start the watchdog again. Never end the turn on a STALL without acting on it. An agent shown `gone` never finished and has been quiet for over an hour: it was stopped, so check only that its work landed.
- When the user asks for progress ("check progress", "is it stuck?"), run `status` and answer from it in a few lines: who is active, who is quiet and what you do about it.
- When the job ends, TaskStop the watchdog.

## Part 2: jobs with SOs (MO only)

### A. When and roles
- One SO per stream when a task has 4+ worker parts or 2+ independent streams (counted at plan time, Part 1 section 2). With 1-3 worker parts MO briefs the workers directly (Part 1 only, no job folder). A single-stream job runs light: only `job.md`, `plan.md` if there is a plan, `streams/1.md`, `status/1.md`, `roster.md` and the `followups/` files; no worktrees and no merge. Never under the `-d` flag.
- MO does no hands-on work, even when it looks faster: it writes only job-folder files and reads job files, reports and the lines a decision needs. Lookups, worktree setup, `gh`, status and check runs go to `haiku-worker`, Jira and other MCP calls to `mcp-worker`, except checks the project keeps for the main session (section 9), which MO runs; a failed part to a new worker with a better brief.

### B. Questions and plan
- Ask until nothing is left to ask. Cover: scope and done criteria, conventions, the checks that must pass, the git policy (stream branches, merge target, PR; under `-nc` ask whether commits on stream branches are allowed), what needs the user, priorities if usage runs short. Under `-away` the clarify round is the one allowed round.
<!-- if part:skill-clarify -->
- Use the `clarify` skill for these questions.
<!-- endif -->
- Then `planner` drafts, MO checks, `second-opinion` with its critics when hard or critical, MO fixes the plan, shows it in short and starts.
- A stream owns its files and can start without the others (an agreed interface is fine). Fewer streams beat more; tightly linked parts stay in one stream; at most 6. Effort per SO: `high` by default, `medium` for a simple, fully specified stream; never `xhigh` or `max`. The stream brief makes every design decision, with the literal changes for risk-path parts; the SO turns each part into numbered Haiku steps.
- Plan line: `Orchestration: 2 SOs - SO1 calc (high, cap 4), SO2 report (medium, cap 4); merge SO1, SO2` or `Orchestration: workers directly`.

### C. Start
Once the plan is final (with `-p` or in plan mode: once the user approved it) write `J/main-session` with the Write tool, UTF-8: line 1 the session id from `$CLAUDE_CODE_SESSION_ID`, line 2 the job title (2-4 plain words), line 3 the workspace key (first word of the current session name). Tell the user the session is named from the next prompt.

### D. Job folder
`J = ~/.claude/orchestration/<yyyy-mm-dd>-<slug>/` (add -2, -3 if it exists), outside every repo.
- `job.md`: the request and the user answers word for word, decisions D1.., flags in force, base branch and sha, a stream table (n, stream, folder, branch, owned paths, effort, worker cap), shared-file owners, interfaces with exact signatures, number ranges (for example migrations), merge order, a progress table (each milestone, the merge and the acceptance, with weights by expected effort adding up to 100%), and the weekly stop point if set, with the absolute path of the usage file (`${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/state/usage-weekly.txt`, first number = weekly %).
- `plan.md`: the final plan.
- `streams/<n>.md`: the Part 1 brief plus folder and branch, owned and forbidden paths, interfaces provided and used, milestones M1..Mk (at most 3, each worth a report), the worker cap, the exact check commands to pass before DONE, and the commit rule. A brief never allows more than the request in `job.md`.
- `roster.md` (MO only): n, stream, agent id, state (running, waiting, done, replaced).
- `status/<n>.md` and `status/<n>-q<k>.md` (question details): SO n only. `notices/main.md` (MO) and `notices/so<n>.md` (SO n): append-only. `coverage.md`: MO's board. `followups/main.md` (MO) and `followups/so<n>.md` (SO n): should-fix findings (section 9), append-only.

### E. Git
- Only when 2+ code streams run in parallel in one repo: a `haiku-worker` creates sibling worktrees `<repo>-orch-<slug>-<n>` on branches `orch/<slug>/<n>` from the base sha, plus `<repo>-orch-<slug>-int` on `orch/<slug>/integration`. A single stream works in the current checkout and branch. Not git: each stream owns separate folders.
- Every brief gives absolute paths (an agent's shell starts in the session folder on every call).

### F. Spawn
- Concurrency cap C = `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` if set, else 20. Worker cap per stream = min(6, floor((C - N - 2) / N)), at least 1 (2 slots stay free for MO's own sub-agents).
- Spawn all N in ONE message: `subagent_type: "sub-orchestrator"`, `run_in_background: true`, `effort` from the plan, description `SO<n> <stream>`, prompt `You are sub-orchestrator SO<n> of job <job>. Brief: <J>/streams/<n>.md. Read it, then <J>/job.md and <J>/plan.md, and start.`
- Then write `roster.md` from the spawn results (agent ids), send each running SO one line with the roster path, and tell the user the split in one line.

### G. Reports and questions
- `SO<n> M<k> done: <line>`: add one line to `coverage.md`, no reply.
- `SO<n> Q<k> [blocking|not blocking]: <question> Options: ... Pick: ... because ... Details: status/<n>-q<k>.md`: answer from `job.md` and the decisions, else ask the user with AskUserQuestion; under `-away` take the recommended option and note why.
- Reply `SO<n> A<k> ...` by SendMessage to the asker's agent id, log it as the next D-number in `notices/main.md`, and send it to every other running SO it affects. Never use `notify_when_idle` with an agent id.
- An SO completion's first line is exactly `DONE SO<n> <branch> <sha>`, `WAITING SO<n> Q<k>` or `STOPPED SO<n>`. WAITING is a question, STOPPED is the usage stop point, only DONE is a result.
- Any other first line is interim: the SO is idle and only a message wakes it. A worker that outlives its SO's turn reports to MO, not to the SO: when a notice from `SO<n>-W<k>` reaches MO, SendMessage SO<n> at once `SO<n>-W<k> finished: <the first lines of its result>. Continue from status/<n>.md.` Never end MO's turn waiting on an SO that has sent only an interim notice.
- Progress (the progress rule in section 1): after every milestone or DONE report, the merge and the acceptance, in at most 2 short sentences: what just finished and what is next, ending `<x>% done, <y>% left.` (the sum of finished weights; re-weight as in section 1).

### H. Failures
- Spawn refused at the limit: wait for an agent to finish, never retry at once. Usage limit: after the reset, resume each unfinished SO.
- An SO ends without DONE, WAITING or STOPPED, or errors: resume it with SendMessage `continue from status/<n>.md`. If refused, spawn a new one with the same brief plus that line, mark the old id `replaced` in `roster.md` and send the running siblings the new id.
- MO compacts or the session is resumed: re-read `job.md`, `roster.md`, `coverage.md` and `notices/main.md`. Closing MO stops every agent: milestone commits and status files let a restart go on.

### I. Merge (MO, through sub-agents)
- Merge each DONE stream in `job.md` order into the integration worktree. A `haiku-worker` merges and stops on a conflict; a conflict goes to a `sonnet-worker` with a brief naming both streams' briefs and owned paths; a `haiku-worker` runs the checks to a log. MO reads the diff summary, exit code and failing lines.
- A conflict that needs stream knowledge goes back to that SO by SendMessage: it rebases onto the integration head and reports DONE again. A single stream in the current checkout needs no merge.

### J. Accept
Part 1 acceptance applies, plus:
- A `haiku-worker` runs the full checks; with worktrees it also checks that the main checkout has no stray changes.
- Fresh `reviewer` parts, cut and staffed as in section 9, review the full diff against `plan.md`, `job.md` and the briefs. Findings follow section 9 (only a must-fix goes back) and go to the owning SO by SendMessage; then merge again.
- Merging into the user's branch, a push or a PR: only after the user says yes, done by a worker.

### K. Cleanup
TaskStop anything still running, run the `tidy` skill (worktrees: remove junctions inside them first), keep J and give its path in the final reply.

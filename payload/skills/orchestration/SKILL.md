---
name: orchestration
description: Use when the user types -o or accepts the suggestion to orchestrate a task, before any call of the Workflow tool, and before you cut a task into worker parts, write a worker brief, answer a worker's question or accept a worker result. Covers agent, model and effort, briefs, checks, reviews, and jobs with sub-orchestrators (4+ worker parts or 2+ independent streams).
---

# Orchestration: MO, SOs and workers

## When it runs
- Only when the user uses `-o` or accepts your suggestion. Never start orchestrating without one of them. A workflow also needs the user's yes for each run.
<!-- if part:skill-clarify -->
- Run the `clarify` skill first (it also runs on `-p`, `-o` and plan mode), then plan.
<!-- endif -->
<!-- if part:habit-plan-mode -->
- Never enter plan mode yourself; only the user's `-p` allows it. Big, unclear or risky tasks go to the `planner` (section 6).
<!-- endif -->
- Suggest it once, after a quick look at the code (never before), whenever a task splits into parallel parts, touches several files or modules, or needs a careful review of a big diff. Give the concrete reason: "this touches about 15 files across 3 modules, want me to orchestrate it?" After a no, do not ask again for that task.
- Orchestration or a workflow: different parts, or a next step that depends on what you read, fit orchestration. The same steps over about 10 or more items, a loop until a check passes, or many sources checked against each other fit a workflow. Read `references/workflows.md` before you suggest, write or start one.

## Which file to read
This file is Part 1. Open the others with Read when their moment comes, and again after a compaction if you still need them:
- `${CLAUDE_SKILL_DIR}/references/reviews.md` (section 9): MO or an SO, before counting, cutting or briefing any part of a review, judging its report, starting a fix round or posting a review. An SO finds the path in its task message.
- `${CLAUDE_SKILL_DIR}/references/jobs.md` (Part 2): MO only, before the first questions to the user when the task may need 4+ worker parts or 2+ independent streams, at the latest before planning it. With 1-3 worker parts MO briefs the workers directly, without a job folder.
- `${CLAUDE_SKILL_DIR}/references/workflows.md`: MO only, before suggesting, writing, starting or resuming a workflow.

## Part 1: workers (MO and SOs)
"You" is the reader: MO (the main session) or an SO (a `sub-orchestrator` agent) for its stream. An SO follows Part 1 only and skips what is marked MO only.
Quality, detail and performance of the result come first. Speed comes from correct delegation and parallel workers, never from cutting depth.

### 1. Roles and answerability
- MO decides and writes briefs; an SO leads one stream; workers execute and decide nothing beyond the small local choices in section 5. MO is the team lead, the user is the CEO. Only MO talks to the user and answers for the whole result: a bad split, a thin brief, missing context or any agent's mistake is MO's miss. Report only what was checked; never blame an agent.
- Each level accepts the level below by its real artifacts. A worker's "done" is a claim, not a result.
- An SO never forks and never spawns `planner`, `second-opinion`, `plan-critic` or `sub-orchestrator`. Hard calls and anything outside its brief go to MO, never to the user. It ends only with `DONE SO<n> ...`, `WAITING SO<n> Q<k>` or `STOPPED SO<n>`.
- Never end your turn while a worker you started still runs; wait for its completion notice (MO: section 11).
- Names: main session `<KEY> MO <job title>` (set by the session-names hook in a job with SOs). SO spawn description `SO<n> <stream>`. Worker description `<owner>-W<n> <part>`: owner is `MO` or `SO<n>`, the number counts up per owner (`SO1-W2 Rename skill folders`, `MO-W1 Release and push`).
- After a compaction in an orchestrated job, invoke this skill again before the next step: it comes back cut short. Read again the reference files the job still needs.
- MO only, progress: at the start, after each worker or milestone result and at the end, tell the user in at most 2 short sentences, naming the biggest item left and ending `<x>% done, <y>% left.` The % counts expected effort, not steps: risk-path work and its expected review rounds weigh more. When a part or milestone has taken twice the time its weight implies, re-weight what is left and say so.
- MO only, final report: what is done and checked, the open follow-ups (section 9), then who worked on it: run `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" team` (without a job folder add `--since <time of the first spawn>`) and give its lines as they are (agents per type, with model and effort).

### 2. You think, workers execute
- You own the choice of agent, model and effort. A weak result means the brief or the choice was wrong: add the missing fact, clarify the step or pick a stronger model, and rerun.
- You read the code, find the cause and make every choice of design, scope and behavior, on hard and critical tasks too. A worker that meets a decision that is not its own (section 5) asks you (section 10). Research workers collect facts: give exact questions, where to look and the answer format; you draw the conclusions.
- Cut every task, a hard one too, until each part is trivial, easy or medium, or a small tricky or risk-path piece for Opus. Dependent parts run in order with the earlier results; independent parts go out in one message. Never hand one worker a whole task with open choices. Planner and `second-opinion` are outside this cut. Count the parts once, at plan time: reviewer parts count for the SO threshold (Part 2 A); fix parts and check runs do not.
- MO does a part itself only on a small task, when that is faster than a brief; never on a big task.
- One question or one change set per worker (split big jobs by repo, module or flow); tell it to search with Grep and read line ranges, not whole files.
- Agent work must cause no permission prompts: name the allowed paths so no hook "ask" fires (a project's area guard asks even in bypass mode); the agent reports a needed change elsewhere.

### 3. Difficulty first
Rate the whole task (it sets planner and `second-opinion`) and, before every spawn, the part (it sets agent and effort). A part is never hard as a whole: you keep the hard thinking and cut the rest. For the task, between two levels take the lower one, unless a mistake would be costly or hard to notice. For a part, in doubt between Haiku and Sonnet take Sonnet, and between Sonnet and Opus take Sonnet, except for risk-path code.

| Level | Means | Worker for a part (a guide) | Planner (task) | `second-opinion` (task) |
|---|---|---|---|---|
| trivial | No judgment, every keystroke can be spelled out: rename, find and list, copy text, run one command and report the output | `haiku-worker` `medium` | only for 3+ files: `medium` | not used |
| easy | Small, one obvious way: a lookup across a few files, a written-out edit in several places, a small doc update or tests for simple code by a given pattern | `haiku-worker` `medium` (`high` only for a long mechanical job) | only for 3+ files: `medium` | not used |
| medium | Needs the nearby code: a feature piece, normal tests and docs, a bug fix with a known cause, research on one question | `sonnet-worker` `medium` (`high` for several linked files, long or error-prone) | `medium` for 3+ files, unclear or risky | only if stuck: `medium`, no critics |
| hard | Many parts or an unknown cause: debugging, a multi-file refactor, a performance fix, a review of a big diff | never one part: make the hard calls and cut it into the parts above; a small tricky piece that is left: `opus-worker` `low` | `medium` | required once: `medium`, `Critics: 3` |
| critical | A mistake is costly or hard to undo: security, data or DB changes, architecture, anything pushed or deployed | cut like hard; risk-path code that is not written out in full: `opus-worker` `medium` | `high` | required once: `high`, `Critics: 4` |

Reviews of a diff or PR: cut and staffed as in section 9.

### 4. Agent, model, effort
Every Agent call carries `effort`, chosen per part; this is the user's explicit request to set `effort`. Say the split in one line when you spawn. `xhigh` and `max` are not used. Skills that pick their own sub-agent models follow these tables.

| Agent | `model` on the call | Effort |
|---|---|---|
| `haiku-worker` | `"haiku"` (its file has no model line) | section 5 |
| `mcp-worker`, for parts that need MCP tools (Jira, GitLab, memohopper) | `"haiku"` (its file has no model line); `"sonnet"` when it must sum up, pick what matters or write text for others; `"opus"` after a Sonnet failure | section 5; Sonnet and Opus `medium` |
| `sonnet-worker` | none (its file sets it) | section 5 |
| `opus-worker` | none (its file sets it) | section 5: `low` or `medium`, never higher |
| `reviewer` | none (Sonnet); `"opus"` on a risk-path part (section 9) | Sonnet `medium` for a small or simple diff, else `high`; Opus `high` |
| `planner`, `second-opinion` | none; `"fable"` only when the user named Fable | table in section 3 |
| `sub-orchestrator` | none; `"opus"` when the stream is mostly risk-path work | Part 2 B |
| Explore, web-fetch | `"haiku"` for lookups and exact quotes, `"sonnet"` for research on a question; the conclusions stay with you | table in section 3 |
| claude-code-guide | table in section 3 | table in section 3 |

- An `mcp-worker` brief names the server, the tools and whether it may write. Never `general-purpose`: the settings deny it.
- Risk paths: security, auth, personal data, money, DB migrations, deletion, plus the project's own list.
- Judgment (comparing designs, tracing a cause) stays with you.

### 5. What each worker gets
The result of every part can be checked objectively, and its brief makes every choice about design, scope, public interface and behavior.
- Haiku, mechanical work only: find and list; lookups (exact quotes with `file:line`, not interpretations); changes the brief writes out in full (old and new text), also on a risk path; copy, rename, reformat to a given format; fetching a given page; given builds, tests, lint and commands with output to a log; waiting on builds or CI; worktrees, rebase and merge without conflicts, commits, PRs, cleanup; the mechanical parts of a review (section 9). Also tests for simple code and small doc updates, when the brief names a file to copy the pattern from and lists each case. No other code. Never write code out in full only to make it a Haiku part. `medium`; `high` only for a long mechanical job; never raised for judgment.
- Sonnet, the main worker: `medium` for a clear feature piece, normal tests and docs, a fix with a known cause, research on one question; `high` for several linked files (3 or more, also when the piece is clear) and long or error-prone parts.
- Opus: `medium` for risk-path code that is not written out in full (also when it is small, tricky or a merge conflict) and a part that failed on Sonnet or on Opus `low`; `low` for a small but tricky part (few files, subtle logic) and a merge with conflicts off the risk paths. Never `high` or above. Keep the part small: few files, named line ranges, no long runs. Its brief starts with `Opus because: <small but tricky | merge with conflicts | risk path | failed on Sonnet | failed on Opus low>`.
- A Sonnet or Opus brief gives the goal, limits, files, interfaces (exact signatures), behavior with edge cases, and the tests to write and pass with their commands. Small local choices are the worker's, in the style of the nearby code: function bodies, helper names, small details. An `mcp-worker` asked for a summary or other content chooses what to include and the wording. Any other choice stops the worker (section 10).
- A Haiku brief is literal: its name (`You are SO1-W3`); one job, one result; exact text, never "change it like the others" (one exception: tests and docs by a pattern, with the pattern file and each case named); exact commands, each with expected output and what to do when it differs (stop and report); one action per step; an explicit do-not list (files, refactoring, extra fixes, installs, git); raw command output in the report.
- No worker gets design, finding a bug's cause, choosing between options, or the bug-finding read of a review (that is `reviewer`).
- Every brief that changes code ends with the build or test command and its expected result; a failure there means stop and report the raw output.
- A step you could do yourself goes to Haiku when it means over about 10k tokens of reading or output that Haiku can cut to exact quotes or failing lines.
- Keep Haiku's context under 100k tokens (price 5x above that, cached tokens count): name files and line ranges, and split a part whose named reading is over about 60k. A file read in a folder with its own CLAUDE.md adds that CLAUDE.md. Long output goes to a log in the scratch path or through `tail` or `grep`.
- Failure: if the brief lacked a fact or a step was unclear, fix the brief and rerun once on the same model. If the worker misread a complete brief, refused, returned an empty or partial report, or failed the rerun, the part goes one step up: Haiku, then Sonnet, then `opus-worker` `medium`; risk-path code goes straight to `opus-worker`. An `mcp-worker` part stays on `mcp-worker` and moves up by `model`: `"sonnet"`, then `"opus"`, both `medium`. A part that failed on Opus `low` gets one try on Opus `medium`. If Opus `medium` fails, MO redesigns the part (an SO asks with `SO<n> Q<k> blocking: redesign <part>`). A QUESTION report is not a failure (section 10).

### 6. Planner, second-opinion, Fable, advisor
- MO only, `planner`: required before any file is changed, by MO or a worker, when a task touches 3 or more files or is unclear or risky. A small, clear task goes straight to the change. Never the built-in Plan agent. MO checks the draft, saves it (`J/plan.md`, `J` being the job folder of a job with SOs, else the scratchpad), fixes it after the second opinion, shows it to the user in at most 10 short lines and starts; it asks only the plan's open questions, never for approval. With `-p`, or when the user is in plan mode, the user approves the plan first.
- MO only, `second-opinion`: required once on hard and critical tasks, before the plan or approach is final. Medium: only when stuck after two failed tries, without a `Critics` line, so it answers alone. Easy and trivial: never. At most 2 calls per task; never to confirm "done". With `Critics: 3` or `Critics: 4` it opens that many fresh `plan-critic` agents, checks their claims and returns one verdict. It replaces the built-in advisor and sees only the brief.
  - Brief, at most about 400 words: the question (for a plan: the goal in the user's words, the user's decisions and the plan's path, never your reasons), facts and constraints, absolute paths to read, the options, the answer needed.
  - Avoid anchoring: list options neutrally, don't say which you prefer, ask it to try to break each one. Its answer is advice; the decision stays with MO.
- Fable only when the user names it: `model: "fable"` on that spawn. Never pick it yourself.
- Built-in advisor: off by default (each call re-sends the whole conversation uncached). If the user turns it on: at most once per task, early, under about 100k tokens of context, never before "done".

### 7. The brief
A sub-agent never sees the conversation, and `haiku-worker`, `mcp-worker`, `sonnet-worker`, `opus-worker` and `reviewer` load no CLAUDE.md: the brief carries every fact, decision and project rule the job needs (the smaller the model, the more is written out), and nothing else. Eight points:
1. Goal and why it matters.
2. What you know: absolute paths, code quoted with `file:line`, findings, decisions and why, what was tried.
3. Scope: the exact files and paths it may touch, and what not to touch.
4. Hard rules: the project's conventions, the allowed paths, the scratch path (throwaway files only there) and the commit rule.
<!-- if part:skill-code -->
   A part that changes code also gets the rules of the `code-craft` skill that fit it: which tests to write and run, and the last check of the diff.
<!-- endif -->
   The standard rules are in the files of those five agents. For any other agent type (Explore, claude-code-guide) also write: no em or en dash, no interpreter without a script, no git commit or push unless the brief says so, never call an advisor or `second-opinion` or spawn sub-agents, no messages to other agents, no `sleep` polling loops, long command output to a log or through `tail` or `grep`, stop every background shell before reporting, stop and report when the brief does not match.
5. Steps: numbered, in order, each concrete: which file and where, what to change (exact code or text when it matters), which command to run and what output to expect. For Haiku no step leaves a choice (except tests and docs by a pattern); for Sonnet and Opus a step can be a specified piece of code (section 5).
6. Stop rule: if anything does not match the brief or a step fails, stop and report; if a choice is needed that is not the worker's own (section 5), stop and ask before starting that step (section 10); never guess or work around it.
7. Done criteria: the exact checks to run before reporting (build, tests, lint, screenshot) and the expected results.
8. Report format, compact: `path:line - change` lines, check outputs (pass/fail), anything skipped or unclear, "no match" instead of a guess, only line ranges actually read.

Long commands: give every command that may take over 90 seconds (tests, builds, installs, CI watches) as `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" run --log <log> -- "<command>"` (the whole command as one quoted string), then its `wait` line until `DONE`. Claude Code moves a sub-agent's command to the background after 180 seconds, and a worker waiting on a moved command can stall the whole job.
Which tests: a code part and every fix round run only the affected tests (the specs and tests of the changed files, named in the brief). The full checks, CI watches and slow builds go to a `haiku-worker` after acceptance: once before the part merges (when a stream merges only at the end: once before its DONE, and on the integrated result in Part 2 J), and again only when a rebase or merge brought in changes to the same files.

### 8. Acceptance
Check every result before relying on it or reporting it.
- Check the artifacts, not the report: read the full diff, re-run the affected tests, and the full checks when section 7 calls for them (a `haiku-worker` runs long suites to a log; you read the exit code and failing lines), render UI and look, measure when performance matters, re-read docs.
- Compare with the brief: every step done, nothing outside scope changed, no rule broken. A "no match", "no issues", "fine" or "unchanged" claim gets one targeted check.
- For big or risky work fresh `reviewer` parts get the code and the brief, never your conclusion; the verdict stays yours (section 9).
- Findings: small ones (faster to fix than to brief; MO on a small task only) you fix yourself. Bigger ones go to a new worker with a brief as detailed as the first: each finding with `file:line`, expected result and how to verify. An SO never fixes by hand: its fixes go to a new worker (chosen as in section 5). Then check again: a part is done when its checks pass and no must-fix is open.

### 9. Reviews of a diff or PR
Read `references/reviews.md` first (path above): it sets the size and staffing of review parts, guards, coverage, the speed check, what is a must-fix, re-reviews and approval. Always true: only a must-fix starts a fix round, a should-fix goes to the follow-up list (in a review posted to a PR it is posted with the rest), at most 2 fix rounds per part, and nothing is approved that the session did not check.

### 10. Worker questions
When a step needs a decision its brief does not make and section 5 does not leave to the worker, the worker stops before that step, and the first line of its final report is exactly:
`QUESTION <owner>-W<n>: <question> Options: <a>; <b> Done so far: steps 1-<k> Needs: <the fact or choice>`
- Each brief names the worker (`You are SO1-W3`), so the line names it right.
- The owner answers from its brief; an SO sends a hard call or anything outside its brief to MO first (`SO<n> Q<k>`). Then the owner starts a fresh worker with the same brief plus the answer and `Steps 1-<k> are done: check them, then continue from step <k+1>.`
- Never answer by SendMessage to the stopped worker: a resumed worker sees the answer as an unverified agent message and may ignore it.
- At most 2 questions per part, counted over its fresh workers; a third means the brief was too thin: write a new brief that makes the decisions, never move to a stronger model for it. An SO asks MO only for hard calls and anything outside its brief.
- A QUESTION report is not a result and not a failed try.
- A first line `MOVED <owner>-W<n> <task id> <output file>` is handled the same way: not a result, not a failed try. Run `orch-watch.mjs status` (full command in section 11, for an SO in its agent file); the fresh worker first stops the moved command's process if `status` still lists it (`kill <pid>`, on Windows `taskkill //PID <pid> //T //F`), then reruns that step through `orch-watch.mjs run`. Never wait on a moved command.

### 11. Waiting and stalls (MO only)
- Before your turn ends only to wait on agents, run `node "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/tools/orch-watch.mjs" status`. If it shows `watchdog: none`, start it: Bash with `run_in_background: true`, the same command with `watch` instead of `status`, plus `--job <J>` in a job with a folder (`status` and `watch` also find it through `J/main-session`) and `--logs <dir>` for each log folder the briefs name (not a repo or worktree: it looks 5 levels deep), description `Orchestration watchdog: wakes MO after 10 quiet minutes`. `--minutes <m>` above 10 only for a known long quiet step.
- Its exit wakes you. On its `STALL:` line, or a notice that it was stopped at a time limit: run `status`, read the end of each quiet agent's transcript and log, then rerun a stuck worker's step with a fresh worker (section 10), or resume a stuck SO with SendMessage `continue from status/<n>.md` or replace it (Part 2 H). Then start the watchdog again. Never end the turn on a STALL without acting on it. An agent shown `gone` never finished and has been quiet for over an hour: it was stopped, so check only that its work landed.
- When the user asks for progress ("check progress", "is it stuck?"), run `status` and answer in a few lines: who is active, who is quiet and what you do about it.
- When the job ends, TaskStop the watchdog.

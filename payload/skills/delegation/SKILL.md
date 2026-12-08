---
name: delegation
description: Use when cutting a task into worker parts and before the first sub-agent spawn in a task (Agent tool: workers, haiku-worker, planner, second-opinion, Explore), when writing a worker brief, and when accepting a worker result. The user's full rules: difficulty table with model and effort, Haiku, planner, second opinion, advisor, brief format and acceptance.
---

# Delegation: sub-agents and model roles (detail)

Moved from the sub-agents rule on 2026-11-24. "The table" means the difficulty tables below. A sub-orchestrator (orchestration skill) leads its stream and follows all of this: where this skill says Opus, read the orchestrator of the part. It never spawns `planner` or `second-opinion`; hard calls go to main.

- **Only Opus answers for results.** Every sub-agent result (Sonnet, Haiku or the planner model, at any effort) is Opus's own result, and only Opus is responsible for it to me. A worker's "done" is a claim, not a result. With sub-orchestrators the chain is worker, sub-orchestrator, main: each level accepts the level below by its real artifacts.
  - Opus gives every agent all the context and instructions it needs, whatever model and effort it runs on: the facts Opus already has, the decisions made, exact paths and line ranges, the steps and the checks. The agent never has to rediscover what Opus knows.
  - The smaller the model, the more is written out: Haiku gets every fact and every step.
  - Opus also owns the choice of agent, model and effort for each part.
  - A weak result means the brief or the choice was wrong. Opus fixes that (adds the missing fact, clarifies the step, picks a stronger model) and reruns, or does the part itself.
- **Workers execute, they don't decide.** Opus does the thinking first: reads the code, finds the cause, picks the design and makes every choice. The worker gets a step-by-step brief and follows it exactly. Research workers (read-only lookups) get exact questions, where to look and the answer format; Opus draws the conclusions. This holds for hard and critical tasks too: the hard part is Opus's own thinking; a worker gets an easy part with every choice made.
- **Difficulty first.** Opus rates the whole task (it sets planner and second opinion) and, before every spawn, the part (it sets model and effort). A part is never hard: Opus keeps the hard thinking (investigation plan, root cause, design, every choice) and cuts the rest until each part is trivial, easy or medium. Between two levels take the lower one, unless a mistake would be costly or hard to notice.

  | Level | Means | Examples |
  |---|---|---|
  | trivial | No judgment; the brief can spell out every keystroke | Rename, find and list, copy text, run one command and report the output |
  | easy | Clear and small; one obvious way to do it | A lookup across a few files, a simple edit by a given pattern, a doc update, tests for simple code |
  | medium | Normal work; needs to understand the nearby code | A feature piece in one module, a bug fix with a known cause, a review of a small diff, focused research on one question |
  | hard | Many parts or an unknown cause | Debugging, a multi-file refactor, a performance fix, a review of a big diff |
  | critical | A mistake is costly or hard to undo | Security, data or DB changes, architecture, anything that gets pushed or deployed |

  | Level | Worker for a part (a guide; effort is chosen per part) | Planner (task) | Second opinion (task) |
  |---|---|---|---|
  | trivial | `haiku-worker`, `medium` (`low` for a single command) | not used | not used |
  | easy | `haiku-worker`, `medium` (`high` or `xhigh` when long or error-prone); Sonnet `medium` only when it needs understanding of code | not used | not used |
  | medium | Sonnet `medium` (`high` when tricky); mechanical steps to `haiku-worker` | `xhigh` | only if stuck: `xhigh` |
  | hard | never one part: Opus makes the hard calls and cuts it into the parts above | `xhigh` | required once: `xhigh` |
  | critical | cut like hard; its Sonnet parts at `high`, mechanical steps to `haiku-worker` | `max` | required once: `xhigh` |

- **Pass it explicitly on every spawn. This is my explicit request to set `effort`.** Every Agent call carries `effort`, chosen per part; the table is a guide. Sonnet is the default worker model (`CLAUDE_CODE_SUBAGENT_MODEL` in `~/.claude/settings.json` env); for Haiku spawn `haiku-worker` with `model: "haiku"` (it has no model line, so without `model` it would run on Sonnet). Built-in Explore and web-fetch get `model: "haiku"` for find-and-list and fetching, and Sonnet when the question needs judgment; claude-code-guide gets `model` and `effort` by the table. Pass `model` to `planner` or `second-opinion` only as `model: "fable"` when Fable was chosen on purpose (see Fable below). Say the split in one line when you spawn ("4 workers: 2 Haiku mechanical, 2 Sonnet (1 medium, 1 hard)"). Skills that pick their own sub-agent models follow this table instead.
- **`max` is rare:** only for the planner on a critical task; Sonnet workers never run above `high`. Research and lookups are mechanical parts for Haiku unless they need judgment (comparing designs, tracing a cause), which makes them Sonnet parts.
- **Keep each worker small.** One question or one change set per worker; split big jobs (one repo, module or flow per worker); tell it to search with Grep and read line ranges, not whole files or whole repos. Broad workers grow very large contexts and cost the most.
- **Haiku 5.5 does every mechanical part.** When a task splits, cut it into judgment parts (Sonnet) and mechanical parts (`haiku-worker`: `~/.claude/agents/haiku-worker.md`, no CLAUDE.md, small tool set, spawned with `model: "haiku"`). A part is mechanical when every choice is already made: Opus can write out every fact, path and step, and the result can be checked objectively.
  - Mechanical: find and list; lookups and fact collection (exact quotes with `file:line`, not interpretations); literal edits from a design Opus or a Sonnet worker made (exact old and new text); running builds, tests, lint and other given commands with the output saved to a log file; copy, rename, reformat to a given format; fetching and summarizing a given page.
  - In acceptance too: a `haiku-worker` may run long check suites, but Opus reads the exit code and the log's failing lines itself, never only Haiku's report.
  - Inside a task Opus does itself: a mechanical step goes to Haiku when it means more than about 10k tokens of reading or output that Haiku can cut down to exact quotes or failing lines. Opus reads the lines a decision depends on.
  - Never: design, debugging, review, choosing between options, or code that needs understanding. Opus makes the design and the choices; code that needs understanding, a review or a focused investigation step is a Sonnet part.
  - Effort: chosen per part, usually `medium`; `high` or `xhigh` for a long or error-prone mechanical part (many literal edits, a long log cut to failing lines). Never raise Haiku's effort for judgment: a judgment part goes to Sonnet.
  - Keep its context under 100k tokens (above that its price is 5x, counted with cached tokens): name the files and line ranges, one job per worker. It starts small (about 11k when tested), but reading a file in a folder with its own CLAUDE.md (e.g. `~/.claude/`, a project's docs folder) adds that CLAUDE.md to its context.
  - Failure: when the brief lacked a fact or a step was unclear, Opus fixes the brief and reruns Haiku once; when Haiku misread a complete brief, refused, or returned an empty or partial report, that part goes to Sonnet. Never a third Haiku try.
- **Planner (the planner model, see the sub-agents rule):** for a big task (3+ files, plan mode, a new feature or project), spawn the `planner` agent (`~/.claude/agents/planner.md`) to draft the plan, instead of the built-in Plan agent. Effort `xhigh`; pass `effort: "max"` for a critical task (security, data or DB, architecture, anything pushed or deployed). Opus checks the draft, then presents the plan to me.
- **Second opinion (the planner model, see the sub-agents rule; `second-opinion` agent), always at effort `xhigh`.** It replaces the built-in advisor. It sees only the brief Opus writes, never the conversation.
  - Hard and critical tasks: required once, before the plan or approach is final. Medium tasks: only when stuck after two failed tries. Easy and trivial: never.
  - At most 2 calls per task. Never to confirm "done": the acceptance step covers that.
  - The brief, about 400 words at most: the question, the facts and constraints, absolute paths to read (not pasted files), the options, and the answer needed.
  - Avoid anchoring: list the options neutrally, don't say which one Opus prefers or has already picked, and ask it to try to break each one.
  - Its answer is advice. The decision stays Opus's.
- **Fable 5.2 only on purpose.** Use it only when my message names Fable, or when Opus suggests it in one line (at most once per task, when an Opus result fell short on a very hard case) and I say yes. Then pass `model: "fable"` on that spawn (planner, second opinion or a worker). Never pick Fable on your own.
- **Built-in advisor: off by default.** Each call re-sends the whole conversation uncached, so it is the most expensive call there is. I may turn it on for one session (`claude --advisor <model>`; `/advisor <model>` saves it for later sessions too). Then: at most once per task, early, while the context is small (under about 100k tokens), and never before "done".
- **Every task is cut into easy parts, a hard one too.** Opus does the thinking (what to read, the cause, the design, every choice; research workers may collect facts), then cuts the work into parts that are easy to complete from a brief: Sonnet does the main work, `haiku-worker` every trivial, mechanical or no-reasoning step. Dependent parts run in order, each with the results before it; independent parts go to parallel workers in one message. Never hand a whole task with open choices to one sub-agent. Opus does a part itself only when it is faster to do than to brief (an answer, a single lookup, one file read, an edit of a few lines). The planner, the second-opinion agent and acceptance reviewers, check runs and fix workers are outside this cut.
- **No permission prompts to me from agent work.** Write briefs so agents only touch paths that raise no hook "ask" (a project's ownership or area guard prompts even in bypass mode): name the allowed paths, and have the agent report a needed change elsewhere instead of making it.
- **Briefs are very detailed and step by step.** A sub-agent never sees the conversation, the files Opus read or what was decided (Explore, Plan and `haiku-worker` load no CLAUDE.md). Every brief is self-contained:
  1. Goal and why it matters.
  2. What I already know: absolute paths, the relevant code quoted with `file:line`, findings, decisions made and why, what was tried.
  3. Scope: the exact files and paths it may touch, and what not to touch.
  4. My hard rules restated (no em/en dash, never start an interpreter without a script, don't call the advisor or the second-opinion agent, don't spawn sub-agents, throwaway files only in my scratchpad (give the path), conventions that apply), plus the worker-only rules: no git commit or push unless the brief says so, never a `Claude-Session` line or session link in a commit, no messages to other agents, no `sleep` polling loops (wait for the completion notice), and every background shell you started stopped before you report.
  5. Steps: numbered, in order, each one concrete: which file and where, what to change (the exact code or text when it matters), which command to run and what output to expect. No step leaves a decision to the worker.
  6. Stop rule: if anything doesn't match the brief (a file, line or output differs), a step fails, or a choice is needed, stop and report back. Never guess or work around it.
  7. Done criteria: the exact checks the worker runs before reporting (build, tests, lint, screenshot) and the expected results.
  8. Report format: what was done per step, `file:line` of each change, check outputs (pass/fail), and anything skipped, unclear or not verified. Ask for it compact: `path:line - change` lines, "no match" instead of a guess, and only line ranges actually read.
- Detailed, not padded: the brief carries every fact and decision the worker needs, so it rediscovers and decides nothing; leave out what doesn't help it do the steps.
- **Extra detailed briefs for Haiku and other small models.** On top of the 8 points:
  - One job per worker, with one result.
  - Literal text: the exact old text and the exact new text, never "change it like the others".
  - Exact commands, each with its expected output, and what to do when the output differs (stop and report).
  - Tiny steps: one action per step, in order, with no "then handle the rest".
  - An explicit do-not list: files it must not touch, no refactoring, no extra fixes, no installs, no git.
  - It reports raw command output, not a summary of it.
  - Every rule and fact from the CLAUDE.md and rules files the job needs (conventions, allowed paths): `haiku-worker` loads none.
- **Acceptance: Opus checks every result before relying on it or reporting it to me.**
  - Check the real artifacts, not the report: read the full diff, re-run build and tests (a `haiku-worker` may run long suites with the output saved to a log; Opus reads the exit code and the failing lines itself), render UI and look at it, measure when performance matters, re-read docs.
  - Compare with the brief: every step done, nothing outside scope changed, no rule broken.
  - A worker's "no match", "no issues" or "unchanged" claim gets one targeted check before you rely on it.
  - For big or risky work Opus may also run a fresh reviewer sub-agent (Sonnet, effort by the table; give it the code and the brief, not Opus's conclusion). The verdict stays Opus's.
  - Findings: small ones (faster to fix than to brief, e.g. a few lines with an obvious fix) Opus fixes itself. Bigger ones go to a new worker with a brief as detailed as the first, listing each finding with `file:line`, the expected result and how to verify it. Then Opus checks again.
  - Nothing is reported to me as done until it passes this check.

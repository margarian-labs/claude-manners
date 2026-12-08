---
name: orchestration
description: Use for every big task (3+ files, a new feature or 2+ work streams) right after the grilling - plan the streams, then run one sub-orchestrator agent per stream from the main session. Job folder, briefs, roster, reports, questions, failures, merge, acceptance, cleanup.
---

# Orchestration: main session plus one sub-orchestrator per stream

## A. Roles
- Main (Opus high) is the team lead and the user is the CEO. Main grills, plans, decides anything that crosses streams, answers questions, merges and accepts. It is the only one who talks to the user and answers for the whole result: a bad split, a thin brief, missing context or any agent's mistake is main's miss. Report only what main has checked; never blame an agent.
- On a big task main does no hands-on work, even when doing it looks faster. Main writes only job-folder files; it reads job files, reports and the lines a decision needs. A failed part goes to a new worker with a better brief (Sonnet after a failed Haiku try). Lookups, worktree setup, Jira, `gh`, status and check runs go to `haiku-worker` (model haiku).
- Small tasks get no sub-orchestrator: workers directly. Never under the `-d` flag.

## B. Grill and plan
- Run the `grilling` skill until nothing is left to ask. Cover: scope and done criteria, conventions, the checks that must pass, the git policy (stream branches, merge target, PR; under `-nc` ask whether commits on stream branches are allowed), what needs the user, priorities if usage runs short. Under `-away` the grilling is the one allowed round.
- Then `planner` drafts, main checks, and `second-opinion` when the task is hard or critical.
- A stream owns its files and can start without the others (an agreed interface is fine). Fewer streams beat more; tightly linked parts stay in one stream; at most 6.
- Effort per sub-orchestrator: `xhigh` by default, `high` for a simple, fully specified stream, never `max`.
- Plan line: `Orchestration: 2 sub-orchestrators - S1 calc (xhigh, cap 4), S2 report (high, cap 4); merge S1, S2` or `Orchestration: workers directly`.

## C. Start
- After plan approval (under `-away` without `-p`: right after the plan), first write `J/main-session` with the Write tool (UTF-8): line 1 the session id from `$CLAUDE_CODE_SESSION_ID`, line 2 the job title (2-4 plain words), line 3 the workspace key (first word of the current session name).
- Tell the user the session namer will name the session `<KEY> Orchestrator <title>` from the next prompt.

## D. Job folder
`J = ~/.claude/orchestration/<yyyy-mm-dd>-<slug>/` (add -2, -3 if it exists), outside every repo.
- `job.md`: the request and the grilling answers word for word, decisions D1.., flags in force, base branch and sha, a stream table (n, stream, folder, branch, owned paths, effort, worker cap), shared-file owners, interfaces with exact signatures, number ranges (for example migrations), merge order, a progress table (every milestone of every stream, the merge and the acceptance, each with a weight; weights add up to 100%), and the weekly stop point if one is set, with the absolute path of the usage file (`${CLAUDE_CONFIG_DIR:-$HOME/.claude}/usage-weekly.txt`, first number = weekly %).
- `plan.md`: the approved plan.
- `streams/<n>.md`: the delegation skill's 8-point brief plus folder and branch, owned and forbidden paths, interfaces provided and used, milestones M1..Mk (at most 3, each worth a report), the worker cap, the exact check commands to pass before DONE, and the commit rule. A brief never allows more than the request in `job.md`.
- `roster.md` (main only): n, stream, agent id, state (running, waiting, done, replaced).
- `status/<n>.md` and `status/<n>-q<k>.md` (question details): sub-orchestrator n only. `notices/<writer>.md`: append-only, one per writer (`main`, `s<n>`). `coverage.md`: main's board.

## E. Git
- Only when 2+ code streams run in parallel in one repo: a `haiku-worker` creates sibling worktrees `<repo>-orch-<slug>-<n>` on branches `orch/<slug>/<n>` from the base sha, plus `<repo>-orch-<slug>-int` on `orch/<slug>/integration`.
- A single stream works in the current checkout and branch. Not git: each stream owns separate folders.
- Every brief gives absolute paths (an agent's shell starts in the session folder on every call).

## F. Spawn
- Concurrency cap C = `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` if set, else 20. Worker cap per stream = min(6, floor((C - N - 2) / N)), at least 1 (2 slots stay free for main's own sub-agents).
- Spawn all N in ONE message: `subagent_type: "sub-orchestrator"`, `run_in_background: true`, `effort` from the plan, description `S<n> <stream>`, prompt `You are sub-orchestrator S<n> of job <job>. Brief: <J>/streams/<n>.md. Read it, then <J>/job.md and <J>/plan.md, and start.`
- Then write `roster.md` from the spawn results (agent ids), send each running sub-orchestrator one line with the roster path, and tell the user the split in one line.

## G. Reports and questions
- `S<n> M<k> done`: add one line to `coverage.md`, no reply.
- `S<n> Q<k> [blocking|not blocking]`: answer from `job.md` and the decisions, else ask the user with AskUserQuestion; under `-away` take the recommended option and note why.
- Reply `S<n> A<k> ...` by SendMessage to the asker's agent id, log it as the next D-number in `notices/main.md`, and send it to every other running stream it affects. Never use `notify_when_idle` with an agent id.
- A completion whose first line is `WAITING S<n> Q<k>` is a question, `STOPPED S<n>` is the usage stop point, only `DONE S<n> <branch> <sha>` is a result.
- Progress: after every milestone or DONE report, after the merge and after acceptance, tell the user in at most 2-3 short sentences: `<x>% done, <y>% left.` (the sum of finished weights in the progress table), what just finished and what is next. Nothing else.

## H. Failures
- Spawn refused at the limit: wait for an agent to finish, never retry at once.
- A sub-orchestrator ends without DONE, WAITING or STOPPED, or errors: resume it with SendMessage `continue from status/<n>.md`. If refused, spawn a new one with the same brief plus that line, mark the old id `replaced` in `roster.md` and send the running siblings the new id.
- Usage limit: after the reset, resume each unfinished sub-orchestrator.
- Main compacts or the session is resumed: re-read `job.md`, `roster.md`, `coverage.md` and `notices/main.md`.
- Closing main stops every agent: the milestone commits and status files let a restart go on.

## I. Merge (main, through sub-agents)
- Merge each DONE stream in `job.md` order into the integration worktree. A Sonnet worker merges and resolves conflicts from a brief naming both streams' briefs and owned paths; a `haiku-worker` runs the checks with output to a log. Main reads the diff summary, the exit code and the failing lines.
- A conflict that needs stream knowledge goes back to that sub-orchestrator by SendMessage: it rebases onto the integration head and reports DONE again.
- A single stream in the current checkout needs no merge.

## J. Accept
- A `haiku-worker` runs the full checks on the result; with worktrees it also checks that the main checkout has no stray changes.
- A fresh Sonnet reviewer (high) reviews the full diff against `plan.md`, `job.md` and the briefs. Findings go to the owning sub-orchestrator by SendMessage; then merge again.
- Merging into the user's branch, a push or a PR only after the user says yes, done by a worker.

## K. Cleanup
- TaskStop anything still running, run the `tidy` skill (worktrees: remove junctions inside them first), keep J and give its path in the final reply.

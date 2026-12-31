# Part 2: jobs with SOs (MO only)

"Section N" means that section of `SKILL.md`; section 9 is `reviews.md`.

## A. When and roles
- One SO per stream when a task has 4+ worker parts or 2+ independent streams (counted at plan time, Part 1 section 2). With 1-3 worker parts MO briefs the workers directly (Part 1 only, no job folder). A single-stream job runs light: only `job.md`, `plan.md` if there is a plan, `streams/1.md`, `status/1.md`, `roster.md` and the `followups/` files; no worktrees and no merge. Never under the `-d` flag.
- MO does no hands-on work, even when it looks faster: it writes only job-folder files and reads job files, reports and the lines a decision needs. Lookups, worktree setup, `gh`, status and check runs go to `haiku-worker`, Jira and other MCP calls to `mcp-worker`, except checks the project keeps for the main session (section 9), which MO runs; a failed part follows the failure rule in section 5.

## B. Questions and plan
- Ask until nothing is left to ask. Cover: scope and done criteria, conventions, the checks that must pass, the git policy (stream branches, merge target, PR; under `-nc` ask whether commits on stream branches are allowed), what needs the user, priorities if usage runs short. Under `-away` the clarify round is the one allowed round.
<!-- if part:skill-clarify -->
- Use the `clarify` skill for these questions.
<!-- endif -->
- Then `planner` drafts, MO checks, `second-opinion` with its critics when hard or critical, MO fixes the plan, shows it in short and starts.
- A stream owns its files and can start without the others (an agreed interface is fine). Fewer streams beat more; tightly linked parts stay in one stream; at most 6. Model and effort per SO: Sonnet `high`; `model: "opus"` with `medium` only when the stream is mostly risk-path work; never `xhigh` or `max`. The stream brief makes every choice about design, scope, public interface and behavior; the SO turns each part into a worker brief (section 5).
- Plan line: `Orchestration: 2 SOs - SO1 calc (sonnet high, cap 4), SO2 login (opus medium, cap 4); merge SO1, SO2` or `Orchestration: workers directly`.

## C. Start
Once the plan is final (with `-p` or in plan mode: once the user approved it) write `J/main-session` with the Write tool, UTF-8: line 1 the session id from `$CLAUDE_CODE_SESSION_ID`, line 2 the job title (2-4 plain words), line 3 the workspace key (first word of the current session name). Tell the user the session is named from the next prompt.

## D. Job folder
`J = ~/.claude/orchestration/<yyyy-mm-dd>-<slug>/` (add -2, -3 if it exists), outside every repo.
- `job.md`: the request and the user answers word for word, decisions D1.., flags in force, base branch and sha, a stream table (n, stream, folder, branch, owned paths, model, effort, worker cap), shared-file owners, interfaces with exact signatures, number ranges (for example migrations), merge order, a progress table (each milestone, the merge and the acceptance, with weights by expected effort adding up to 100%), and the weekly stop point if set, with the absolute path of the usage file (`${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/state/usage-weekly.txt`, first number = weekly %).
- `plan.md`: the final plan.
- `streams/<n>.md`: the Part 1 brief plus folder and branch, owned and forbidden paths, interfaces provided and used, milestones M1..Mk (at most 3, each worth a report), the worker cap, the exact check commands to pass before DONE, the absolute path of `references/reviews.md`, and the commit rule. A brief never allows more than the request in `job.md`.
- `roster.md` (MO only): n, stream, agent id, state (running, waiting, done, replaced).
- `status/<n>.md` and `status/<n>-q<k>.md` (question details): SO n only. `notices/main.md` (MO) and `notices/so<n>.md` (SO n): append-only. `coverage.md`: MO's board. `followups/main.md` (MO) and `followups/so<n>.md` (SO n): should-fix findings (section 9), append-only.

## E. Git
- Only when 2+ code streams run in parallel in one repo: a `haiku-worker` creates sibling worktrees `<repo>-orch-<slug>-<n>` on branches `orch/<slug>/<n>` from the base sha, plus `<repo>-orch-<slug>-int` on `orch/<slug>/integration`. A single stream works in the current checkout and branch. Not git: each stream owns separate folders.
- Every brief gives absolute paths (an agent's shell starts in the session folder on every call).

## F. Spawn
- Concurrency cap C = `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` if set, else 20. Worker cap per stream = min(6, floor((C - N - 2) / N)), at least 1 (2 slots stay free for MO's own sub-agents).
- Spawn all N in ONE message: `subagent_type: "sub-orchestrator"`, `run_in_background: true`, `effort` from the plan (and `model: "opus"` when the plan says so), description `SO<n> <stream>`, prompt `You are sub-orchestrator SO<n> of job <job>. Brief: <J>/streams/<n>.md. Read it, then <J>/job.md and <J>/plan.md, and start. Review rules (section 9): <absolute path of references/reviews.md>, read them before your first review part.`
- Then write `roster.md` from the spawn results (agent ids), send each running SO one line with the roster path, and tell the user the split in one line.

## G. Reports and questions
- `SO<n> M<k> done: <line>`: add one line to `coverage.md`, no reply.
- `SO<n> Q<k> [blocking|not blocking]: <question> Options: ... Pick: ... because ... Details: status/<n>-q<k>.md`: answer from `job.md` and the decisions, else ask the user with AskUserQuestion; under `-away` take the recommended option and note why.
- Reply `SO<n> A<k> ...` by SendMessage to the asker's agent id, log it as the next D-number in `notices/main.md`, and send it to every other running SO it affects. Never use `notify_when_idle` with an agent id.
- An SO completion's first line is exactly `DONE SO<n> <branch> <sha>`, `WAITING SO<n> Q<k>` or `STOPPED SO<n>`. WAITING is a question, STOPPED is the usage stop point, only DONE is a result.
- Any other first line is interim: the SO is idle and only a message wakes it. A worker that outlives its SO's turn reports to MO, not to the SO: when a notice from `SO<n>-W<k>` reaches MO, SendMessage SO<n> at once `SO<n>-W<k> finished: <the first lines of its result>. Continue from status/<n>.md.` Never end MO's turn waiting on an SO that has sent only an interim notice.
- Progress (the progress rule in section 1): after every milestone or DONE report, the merge and the acceptance, in at most 2 short sentences: what just finished and what is next, ending `<x>% done, <y>% left.` (the sum of finished weights; re-weight as in section 1).

## H. Failures
- Spawn refused at the limit: wait for an agent to finish, never retry at once. Usage limit: after the reset, resume each unfinished SO.
- An SO ends without DONE, WAITING or STOPPED, or errors: resume it with SendMessage `continue from status/<n>.md`. If refused, spawn a new one with the same brief plus that line, mark the old id `replaced` in `roster.md` and send the running siblings the new id.
- MO compacts or the session is resumed: invoke the skill again, read this file again and re-read `job.md`, `roster.md`, `coverage.md` and `notices/main.md`. Closing MO stops every agent: milestone commits and status files let a restart go on.

## I. Merge (MO, through sub-agents)
- Merge each DONE stream in `job.md` order into the integration worktree. A `haiku-worker` merges and stops on a conflict; a conflict goes to an `opus-worker` (`low`, on a risk path `medium`) with a brief naming both streams' briefs and owned paths; a `haiku-worker` runs the checks to a log. MO reads the diff summary, exit code and failing lines.
- A conflict that needs stream knowledge goes back to that SO by SendMessage: it rebases onto the integration head and reports DONE again. A single stream in the current checkout needs no merge.

## J. Accept
Part 1 acceptance applies, plus:
- A `haiku-worker` runs the full checks; with worktrees it also checks that the main checkout has no stray changes.
- Fresh `reviewer` parts, cut and staffed as in section 9, review the full diff against `plan.md`, `job.md` and the briefs. Findings follow section 9 (only a must-fix goes back) and go to the owning SO by SendMessage; then merge again.
- Merging into the user's branch, a push or a PR: only after the user says yes, done by a worker.

## K. Cleanup
TaskStop anything still running, run the `tidy` skill (worktrees: remove junctions inside them first), keep J and give its path in the final reply.

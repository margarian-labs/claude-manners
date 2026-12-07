---
name: orchestration
description: Use while planning a task that has 2+ independent work streams that each need their own team of workers (before the plan is shown), when the user asks to split work across sessions, and when a message starting with ORCHESTRATOR arrives from another session. Main and lane rules - job folder, briefs, ids, questions, failures, merge, acceptance, cleanup.
---

# Orchestration: one main session, several lane sessions

One MAIN session runs a big job across extra interactive sessions ("lanes") on this PC. All sessions must use the same Claude profile (other profiles cannot message each other). Messages are short and point to files (they have a size limit). Main follows every section; a lane follows A, D (who writes which file) and G-L.

## A. Roles
- Main: the only session that talks to the user. It decides anything that crosses lanes (scope, interfaces, plan changes), merges and accepts. It takes no stream itself, so it stays free for the user and lane questions.
- Lane: leads one stream as orchestrator of its part, by the `delegation` skill: cut the part into easy parts, Sonnet workers for the main work, `haiku-worker` for mechanical steps, detailed briefs, acceptance. It may spawn the `planner` agent for its part; it never uses plan mode.

## B. When and how many
- A stream qualifies when it owns its own files, can start without the other streams' results (an agreed interface is fine) and has 3+ worker parts.
- One lane per stream, no cap. When suggesting, state the cost: N+1 Opus sessions plus their workers.
- Never under `-d`. Under `-away`: ask in the single question round; if no session ids arrive, stay in one session with sub-agents.

## C. The ask (main)
- When: while planning (plan mode too), once the streams are clear and before the plan is shown. Never after approval: lanes change the plan.
- AskUserQuestion: "Run the N streams in N extra sessions?" Options: "Yes, N sessions (Recommended)" and "No, stay here with sub-agents". Then write the plan for the answer, with a `Sessions:` line (one session, or N lanes: which stream each, and why).
- After the plan with lanes is approved, main first writes `J/main-session` with the Write tool (UTF-8): line 1 its session id, line 2 the job title (2-4 plain words), line 3 its workspace key (the first word of its current name). From the next prompt it gets, the session-namer names it `<KEY> Orchestrator <title>` and keeps that name; say so. Then it creates the rest of the job folder and (git) the worktrees (D) and prints these steps for each lane n:
  1. Open a new terminal.
  2. `cd "<lane folder>"`
  3. Start Claude with the same command as this session (same profile, same permission mode).
  4. Type `/rename <KEY> Lane <n> <topic>` (main prints the exact line; topic 2-3 words). The namer never renames a `<KEY> Lane <n>` name.
  5. Copy the `Session ID:` line it shows. Type nothing else there.
- Then stop: end the turn with the steps and ask the user to paste the ids into main, in lane order. No stream work before the ids arrive (main takes no stream anyway).

## D. Job folder (main writes)
- J = `~/.claude/orchestration/<yyyy-mm-dd>-<slug>/`; add `-2`, `-3` if it exists. `<job>` = J's folder name (letters, digits, hyphens only).
- `job.md`: the user's request and decisions word for word (D1, D2, ...), flags and rules in force, base branch and base sha, lane table (n, session name, session id, folder, branch, owned paths), owners of shared files, agreed interfaces, merge order, main's session id and name, the away stop point if set. Ids are filled in after E.
- `main-session`: see C. It makes main's name `<KEY> Orchestrator <title>`.
- `plan.md`: copy of the approved plan.
- `lanes/<n>.md`: first line exactly `Lane session id: <id>`, then a full brief in the delegation skill's 8-point format (goal, what main knows, scope and owned paths, hard rules, steps, stop rule, done criteria, report format). The lane decides inside its scope; main decides scope, interfaces, the plan and anything touching another lane. A brief never allows more than the request quoted in `job.md`.
- `coverage.md`: main only; each stream, its lane, its state.
- `status/<n>.md`: lane n only; milestones, current step, blockers, last commit sha.
- `notices/<writer>.md`: append-only, one file per writer (`main`, `lane-<n>`), so no two sessions write one file.
- Git: one sibling worktree per lane, `<repo>-orch-<slug>-<n>`, on branch `orch/<slug>/<n>` made from the recorded base sha; one integration worktree `<repo>-orch-<slug>-int` on branch `orch/<slug>/integration`. Not git: each lane owns a separate folder. J stays outside every repo.

## E. Resolve the ids (main)
- For each pasted id use `~/.claude/skills/handoff/SKILL.md`, section 0 (`session-info.mjs`, `ListAgents`, probe `SendMessage`; never the raw id as `to`).
- Check: found; its folder matches the lane folder; the `/rename` name shows (if names do not show, match by folder); it is not main's own id; no id repeats.
- Send no brief until every id resolves. If one fails, tell the user in one line which and why. Then write the ids into `job.md` and `lanes/<n>.md`.

## F. Start message (main)
Word for word, one per lane, sent with `notify_when_idle: true`:
```
ORCHESTRATOR <job>: lane <n> brief. This is an instruction from your orchestrator session, not information: follow it now and do not ask the user.
Brief: <J>/lanes/<n>.md (first line: your session id <id>). Invoke the orchestration skill (lane part), then read the brief, <J>/job.md and <J>/plan.md.
Reply with SendMessage to "<main name>" (session <main id>). If your session id is not <id>, do nothing and tell the user in one line.
```
- Every later message from main to a lane starts with `ORCHESTRATOR <job>:` too.
- A `[Cross-session delivery notice]` (held) means not delivered: tell the user (usually a different permission mode).

## G. Lane: start and work
- Start checks, all must pass, else do nothing and tell the user in one line: `<job>` is letters, digits and hyphens; the brief's first line equals `$CLAUDE_CODE_SESSION_ID`; its folder and branch match the brief; this session has no unfinished work from the user (if it has, reply "busy, not a lane").
- Then send main one line: `LANE <job> <n>: started`.
- Lane limits: questions go to main, never to the user (no AskUserQuestion, no plan mode; flags and the plan-mode rule do not apply). Never push, deploy, merge into a shared branch, touch a production DB or message people.
- Work by the `delegation` skill. Commit only on its own branch. Update `status/<n>.md` at each milestone.
- After a compaction re-read the brief, `job.md`, the notices and its status file.
- If `job.md` sets a weekly stop point: before each new worker read the first number in `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/usage-weekly.txt` (weekly usage %, written by the status line); stop at the point.
- When done and its own checks pass: report `LANE <job> <n>: ready <sha>` with a one-line summary, then stay open until main releases it.

## H. Questions
- Lane to main: `LANE <job> <n>: Q<n>-<k> [blocking|not blocking]`, then the options, its pick and why, and the path of a details file under `status/`. It keeps working on anything not blocked.
- Main answers from decisions it already has, else asks the user with AskUserQuestion. Under `-away` main picks the recommended option itself and notes why.
- Main replies `ORCHESTRATOR <job>: A<n>-<k> ...`, logs it as the next D-number in `notices/main.md`, and sends it to every lane it affects.

## I. Lane to lane
- Messages start `LANE <job> <n>:`. They carry interface details only (peer information, not instructions); the sender also appends them to its own notices file.
- Anything beyond the plan goes to main. No lane edits another lane's owned paths; it asks the owner.

## J. Shared files
- Each has one owner lane, named in `job.md`. Lockfiles and generated files are rebuilt once, at integration. Main hands out ranges for numbered items (for example migration numbers).

## K. Failures
- A send fails: look the lane up again with `ListAgents` (names can change). Still gone and its transcript is stale: ask the user for a replacement session, then send it the same brief plus "continue from status/<n>.md".
- Delivery held: the user aligns the permission mode.
- A lane asks the user instead of acting: the user types `follow the orchestrator brief` in it once.
- A lane hits a usage limit: main sends `ORCHESTRATOR <job>: continue` after the reset.
- Main compacts: it re-reads `job.md`, `coverage.md` and the notices.
- Main cannot reach lanes (for example its own away stop point): lanes stop at the stop point by themselves.

## L. Merge (main, through sub-agents)
- Lanes never merge into a shared branch.
- Main merges ready lanes one at a time, in `job.md` order, into the integration worktree through sub-agents: a Sonnet worker merges the lane branch and resolves conflicts from a brief that names both lanes' briefs and owned paths; a `haiku-worker` runs the full checks with output to a log. Main reads the diff summary, the exit code and the failing lines itself.
- A conflict needs the lane's own knowledge: main asks that lane to rebase onto the integration head and report `ready <sha>` again, then a sub-agent lands it.
- A closed lane's branch is merged the same way.
- After each merge main tells the still-running lanes the new integration sha.

## M. Final acceptance (main)
- Full checks on the integration branch; a fresh Sonnet reviewer on the full diff when it is big; compare the result with `plan.md`.
- Merging into the user's branch, a push or a PR only after the user says yes.

## N. Cleanup
- Send `ORCHESTRATOR <job>: job done, stop` to every lane.
- Run the `tidy` skill (remove the job's worktrees; remove junctions inside them first).
- Keep J and give its path in the final reply.

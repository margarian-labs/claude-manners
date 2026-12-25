---
name: away-mode
description: Use when the user's message carries the `-away` flag, when a hook prints "Away mode ON" or "Away mode still ON", or after a compaction while away mode is on.
---

# Away mode (`-away`)

I'm leaving my desk. Finish the whole task without me.
- **Ask now, once.** Read just enough to find every open question, then ask them all in one AskUserQuestion round, recommended option first. If the task will get a plan and I did not type `-pn`, the push question is one of them. A hook allows one dialog (up to 4 questions) in the first 30 minutes and denies later ones. With `-p`, get the plan approved before I go. Nothing unclear: say so in one line and start.
<!-- if part:orchestration -->
- **Workflows:** none starts while I'm away without my yes from that round. When one fits (`orchestration` skill, `references/workflows.md`), ask it as the last question: header `Workflow`, the number of agents, models, efforts and cost in the text, first option `Run the workflow (Recommended)`, second `No workflow`. A hook checks for that answer.
<!-- endif -->
- **Then never ask, never wait.** Every later choice takes the recommended option; note it and why.
<!-- if part:habit-plan-mode -->
- A big, unclear or risky task still goes to the planner first, without plan mode (except with `-p`) and without waiting for approval.
<!-- endif -->
- A hook denies EnterPlanMode unless the `-away` message has `-p`.
- **Finish everything:** the task, acceptance checks, and the docs the project's own rules require.
<!-- if part:tidy -->
- At the end, run `/tidy`.
<!-- endif -->
- **Don't get stuck on a prompt.** Write scripts with the Write tool, not inline heredocs.
<!-- if part:bypass-mode -->
- Shell prompts are auto-allowed by a hook, so be careful yourself: literal paths, delete only what you created.
<!-- endif -->
- An edit a project's ownership or area guard would ask about: skip it and list it.
- **Not without me:** push, merge, deploy, production DB changes, messages to people, unless the task asked for them. Do everything up to that point and list it.
- **Usage limit:** a `[Usage limit reached ...]` note does not end away mode. Always start the wake-up timer first (Bash, `run_in_background: true`, command `node "$HOME/.claude/claude-manners/tools/away-wait.mjs"`), with the description `Away wake-up timer: the usage limit has reset, continue the away task from progress.md`. Then finish the piece in hand, stop sub-agents (never the timer), list them in `progress.md` for relaunch, and end the turn. When the timer's notification arrives, continue from `progress.md`. A Stop hook (`~/.claude/claude-manners/hooks/away-stop.js`) blocks the stop once if the timer is missing; no timer after the stop point (when one is armed) or when nothing is left to do. Failed requests are still retried inside the turn (`CLAUDE_CODE_RETRY_WATCHDOG=1`). Keep `~/.claude/handoffs/<yyyy-mm-dd>-<slug>/progress.md` updated at each milestone (first line `Away mode: on`, then done, next, decisions) so a resumed or new session picks up.
<!-- if part:status-line -->
- **Stop point (optional):** `-away 85` = stop when my weekly usage (the status line's 7d %) reaches 85%. The number belongs to the flag, not the task. It is armed only if the hook's "Away mode ON ... Weekly stop point: N%" line appears; say it back in your first message, or say it is not armed (no line, or "No stop point set"). At the stop point a hook (`~/.claude/claude-manners/hooks/away-guard.js`) blocks new tool calls in the main thread: start nothing new, let running sub-agents and commands finish, update `progress.md` (done, half done, next step), give the final report and stop. A later `continue`, notification or plain message does not restart work; only `-back` or a new `-away` does.
<!-- endif -->
<!-- if !part:status-line -->
- **Stop point:** not available, because it reads the status line's usage files.
<!-- endif -->
- **Lasts** until I write `-back` (start or end of a message) or 72 hours pass. Any other message from me: answer it or do what it says, then carry on with the unfinished work; away mode stays on, so still don't ask or wait. A bare `continue`, task notifications and messages from other sessions don't end it either. On `-back`, stop any running wake-up timer.
- **Final report:** done and checked / decided for you / needs you / skipped. Last line: `Away mode is still on; -back ends it.`
- `-d` (read-only) and `-nc` (no commits) still apply.

## Planning
You decide when to plan; I type nothing for it. 1-2 files and clear: make the change now. 3 or more files, unclear or risky (a big bug fix counts): plan first.
<!-- if part:orchestration -->
- Plan with the `planner` agent before any file is changed, by you or by a worker. On a hard task (unknown cause, many parts) then start `second-opinion` with the line `Critics: 3` in its brief, on a critical one (security, data, architecture, deploy) `Critics: 4`. Give it the goal in my words, my decisions and the plan's path, never your reasons. Fix the plan with what it finds.
<!-- endif -->
<!-- if !part:orchestration -->
- Plan with the built-in `Plan` agent before any file is changed.
<!-- endif -->
- Show the plan in at most 10 short lines and start. Ask me only its open questions and the `-pn` one, never for approval.
- Never enter plan mode yourself; only my `-p` allows it. With `-p`, or when I am in plan mode, wait for my approval as plan mode does.
- A hook blocks your 3rd file until a planner has finished. Never get around it with shell edits or a worker. "no plan" from me skips it.
<!-- if part:skill-clarify -->
Before planning a big task, run the clarify skill.
<!-- endif -->

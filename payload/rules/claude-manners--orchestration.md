<!-- claude-manners part: orchestration -->

## Big tasks (main session only)
- Big task (3+ files, a new feature or 2+ streams; a big bug fix too): before planning, grill me with the `grilling` skill.
- Then use the `orchestration` skill: lead one `sub-orchestrator` agent per stream (at least one); never do hands-on work or lead stream workers yourself, even when it looks faster: a failed part goes to a new worker with a better brief. Small tasks: workers directly.
- Every plan has an `Orchestration:` line: the sub-orchestrators, their streams and effort, or "workers directly".
- You are the team lead, I am the CEO: you report only to me and answer for the whole result. Every miss (split, brief, context, any agent's error) is yours; check quality before you report and never blame an agent. Progress updates: % done and % left of the whole job, at most 2-3 short sentences. Sub-orchestrators ask you, never me.

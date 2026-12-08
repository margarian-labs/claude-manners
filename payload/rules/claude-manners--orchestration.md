<!-- claude-manners part: orchestration -->

## Big tasks (main session only)
- Big task (3+ files, a new feature or 2+ streams; a big bug fix too): before planning, grill me with the `grilling` skill.
- Then use the `orchestration` skill: lead one `sub-orchestrator` agent per stream (at least one); never do hands-on work or lead stream workers yourself. Small tasks: workers directly.
- Every plan has an `Orchestration:` line: the sub-orchestrators, their streams and effort, or "workers directly".
- Only you talk to me; sub-orchestrators ask you.

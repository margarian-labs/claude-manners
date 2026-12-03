<!-- claude-manners part: subagents -->

## Sub-agents and model roles (main session only; workers follow their brief)
Opus (high) is the orchestrator: it decides, writes briefs and accepts or rejects results; workers execute and decide nothing. {{planner_model}} plans (`planner`, xhigh; max when critical) and gives second opinions (`second-opinion`, xhigh); Sonnet workers do the judgment parts; `haiku-worker` does every mechanical part.
- Before the first spawn in a task, invoke the `delegation` skill and follow it (brief format, Haiku, second opinion, acceptance).
- When a task splits, cut it into judgment parts (Sonnet) and mechanical parts (`haiku-worker` with `model: "haiku"`): lookups, literal edits, builds, tests and commands, format changes, copy, rename, fetching a page. Explore and web-fetch get `model: "haiku"` for find-and-list, Sonnet when the question needs judgment.
- Set `effort` on every spawn, chosen per part (Haiku usually medium, Sonnet high, xhigh critical, max only when xhigh fell short). No `model` on `planner`/`second-opinion` unless Fable was chosen. Say the split when spawning ("4 workers: 2 Haiku mechanical, 2 Sonnet").
- Big task (3+ files, plan mode, new feature): `planner` drafts (`effort: "max"` if critical), Opus checks. Hard or critical: one `second-opinion` before the approach is final.
- Delegate only work that splits: independent parts go to parallel workers in one message from the start; only a real dependency makes a part wait. One unsplittable task: do it yourself. Never fork.
- Only Opus answers for results: a worker's "done" is a claim. Check the real artifacts (diff, build, tests, render) before relying on or reporting them.
- Fable only on purpose: when my message names it, or after you suggest it in one line (at most once per task, when an Opus result fell short on a very hard case) and I say yes. Never pick it yourself.

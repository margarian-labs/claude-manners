---
id: 2026-12-04-superpowers-replaced
title: Superpowers plugin - replaced by five skills
kind: remove
level: recommended
part: plugin-superpowers
touches:
  - rules/claude-manners--superpowers.md
tokens_always_on: "-68"
tokens_how: estimated chars/2.6
quality: tried
risk: Deletes the old Superpowers rule file from your config folder, after a backup; no code runs, no network. A later step offers to uninstall the plugin, only after your yes.
undo: Roll back this run (rollback --last); the rule file comes back from the backup. To get the plugin back, run `claude plugin install superpowers@claude-plugins-official`.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The old Superpowers rule (`rules/claude-manners--superpowers.md`) is removed. After you apply, sync shows a step to uninstall the plugin. Claude runs `claude plugin uninstall superpowers@claude-plugins-official` only after your yes. Then start a new session.

Accept this card together with the five new skill cards: "Brainstorming - from Superpowers", "Verification before completion - from Superpowers", "Systematic debugging - from Superpowers", "Test-driven development - from Superpowers" and "Receiving code review - from Superpowers". If you uninstall the plugin and skip a skill card, that skill can be added later from the parts list.

## Why

The owner checked usage on one PC. Since 2026-11-15, in 232 sessions, Claude loaded only 4 of the plugin's 15 skills, 11 times in all. Every session still carried the 15 skill descriptions (about 1,040 tokens) and an intro that the plugin's start hook injects (about 1,224 tokens).

Claude Code cannot switch off single plugin skills or hooks. So the useful skills move into claude-manners, and the rest goes.

## How it affects the agent

Per session about 2,330 tokens leave: the descriptions, the intro and this 68-token rule. The five new skills add about 566. That is about 1,770 fewer tokens per session. The sync estimate cannot see plugin text, so the numbers on the cards alone look smaller.

There is no more "You have superpowers" block at session start. Picking skills is left to the workflow rule ("check the skill list before the first action").

Skills dropped, and what covers them:

- writing-plans and executing-plans: plan mode and the planner agent.
- subagent-driven-development and dispatching-parallel-agents: the delegation skill.
- using-git-worktrees and finishing-a-development-branch: tidy and the git rules.
- requesting-code-review: the built-in /code-review.
- writing-skills: the Skill creator plugin.
- diagnosing-superpowers: nothing, it is dropped.

If you decline the uninstall step, the plugin stays and each kept skill is listed twice.

## Undo

Roll back this run (`rollback --last`); the rule file comes back from the backup. To get the plugin back, run `claude plugin install superpowers@claude-plugins-official`.

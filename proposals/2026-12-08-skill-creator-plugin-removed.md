---
id: 2026-12-08-skill-creator-plugin-removed
title: Skill creator plugin - removed
kind: remove
level: optional
part: plugin-skill-creator
touches:
  - /enabledPlugins/skill-creator@claude-plugins-official
tokens_always_on: "-133"
tokens_how: estimated chars/2.6
quality: tried
risk: Changes no file by itself. A later step offers to uninstall the plugin, only after your yes; no code from this repo runs.
undo: To get the plugin back, run `claude plugin install skill-creator@claude-plugins-official`.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

After you apply, sync shows a step to uninstall the plugin. Claude runs `claude plugin uninstall skill-creator@claude-plugins-official` only after your yes. Then start a new session.

## Why

In the usage check (5,651 sessions since 2026-10-05) the plugin was not used, yet its skill description (about 133 tokens) was in every session. The sync estimate cannot see plugin text, so the number on this card is counted from the plugin's files.

## How it affects the agent

About 133 tokens leave every session. If you decline the uninstall step, the plugin stays as it is.

## Undo

To get the plugin back, run `claude plugin install skill-creator@claude-plugins-official`.

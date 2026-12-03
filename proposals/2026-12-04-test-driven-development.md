---
id: 2026-12-04-test-driven-development
title: Test-driven development - from Superpowers
kind: add
level: recommended
part: skill-test-driven-development
touches:
  - skills/test-driven-development/
  - rules/claude-manners--test-driven-development.md
tokens_always_on: "+102"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder and a rule file in your config folder. Instructions only; loads when used. No code runs on its own, no network.
undo: Roll back this run (rollback --last), or delete skills/test-driven-development/ and rules/claude-manners--test-driven-development.md.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Superpowers skill Test-driven development becomes its own part: `skills/test-driven-development/`. It adds one rule line:

> Test-driven development skill: skip its forced TDD unless I ask or use `-p`.

## Why

It is one of the Superpowers skills that stay. In the owner's usage check (232 sessions since 2026-11-15) it was loaded 3 times. On a PC that still has the plugin, accept it together with "Superpowers plugin - replaced by five skills".

It is a copy of the skill from obra/superpowers (version 7.0.2, MIT, Jesse Vincent; the licence stays in the folder). Changes from the original: long dashes became plain hyphens, and `writing-good-tests.md` lost its pointer to the writing-skills skill (not shipped here).

## How it affects the agent

The skill loads by itself when Claude writes a feature or a fix. The test-first loop runs when you ask for TDD or use `-p`: Claude writes one failing test, runs it to see it fail, writes the least code that passes, then cleans up. A bug fix starts with a test that reproduces the bug. Without `-p` or a request, the rule line skips the loop, so small changes are not slowed down. The skill also has a short guide to writing good tests.

Tokens: about 102 always on; about 3,676 when the skill is used.

## Undo

Roll back this run (`rollback --last`), or delete `skills/test-driven-development/` and `rules/claude-manners--test-driven-development.md`.

---
id: 2026-12-04-brainstorming
title: Brainstorming - from Superpowers
kind: add
level: recommended
part: skill-brainstorming
touches:
  - skills/brainstorming/
  - rules/claude-manners--brainstorming.md
tokens_always_on: "+149"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder and a rule file in your config folder. Instructions, plus a local mockup server (node, on 127.0.0.1 only) that starts only if you accept browser mockups. It writes design docs and a .superpowers/brainstorm/ folder into the project you work on. No network.
undo: Roll back this run (rollback --last), or delete skills/brainstorming/ and rules/claude-manners--brainstorming.md.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

The Superpowers skill Brainstorming becomes its own part: `skills/brainstorming/`. It adds one rule line:

> Brainstorming skill: skip its forced brainstorming unless I ask or use `-p`.

## Why

It is one of the Superpowers skills that stay. In the owner's usage check (232 sessions since 2026-11-15) it was the most used, with 4 loads. On a PC that still has the plugin, accept it together with "Superpowers plugin - replaced by five skills".

It is a copy of the skill from obra/superpowers (version 7.0.2, MIT, Jesse Vincent; the licence stays in the folder). Changes from the original: long dashes became plain hyphens; the hand-off to the writing-plans skill (not shipped here) now says to write the plan in plan mode; and in `scripts/server.cjs` the remote logo image was removed, so the mockup server makes no network request.

## How it affects the agent

The skill loads by itself before Claude builds something new. The full loop runs when you ask to brainstorm or use `-p`: Claude asks what you want and why, lays out two or three approaches, recommends one, writes a design doc to `docs/superpowers/specs/` and waits for your approval before any code. Without `-p` or a request, the rule line skips the loop, so everyday work is not slowed down.

Browser mockups happen only if you accept them: Claude starts a local node server on 127.0.0.1 and writes files to `.superpowers/brainstorm/` in the project.

Tokens: about 149 always on (the rule line and the skill description); about 5,859 when the skill is used.

## Undo

Roll back this run (`rollback --last`), or delete `skills/brainstorming/` and `rules/claude-manners--brainstorming.md`.

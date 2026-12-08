---
id: 2026-12-04-brainstorming
title: Brainstorming - ask and design before building
kind: add
level: recommended
part: skill-brainstorming
touches:
  - skills/brainstorming/
  - rules/claude-manners--brainstorming.md
tokens_always_on: "+149"
tokens_how: estimated chars/2.6
quality: tried
risk: A skill folder and a rule file in your config folder. Instructions, plus a local mockup server (node, on 127.0.0.1 only) that starts only if you accept browser mockups. It writes design docs and a .brainstorm/ folder into the project you work on. No network.
undo: Roll back this run (rollback --last), or delete skills/brainstorming/ and rules/claude-manners--brainstorming.md.
needs: []
after: []
settings: []
runs_code: true
ask_alone: false
---

## What changes

The Brainstorming skill becomes its own part: `skills/brainstorming/`. It adds one rule line:

> Brainstorming skill: skip its forced brainstorming unless I ask or use `-p`.

## Why

In the owner's usage check (232 sessions since 2026-11-15) it was the most used, with 4 loads.

The skill's hand-off to a plan-writing skill that is not shipped here says to write the plan in plan mode. The mockup server makes no network call.

## How it affects the agent

The skill loads by itself before Claude builds something new. The full loop runs when you ask to brainstorm or use `-p`: Claude asks what you want and why, lays out two or three approaches, recommends one, writes a design doc to `docs/specs/` and waits for your approval before any code. Without `-p` or a request, the rule line skips the loop, so everyday work is not slowed down.

Browser mockups happen only if you accept them: Claude starts a local node server on 127.0.0.1 and writes files to `.brainstorm/` in the project.

Tokens: about 149 always on (the rule line and the skill description); about 5,859 when the skill is used.

## Undo

Roll back this run (`rollback --last`), or delete `skills/brainstorming/` and `rules/claude-manners--brainstorming.md`.

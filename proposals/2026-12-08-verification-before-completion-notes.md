---
id: 2026-12-08-verification-before-completion-notes
title: Verification before completion - credit file removed
kind: change
level: recommended
part: skill-verification-before-completion
touches:
  - skills/verification-before-completion/
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Text only; no code runs, no network. One info file is removed from the skill folder.
undo: Roll back this version, or restore the skills/verification-before-completion/ folder from the previous version.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The credit file in the skill folder (`skills/verification-before-completion/`) is removed, and the part text no longer says where the skill began. The skill itself is unchanged.

## Why

License texts of outside work are in one notices file, THIRD-PARTY-NOTICES.md, installed in the config folder, not in each skill folder.

## How it affects the agent

Nothing changes.

## Undo

Roll back this version, or restore the `skills/verification-before-completion/` folder from the previous version.

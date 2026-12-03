---
id: 2026-12-03-two-accounts-statusline-labels
title: Two accounts - gives the status line the two account labels
kind: change
level: optional
part: two-accounts
touches:
  - tools/two-accounts/accounts.sh
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Adds one small file with the two labels and emails; the status line reads it, no network.
undo: Roll back this version, or delete tools/two-accounts/accounts.sh.
needs: []
after: []
settings: []
runs_code: false
ask_alone: false
---

## What changes

The Two accounts part now writes `~/.claude/tools/two-accounts/accounts.sh`, a small file with the label and login email of both accounts, taken from your Two accounts answers.

## Why

The status line needs the labels to name the account. They now come from the answers you already gave for Two accounts, so you are not asked twice.

## How it affects the agent

Nothing changes for the agent. The file is not loaded into the conversation and costs no tokens.

## Undo

Roll back this version, or delete `tools/two-accounts/accounts.sh`.

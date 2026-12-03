---
id: 2026-12-03-statusline-account-only-with-two-accounts
title: Status line - the account shows only with Two accounts
kind: change
level: recommended
part: status-line
touches:
  - statusline.sh
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: The status line script also reads one small local file with the account labels; no network.
undo: Roll back this version, or restore statusline.sh from the previous version.
needs: []
after:
  - 2026-12-03-two-accounts-statusline-labels
settings: []
runs_code: true
ask_alone: false
---

## What changes

The status line shows the account only when the Two accounts part is installed, and takes the labels from its answers. Without that part nothing about the account is shown, not even your email. The status line no longer asks about accounts.

## Why

The account segment is only useful with two accounts; with one login it showed your email or a label you did not need.

## How it affects the agent

Nothing changes for the agent. The status line is drawn by a script and costs no tokens.

## Undo

Roll back this version, or restore `statusline.sh` from the previous version.

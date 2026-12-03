---
id: 2026-12-03-update-check
title: Update notice - a line at session start when a new version is out
kind: add
level: recommended
part: update-check
touches:
  - hooks/update-check.sh
  - hooks/update-check.js
  - /hooks/SessionStart
tokens_always_on: 0
tokens_how: estimated chars/2.6
quality: tried
risk: Runs at the start of each new session; at most once a day it starts git in the background to read the version tags of the claude-manners repo (network). It writes only a small note in the sync state folder.
undo: Roll back this version, or delete hooks/update-check.sh and hooks/update-check.js and remove the update-check.sh entry under SessionStart in settings.json.
needs: []
after: []
settings:
  - /hooks/SessionStart
runs_code: true
ask_alone: false
---

## What changes

A new SessionStart hook, `update-check`. At most once a day it starts git in the background and reads the version tags of the claude-manners repo. When a newer version is out, a new session shows one line and Claude offers to run "sync my setup".

## Why

Until now you learned about a new version only when you thought to sync.

## How it affects the agent

On the first new session of a day with an update pending, the agent gets about 86 tokens and makes one offer at the end of its first reply. Nothing is fetched into your setup or changed without a yes.

## Undo

Roll back this version, or delete `hooks/update-check.sh` and `hooks/update-check.js` and remove the `update-check.sh` entry under SessionStart in `settings.json`.

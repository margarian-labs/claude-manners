#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob
files=("$HOME"/.claude/claude-manners/state/away/*.json)
(( ${#files[@]} )) || exit 0
exec node "$HOME/.claude/claude-manners/hooks/away-guard.js"

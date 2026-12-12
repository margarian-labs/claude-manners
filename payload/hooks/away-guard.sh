#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" ]] && exit 0
shopt -s nullglob
files=("$HOME"/.claude/claude-manners/state/away/*.json)
(( ${#files[@]} )) || exit 0
exec node "$HOME/.claude/claude-manners/hooks/away-guard.js"

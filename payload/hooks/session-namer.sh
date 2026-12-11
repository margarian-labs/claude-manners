#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" ]] && exit 0
if [[ -n "${SESSION_NAMER_CHILD:-}" || -e "$HOME/.claude/claude-manners/state/session-namer/off" ]]; then exit 0; fi
exec node "$HOME/.claude/claude-manners/hooks/session-namer.js"

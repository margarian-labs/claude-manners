#!/usr/bin/env bash
set -euo pipefail
if [[ -n "${SESSION_NAMER_CHILD:-}" || -e "$HOME/.claude/claude-manners/state/session-namer/off" ]]; then exit 0; fi
exec node "$HOME/.claude/claude-manners/hooks/session-namer.js"

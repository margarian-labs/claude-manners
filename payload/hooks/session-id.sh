#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" ]] && exit 0
exec node "$HOME/.claude/claude-manners/hooks/session-id.js"

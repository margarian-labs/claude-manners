#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" || "${CLAUDE_CODE_ENTRYPOINT:-}" == sdk-* ]] && exit 0
exec node "$HOME/.claude/claude-manners/hooks/plan-guard.js"

#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" ]] && exit 0
exec node "$(dirname "$0")/auto-approve-shell.js"

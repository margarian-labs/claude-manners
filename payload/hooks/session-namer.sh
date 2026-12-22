#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" ]] && exit 0
if [[ -n "${SESSION_NAMER_CHILD:-}" || -e "$(dirname "$0")/../state/session-namer/off" ]]; then exit 0; fi
exec node "$(dirname "$0")/session-namer.js"

#!/usr/bin/env bash
set -euo pipefail
[[ -n "${CLAUDE_VOICE:-}" ]] && exit 0
shopt -s nullglob
files=("$(dirname "$0")"/../state/away/*.json)
(( ${#files[@]} )) || exit 0
exec node "$(dirname "$0")/away-guard.js"

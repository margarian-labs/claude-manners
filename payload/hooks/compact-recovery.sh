#!/usr/bin/env bash
set -euo pipefail
exec node "$(dirname "$0")/compact-recovery.js"

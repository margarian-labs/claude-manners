# >>> claude accounts >>>
claude() {
  local second_flag='{{SECOND_FLAG}}' second_dir='{{SECOND_DIR}}'
  local a second= after= rest=() rc
  local home=$HOME cfg
  if command -v cygpath >/dev/null 2>&1; then home=$(cygpath -m "$USERPROFILE"); cfg="${USERPROFILE}\\${second_dir}"; else cfg="$home/$second_dir"; fi
  for a in "$@"; do
    if [ -z "$after" ] && [ "$a" = "$second_flag" ]; then second=1; continue; fi
    [ "$a" = "--" ] && after=1
    rest+=("$a")
  done
  if [ -z "$second" ]; then
    command claude "$@"
    return
  fi
  if ! command -v node >/dev/null 2>&1; then
    echo "[claude accounts] node not found on PATH; second profile not launched" >&2
    return 1
  fi
  node "$home/.claude/claude-manners/tools/two-accounts/sync-second-profile.mjs" --profile-dir "$second_dir" --quiet
  rc=$?
  if [ "$rc" -eq 2 ]; then
    echo "[claude accounts] second profile not launched (see the message above)" >&2
    return 2
  elif [ "$rc" -ne 0 ]; then
    echo "[claude accounts] warning: profile sync failed (exit $rc), launching anyway" >&2
  fi
  CLAUDE_CONFIG_DIR="$cfg" command claude "${rest[@]}"
}
# <<< claude accounts <<<

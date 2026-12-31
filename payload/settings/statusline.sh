#!/usr/bin/env bash
# Claude Code status line: account (Two accounts part only) | rc | away | model · effort | context · size | limits | directory

# ── 0. Settings ──
# The account segment shows only with the Two accounts part, which writes the labels
# to ~/.claude/claude-manners/tools/two-accounts/accounts.sh (ACCTn_MATCH: email or glob, case-insensitive).
# ACCTn_COLOR: RED GREEN YELLOW GRAY BLUE PINK TEAL ORANGE. SHOW_RC=0 hides the rc segment.
ACCT1_COLOR='BLUE'
ACCT2_COLOR='PINK'
SHOW_RC=1

# Every program or $(...) costs about 0.1 s on Windows, and Claude Code ends a run that is too slow:
# use bash itself where it can do the job. Helper functions put their result in $R.

# ── 1. Read with timeout ──
read -t 1 -r -d '' input || [[ -n "$input" ]] || exit 0

# ── 2. Field extraction ──
sid="" tpath="" ctx_size=0 used_tok=0 used_pct="" model="" effort="" dir=""
lim5_pct="" lim5_rst=0 lim7_pct="" lim7_rst=0
if command -v jq &>/dev/null; then
  IFS=$'\x1f' read -r ctx_size used_pct used_tok tpath sid model effort dir lim5_pct lim5_rst lim7_pct lim7_rst _ < <(jq -r '[
    .context_window.context_window_size // 0,
    .context_window.used_percentage // "",
    (.context_window.current_usage | if . then (.input_tokens // 0) + (.output_tokens // 0) + (.cache_creation_input_tokens // 0) + (.cache_read_input_tokens // 0) else 0 end),
    .transcript_path // "",
    .session_id // "",
    .model.display_name // "",
    .effort.level // "",
    .workspace.current_dir // .cwd // "",
    .rate_limits.five_hour.used_percentage // "",
    .rate_limits.five_hour.resets_at // 0,
    .rate_limits.seven_day.used_percentage // "",
    .rate_limits.seven_day.resets_at // 0,
    ""] | map(tostring) | join("\u001f")' <<< "$input")
else
  field() {  # variable, text, pattern with one group
    [[ "$2" =~ $3 ]] && printf -v "$1" '%s' "${BASH_REMATCH[1]}"
  }
  _s='[[:space:]]*'
  field ctx_size "$input" "\"context_window_size\"$_s:$_s([0-9]+)"
  field used_pct "${input#*\"context_window\"}" "\"used_percentage\"$_s:$_s([0-9.]+)"
  field tpath "$input" "\"transcript_path\"$_s:$_s\"([^\"]*)\""
  field sid "$input" "\"session_id\"$_s:$_s\"([^\"]*)\""
  field model "$input" "\"display_name\"$_s:$_s\"([^\"]*)\""
  field effort "$input" "\"effort\"$_s:$_s[{]$_s\"level\"$_s:$_s\"([^\"]*)\""
  field dir "$input" "\"current_dir\"$_s:$_s\"([^\"]*)\""
  field lim5_pct "$input" "\"five_hour\"[^{]*[{][^}]*\"used_percentage\"$_s:$_s([0-9.]+)"
  field lim5_rst "$input" "\"five_hour\"[^{]*[{][^}]*\"resets_at\"$_s:$_s([0-9]+)"
  field lim7_pct "$input" "\"seven_day\"[^{]*[{][^}]*\"used_percentage\"$_s:$_s([0-9.]+)"
  field lim7_rst "$input" "\"seven_day\"[^{]*[{][^}]*\"resets_at\"$_s:$_s([0-9]+)"
fi

if (( BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] >= 402 )); then printf -v now '%(%s)T' -1; else now=$(date +%s); fi
state_dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/claude-manners/state"
[[ -d "$state_dir" ]] || mkdir -p "$state_dir" 2>/dev/null
if [[ -n "$lim7_pct" && "$lim7_pct" != "null" ]]; then
  printf '%s %s %s\n' "$lim7_pct" "$lim7_rst" "$now" > "$state_dir/usage-weekly.txt" 2>/dev/null
fi
if [[ "$lim5_rst" =~ ^[0-9]+$ ]] && (( lim5_rst > 0 )); then
  printf '%s %s %s\n' "${lim5_pct:-0}" "$lim5_rst" "$now" > "$state_dir/usage-5h.txt" 2>/dev/null
fi

# ── 3. Fallback: compute used tokens from percentage if not provided ──
if (( used_tok == 0 )) && [[ -n "$used_pct" && "$used_pct" != "null" ]]; then
  pct_int="${used_pct%.*}"
  (( pct_int > 0 )) && used_tok=$(( pct_int * ctx_size / 100 ))
fi

# ── 3b. Auto-compact point: when settings.json compacts before the window is full, show and color against that point ──
cfg_dir="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; sfile="${cfg_dir//\\//}/settings.json"; cmp_win="" settings=""
[[ -f "$sfile" ]] && IFS= read -r -d '' settings < "$sfile"
re_off='"autoCompactEnabled"[[:space:]]*:[[:space:]]*false' re_win='"autoCompactWindow"[[:space:]]*:[[:space:]]*([0-9]+)'
[[ ! "$settings" =~ $re_off && "$settings" =~ $re_win ]] && cmp_win="${BASH_REMATCH[1]}"
if [[ "$cmp_win" =~ ^[0-9]+$ ]] && (( cmp_win > 0 )) && (( ctx_size == 0 || cmp_win < ctx_size )); then
  ctx_size=$cmp_win; used_pct=""
fi

# ── 4. Format tokens ──
for _pair in "used_tok:fmt_used" "ctx_size:fmt_ctx"; do
  _n="${_pair%%:*}"; _v="${_pair#*:}"; _n=${!_n}
  if (( _n >= 1000000 )); then
    printf -v "$_v" "%d.%dM" $((_n/1000000)) $((_n%1000000/100000))
  elif (( _n >= 1000 )); then
    printf -v "$_v" "%d.%dk" $((_n/1000)) $((_n%1000/100))
  else
    printf -v "$_v" '%d' "$_n"
  fi
done

# ── 5. Directory basename (handles both \ and /) ──
dir="${dir//\\//}"
dir="${dir%/}"
full_dir="$dir"
dir="${dir##*/}"

# ── 6. Git branch (only if session dir is inside a git repo) ──
branch=""
if [[ -n "$full_dir" ]] && command -v git &>/dev/null; then
  branch=$(git -C "$full_dir" rev-parse --abbrev-ref HEAD 2>/dev/null)
fi

# ── 6a. Colors ──
RED=$'\e[31m' GREEN=$'\e[32m' YELLOW=$'\e[33m' GRAY=$'\e[90m' RST=$'\e[0m'
BLUE=$'\e[94m' PINK=$'\e[95m' TEAL=$'\e[96m' ORANGE=$'\e[38;2;217;119;87m'

pct_color() {  # usage % -> green < 50, yellow 50-79, red >= 80
  local p=${1%.*}
  R=""
  [[ "$p" =~ ^[0-9]+$ ]] || return
  if (( p >= 80 )); then R="$RED"
  elif (( p >= 50 )); then R="$YELLOW"
  else R="$GREEN"; fi
}

# ── 6b. Usage limits (5h block / 7d window) ──
fmt_reset() {  # epoch -> compact "time left"
  local target=$1 rem
  R=""
  [[ -z "$target" || "$target" == "null" || "$target" -le 0 ]] 2>/dev/null && return
  rem=$(( target - now ))
  if (( rem <= 0 )); then R="now"
  elif (( rem >= 86400 )); then R="$(( rem/86400 ))d$(( rem%86400/3600 ))h"
  elif (( rem >= 3600 )); then printf -v R '%dh%02dm' $(( rem/3600 )) $(( rem%3600/60 ))
  else R="$(( rem/60 ))m"; fi
}

fmt_limit() {  # label pct reset-epoch -> "5h 42% · ↻ 2h14m"
  local label=$1 pct=$2 rst=$3 text
  R=""
  [[ -z "$pct" || "$pct" == "null" ]] && return
  pct_color "$pct"
  text="$label $R${pct%.*}%$RST"
  fmt_reset "$rst"
  if [[ "$R" == "now" ]]; then text+=' · ↻ resetting'
  elif [[ -n "$R" ]]; then text+=" · ↻ $R"; fi
  R="$text"
}

fmt_limit 5h "$lim5_pct" "$lim5_rst"; seg_lim5="$R"
fmt_limit 7d "$lim7_pct" "$lim7_rst"; seg_lim7="$R"

if (( BASH_VERSINFO[0] >= 4 )); then lc() { printf -v "$1" '%s' "${2,,}"; }
else lc() { printf -v "$1" '%s' "$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')"; }; fi
to_epoch() {
  local out ts=$1
  out=$(date -d "$ts" +%s 2>/dev/null) && [[ "$out" =~ ^[0-9]+$ ]] && { printf '%s' "$out"; return; }
  ts="${ts%Z}"; ts="${ts%%.*}"
  date -j -u -f '%Y-%m-%dT%H:%M:%S' "$ts" +%s 2>/dev/null
}

seg_acct=""
accts_file="$HOME/.claude/claude-manners/tools/two-accounts/accounts.sh"
if [[ -f "$accts_file" ]]; then
  ACCT1_MATCH="" ACCT1_LABEL="" ACCT2_MATCH="" ACCT2_LABEL=""
  source "$accts_file"
  cfg="${CLAUDE_CONFIG_DIR:-$HOME}"
  email=$(grep -o -m1 '"emailAddress": *"[^"]*"' "${cfg//\\//}/.claude.json" 2>/dev/null)
  email="${email%\"}"; email="${email##*\"}"
  lc email_lc "$email"
  lc m1_lc "$ACCT1_MATCH"; lc m2_lc "$ACCT2_MATCH"
  if [[ -z "$email" ]]; then seg_acct=""
  elif [[ -n "$ACCT1_MATCH" && "$email_lc" == $m1_lc ]]; then seg_acct="${!ACCT1_COLOR}${ACCT1_LABEL}${RST}"
  elif [[ -n "$ACCT2_MATCH" && "$email_lc" == $m2_lc ]]; then seg_acct="${!ACCT2_COLOR}${ACCT2_LABEL}${RST}"
  else seg_acct="$email"; fi
fi

# Remote Control: Claude Code sets this env var only while RC is on (green rc = on, red rc = off)
if [[ -n "${CLAUDE_CODE_BRIDGE_SESSION_ID:-}" ]]; then seg_rc="${GREEN}rc${RST}"; else seg_rc="${RED}rc${RST}"; fi

# Away mode: the away hooks keep one state file per session; 72 h is their limit
seg_away=""
afile="$HOME/.claude/claude-manners/state/away/${sid//[^A-Za-z0-9_-]/_}.json"
if [[ -n "$sid" && -f "$afile" ]]; then
  astate=""; IFS= read -r -d '' astate < "$afile"
  [[ "$astate" =~ \"since\":\"([^\"]+)\" ]] && since=$(to_epoch "${BASH_REMATCH[1]}") || since=0
  if (( now - ${since:-0} < 259200 )); then
    seg_away="${ORANGE}away"
    [[ "$astate" =~ \"cap\":([0-9]+) ]] && seg_away+=" ${BASH_REMATCH[1]}%"
    seg_away+="$RST"
  fi
fi

# ── 7. Assemble segments ──
SEP="  ${GRAY}|${RST}  "
CALM=$'\e[38;5;110m'
level_color() {  # 1 calm .. 4 aggressive
  case $1 in 1) R="$CALM" ;; 2) R="$GREEN" ;; 3) R="$ORANGE" ;; 4) R="$RED" ;; *) R="$GRAY" ;; esac
}
model="${model%% (*}"   # drop context-size suffix, e.g. "Opus (1M context)"
lc model_lc "$model"
case "$model_lc" in *haiku*) mlvl=1 ;; *sonnet*) mlvl=2 ;; *opus*) mlvl=3 ;; *fable*) mlvl=4 ;; *) mlvl=0 ;; esac
lc effort_lc "$effort"
case "$effort_lc" in low) elvl=1 ;; medium) elvl=2 ;; high) elvl=3 ;; xhigh|max) elvl=4 ;; *) elvl=0 ;; esac
level_color $mlvl; seg_model="$R$model$RST"
[[ -n "$effort" ]] && { level_color $elvl; seg_model+=" ${GRAY}·${RST} $R$effort$RST"; }

ctx_pct="${used_pct%.*}"
[[ "$ctx_pct" =~ ^[0-9]+$ ]] || { (( ctx_size > 0 )) && ctx_pct=$(( used_tok * 100 / ctx_size )) || ctx_pct=0; }
if (( ctx_pct >= 85 )); then ctx_col="$RED"
elif (( ctx_pct >= 70 )); then ctx_col="$ORANGE"
elif (( ctx_pct >= 50 )); then ctx_col="$YELLOW"
else ctx_col="$GREEN"; fi
seg_ctx="$ctx_col$fmt_used$RST / $fmt_ctx"

fmt_size() {
  local n=$1 unit=B div=1 t
  if (( n >= 1073741824 )); then unit=GB div=1073741824
  elif (( n >= 1048576 )); then unit=MB div=1048576
  elif (( n >= 1024 )); then unit=KB div=1024; fi
  if (( div == 1 )); then R="$n$unit"; return; fi
  t=$(( (n * 10 + div / 2) / div ))
  if (( t % 10 == 0 )); then R="$(( t / 10 ))$unit"
  else R="$(( t / 10 )).$(( t % 10 ))$unit"; fi
}
tpath="${tpath//\\//}"
if [[ -n "$tpath" && -f "$tpath" ]]; then
  tsize=$(wc -c < "$tpath" 2>/dev/null); tsize="${tsize// /}"
  [[ "$tsize" =~ ^[0-9]+$ ]] && { fmt_size "$tsize"; seg_ctx+=" ${GRAY}·${RST} $R"; }
  # Compactions in this session: real compact_boundary records (escaped copies in tool text don't match).
  # Counted incrementally: a cache keeps "bytes-read count", so each refresh scans only the new bytes.
  pat='"subtype":"compact_boundary"'
  cdir="$HOME/.claude/claude-manners/state/statusline"; cfile="$cdir/compacts-${tpath##*/}.txt"
  off=0 ncompact=0
  [[ -f "$cfile" ]] && read -r off ncompact < "$cfile"
  [[ "$off" =~ ^[0-9]+$ && "$ncompact" =~ ^[0-9]+$ ]] && (( off <= tsize )) || { off=0 ncompact=0; }
  if (( tsize > off )); then
    start=$(( off > 64 ? off - 64 : 0 ))
    while IFS=: read -r pos _; do
      (( start + pos + ${#pat} > off )) && ncompact=$(( ncompact + 1 ))
    done < <(tail -c +$(( start + 1 )) "$tpath" 2>/dev/null | grep -b -o -F "$pat")
    [[ -d "$cdir" ]] || mkdir -p "$cdir" 2>/dev/null
    printf '%s %s\n' "$tsize" "$ncompact" > "$cfile" 2>/dev/null
  fi
  if (( ncompact == 0 )); then seg_ctx+=" ${GRAY}·${RST} ${GRAY}0 compacts${RST}"
  elif (( ncompact == 1 )); then seg_ctx+=" ${GRAY}·${RST} ${YELLOW}1 compact${RST}"
  else seg_ctx+=" ${GRAY}·${RST} ${YELLOW}${ncompact} compacts${RST}"; fi
fi

seg_dir="$TEAL$dir$RST"
case "$branch" in
  "") ;;
  main|master) seg_dir+="  ${RED}⎇ $branch${RST}" ;;
  develop|dev) seg_dir+="  ${YELLOW}⎇ $branch${RST}" ;;
  *) seg_dir+="  ⎇ $branch" ;;
esac

# ── Output ──
out=""
[[ -n "$seg_acct" ]] && out="$seg_acct$SEP"
(( SHOW_RC )) && out+="$seg_rc$SEP"
[[ -n "$seg_away" ]] && out+="$seg_away$SEP"
out+="$seg_model$SEP$seg_ctx"
[[ -n "$seg_lim5" ]] && out+="$SEP$seg_lim5"
[[ -n "$seg_lim7" ]] && out+="$SEP$seg_lim7"
out+="$SEP$seg_dir"
printf '%s' "$out"

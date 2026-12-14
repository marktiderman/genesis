#!/usr/bin/env bash
# Runs the verdict program from .github/workflows/review-gate.yml (the jq between
# `VERDICT_JQ=$(cat <<'JQ'` and `JQ`) against review histories, the way the gate does:
# every review on the head → "time<TAB>verdict", sorted, the last one wins.
# Usage: bash scripts/review-gate-verdict.test.sh   (needs jq)
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
workflow="$root/.github/workflows/review-gate.yml"
program=$(awk '/VERDICT_JQ=\$\(cat <<'"'"'JQ'"'"'/{on=1; next} on && /^[[:space:]]*JQ[[:space:]]*$/{exit} on{print}' "$workflow")
if [ -z "$program" ]; then
  echo "Could not find the VERDICT_JQ program in $workflow" >&2
  exit 1
fi

HEAD_SHA=aaaa
pass=0
fail=0

# review <time> <state> <body> [author_association] [commit] [user type] [login]
review() {
  jq -n --arg t "$1" --arg s "$2" --arg b "$3" --arg a "${4:-OWNER}" --arg c "${5:-$HEAD_SHA}" --arg u "${6:-User}" --arg l "${7:-reviewer}" \
    '{submitted_at: $t, state: $s, body: $b, author_association: $a, commit_id: $c, user: {type: $u, login: $l}}'
}

# expect <name> <expected verdict, "none" for no verdict> <review JSON objects…>
# The reviews are split over two pages, the way `gh api --paginate` prints them.
expect() {
  local name=$1 want=$2
  shift 2
  local all page1 page2 got
  all=$(printf '%s\n' "$@" | jq -s '.')
  page1=$(jq -c '.[:1]' <<< "$all")
  page2=$(jq -c '.[1:]' <<< "$all")
  got=$(printf '%s\n%s\n' "$page1" "$page2" | jq -r --arg head "$HEAD_SHA" "$program" | sort | tail -n 1 | cut -f 2)
  got=${got:-none}
  if [ "$got" = "$want" ]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL $name: wanted $want, got $got"
  fi
}

A=2026-11-01T10:00:00Z
B=2026-11-01T11:00:00Z

# Approves.
expect "plain approve" approve "$(review $A COMMENTED 'Verdict: approve')"
expect "bold heading approve" approve "$(review $A COMMENTED '## **Verdict: approve**')"
expect "approve after a heading" approve "$(review $A COMMENTED $'# Adversarial review\n\nVerdict: approve.')"
expect "approve as a list item" approve "$(review $A COMMENTED '- Verdict: approve')"
expect "approve mentioning earlier changes requested" approve "$(review $A COMMENTED $'Verdict: approve\n\nThe changes requested in round 2 are fixed.')"
expect "APPROVED state" approve "$(review $A APPROVED 'Looks good')"
expect "approve after an earlier changes" approve "$(review $A COMMENTED 'Verdict: changes requested')" "$(review $B COMMENTED 'Verdict: approve')"

# A later "changes requested" overrides an earlier approve, however it is written.
for body in \
  'Verdict: changes requested' \
  $'# Adversarial review\n\nVerdict: changes requested' \
  $'<!-- r -->\nVerdict: changes requested' \
  '- Verdict: changes requested' \
  '+ Verdict: changes requested' \
  '1. Verdict: changes requested' \
  '> **Verdict:** changes requested' \
  'Changes requested: see below' \
  $'Thanks.\n\nI have changes requested on the parser.'; do
  expect "later: $body" changes "$(review $A COMMENTED 'Verdict: approve')" "$(review $B COMMENTED "$body")"
done
for body in \
  '| Verdict | request changes |' \
  '<b>Verdict: request changes</b>' \
  '-Verdict: request changes' \
  $'​Verdict: request changes' \
  'Status: changes-requested' \
  'changes_requested'; do
  expect "later, no verdict line: $body" changes "$(review $A COMMENTED 'Verdict: approve')" "$(review $B COMMENTED "$body")"
done
expect "approve quoting an earlier changes verdict" changes "$(review $A COMMENTED $'> Verdict: changes requested\n\nVerdict: approve')"
expect "approve plus a second verdict-like line" unreadable "$(review $A COMMENTED $'Verdict: approve\n\nVerdicts below are per finding.')"
expect "approve after an HTML comment on the same line" approve "$(review $A COMMENTED '<!-- x -->Verdict: approve')"
expect "approve beside a multi-line comment holding a changes verdict" approve "$(review $A COMMENTED $'<!--\nVerdict: changes requested\n-->\nVerdict: approve')"
expect "approve fixing requested changes" approve "$(review $A COMMENTED $'Verdict: approve\n\nThe requested changes are fixed.')"
expect "member approve" approve "$(review $A COMMENTED 'Verdict: approve' MEMBER)"
expect "CHANGES_REQUESTED state" changes "$(review $A COMMENTED 'Verdict: approve')" "$(review $B CHANGES_REQUESTED 'nits')"
expect "approve and changes lines in one review" changes "$(review $A COMMENTED $'Verdict: approve\nVerdict: changes requested')"

# Unreadable verdicts never approve.
for body in 'Verdict: approve=false' 'Verdict: approved' 'Verdict: approve, but see below' 'Verdict - approve' 'Verdict: request changes'; do
  expect "unreadable: $body" unreadable "$(review $A COMMENTED "$body")"
done

# Ties fail closed.
expect "same-time tie" changes "$(review $A COMMENTED 'Verdict: approve')" "$(review $A COMMENTED 'Verdict: changes requested')"

# Ignored reviews.
expect "plain comment" none "$(review $A COMMENTED 'A question about line 3')"
expect "another head" none "$(review $A COMMENTED 'Verdict: approve' OWNER bbbb)"
expect "a bot" none "$(review $A COMMENTED 'Verdict: approve' OWNER "$HEAD_SHA" Bot)"
expect "dismissed" none "$(review $A DISMISSED 'Verdict: approve')"
expect "outsider approve" none "$(review $A COMMENTED 'Verdict: approve' NONE)"
expect "outsider changes after approve" approve "$(review $A COMMENTED 'Verdict: approve')" "$(review $B COMMENTED 'Verdict: changes requested' CONTRIBUTOR)"
expect "collaborator counts" changes "$(review $A COMMENTED 'Verdict: approve')" "$(review $B COMMENTED 'Verdict: changes requested' COLLABORATOR)"
expect "no reviews" none

# Each line names who gave the verdict (its third field): the gate tells a maintainer's own
# approval from an agent account's by it, and into main only a maintainer's counts.
who=$(review $A COMMENTED 'Verdict: approve' COLLABORATOR "$HEAD_SHA" User agent-account | jq -s '.' \
  | jq -r --arg head "$HEAD_SHA" "$program" | cut -f 3)
if [ "$who" = "agent-account" ]; then
  pass=$((pass + 1))
else
  fail=$((fail + 1))
  echo "FAIL login field: wanted agent-account, got ${who:-none}"
fi

# The whole "Reviewed?" step, run as the gate runs it against a stubbed `gh`: into a staging
# batch any approving verdict passes, into main only a maintainer's own approval of the head does.
step=$(awk '
  /^      - name: Reviewed\?$/ { in_step = 1; next }
  in_step && /^        run: \|$/ { in_run = 1; next }
  in_run && /^        env:$/ { exit }
  in_run { sub(/^          /, ""); print }
' "$workflow")
maintainers=$(awk '/^          MAINTAINERS:/ { sub(/^          MAINTAINERS:[ ]*/, ""); print; exit }' "$workflow")
if [ -z "$step" ] || [ -z "$maintainers" ]; then
  echo "Could not find the Reviewed? step or MAINTAINERS in $workflow" >&2
  exit 1
fi
maintainer=${maintainers%%[ ,]*}
stub=$(mktemp -d)
trap 'rm -rf "$stub"' EXIT
cat > "$stub/gh" <<'GH'
#!/usr/bin/env bash
# gh api [--paginate] <path> [--jq <query>]: answers from the fixture files beside it.
path="" query=""
while [ $# -gt 0 ]; do
  case "$1" in
    api | --paginate) ;;
    --jq) query=$2; shift ;;
    *) path=$1 ;;
  esac
  shift
done
case "$path" in
  */labels) file=labels.json ;;
  */events) file=events.json ;;
  */reviews) file=reviews.json ;;
  *) echo "stub gh: unexpected $path" >&2; exit 1 ;;
esac
if [ -n "$query" ]; then jq -r "$query" "$(dirname "$0")/$file"; else cat "$(dirname "$0")/$file"; fi
GH
chmod +x "$stub/gh"
echo '[{"name":"review: approved"}]' > "$stub/labels.json"
echo '[{"event":"labeled","label":{"name":"review: approved"},"actor":{"type":"User"}}]' > "$stub/events.json"

# gate <name> <base> <want: pass|fail> <review JSON objects…>
gate() {
  local name=$1 base=$2 want=$3 got
  shift 3
  printf '%s\n' "$@" | jq -s '.' > "$stub/reviews.json"
  if PATH="$stub:$PATH" PR=1 REPO=o/r HEAD="$HEAD_SHA" BASE="$base" DEFAULT=main \
    MAINTAINERS="$maintainers" GITHUB_STEP_SUMMARY=/dev/null GH_TOKEN=x \
    bash -eo pipefail -c "$step" > /dev/null 2>&1; then got=pass; else got=fail; fi
  if [ "$got" = "$want" ]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL gate $name: wanted $want, got $got"
  fi
}
agent() { review "$1" COMMENTED "$2" COLLABORATOR "${3:-$HEAD_SHA}" User agent-account; }
owner() { review "$1" "${3:-COMMENTED}" "$2" OWNER "${4:-$HEAD_SHA}" User "$maintainer"; }

gate "staging, agent approves" staging/2026-11-01/a pass "$(agent $A 'Verdict: approve')"
gate "staging, agent changes requested" staging/2026-11-01/a fail "$(agent $A 'Verdict: changes requested')"
gate "main, agent approves alone" main fail "$(agent $A 'Verdict: approve')"
gate "main, maintainer approves" main pass "$(owner $A 'Looks right' APPROVED)"
gate "main, agent then maintainer approve" main pass "$(agent $A 'Verdict: approve')" "$(owner $B 'Verdict: approve')"
gate "main, maintainer changes then agent approves" main fail "$(owner $A 'Verdict: changes requested')" "$(agent $B 'Verdict: approve')"
gate "main, maintainer approves then agent changes" main fail "$(owner $A 'Verdict: approve')" "$(agent $B 'Verdict: changes requested')"
gate "main, maintainer approved an older head" main fail "$(owner $A 'Verdict: approve' COMMENTED bbbb)" "$(agent $B 'Verdict: approve')"

echo "review-gate verdict: $pass passed, $fail failed"
[ "$fail" -eq 0 ]

#!/bin/bash
# The pgTAP beside every package's migrations (packages/*/migrations/tests) and genesis-supabase's
# testing helpers (packages/supabase/sql/testing/tests), each suite on a fresh
# database with its migrations in the order an app applies them. Test files are found by glob: one
# that no suite below lists runs in an automatic suite of its own package, over that package's
# migrations in file-name order (list it in a suite when it needs another package's migrations or
# a particular order). A migration no suite lists is added to its package's suites the same way.
# Exits non-zero when a suite can't be set up, a test fails, or a suite name is
# unknown.
#   PGHOST=… scripts/pgtap-local/suites.sh [suite …]     (no names: all of them)
# In CI, and on a machine without Postgres: scripts/pgtap-local/docker.sh
set -u
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd)
cd "$root" || exit 1

sb=packages/supabase/migrations
su=packages/support/migrations
ch=packages/chat/migrations

# name | migrations, in order | tests
# support-app-hooks: the tests an app copies, in an app with hooks of its own (app-hooks.sql).
SUITES=(
  "supabase|$sb/0001_genesis_account_deletion.sql $sb/0002_genesis_app_release_policy.sql $sb/0003_genesis_apple_token_revocation.sql $sb/0004_genesis_tenant_features.sql $sb/0005_genesis_push.sql $sb/0006_genesis_support.sql $sb/0007_genesis_jobs.sql $sb/0008_genesis_feature_registry.sql $sb/0014_genesis_feature_registry_hardening.sql $sb/0015_genesis_web_handoff.sql $sb/0016_genesis_viewer_people.sql $sb/0017_genesis_person_entitlements.sql $sb/0018_genesis_events.sql $sb/0019_genesis_version_bump.sql $sb/0020_genesis_settings.sql $sb/0021_genesis_settings_integer.sql $sb/0022_genesis_platform_admins.sql $sb/0023_genesis_settings_tenant_person.sql $sb/0024_genesis_settings_host.sql $sb/0025_genesis_settings_pattern.sql|$sb/tests/*.test.sql"
  "helpdesk-upgrade|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $su/0001_genesis_support_chat.sql $su/0002_genesis_support_email.sql scripts/pgtap-local/upgrade-seed.sql $su/0004_genesis_support_tickets.sql $su/0005_genesis_support_chat_on_tickets.sql $su/0006_genesis_support_chat_tenants.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $su/0007_genesis_support_email_on_tickets.sql $su/0008_genesis_support_email_tenants.sql $su/0009_genesis_support_inbox.sql $su/0010_genesis_support_help_center.sql $su/0013_genesis_support_queues.sql $su/0014_genesis_support_agent_tools.sql $su/0015_genesis_support_agent_tools_bounds.sql $su/0016_genesis_support_ticket_fixes.sql $su/0017_genesis_support_help_answers.sql $su/0018_genesis_support_agent_queue.sql $su/0019_genesis_support_diagnostics.sql|scripts/pgtap-local/upgrade-check.test.sql $su/tests/0006_genesis_support_chat_tenants.test.sql $su/tests/0008_genesis_support_email_tenants.test.sql $su/tests/0009_genesis_support_inbox.test.sql $su/tests/0010_genesis_support_help_center.test.sql $su/tests/0013_genesis_support_queues.test.sql $su/tests/0014_genesis_support_agent_tools.test.sql $su/tests/0015_genesis_support_agent_tools_bounds.test.sql $su/tests/0016_genesis_support_ticket_fixes.test.sql $su/tests/0017_genesis_support_help_answers.test.sql $su/tests/0018_genesis_support_agent_queue.test.sql $su/tests/0019_genesis_support_diagnostics.test.sql"
  "testing|packages/supabase/sql/testing/genesis_testing.sql|packages/supabase/sql/testing/tests/*.test.sql"
  "support-findings|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql|$su/tests/0003_genesis_support_findings.test.sql"
  "helpdesk|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql $su/0004_genesis_support_tickets.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $su/0005_genesis_support_chat_on_tickets.sql $su/0006_genesis_support_chat_tenants.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $su/0007_genesis_support_email_on_tickets.sql $su/0008_genesis_support_email_tenants.sql $su/0009_genesis_support_inbox.sql $su/0010_genesis_support_help_center.sql $su/0013_genesis_support_queues.sql $su/0014_genesis_support_agent_tools.sql $su/0015_genesis_support_agent_tools_bounds.sql $su/0016_genesis_support_ticket_fixes.sql $su/0017_genesis_support_help_answers.sql $su/0018_genesis_support_agent_queue.sql $su/0019_genesis_support_diagnostics.sql $su/0022_genesis_support_staff_tools.sql $su/0029_genesis_support_desks.sql $su/0030_genesis_support_notifications.sql $su/0031_genesis_support_email_reply.sql|$su/tests/0001_genesis_support_chat.test.sql $su/tests/0002_genesis_support_email.test.sql $su/tests/0004_genesis_support_tickets.test.sql $su/tests/0006_genesis_support_chat_tenants.test.sql $su/tests/0008_genesis_support_email_tenants.test.sql $su/tests/0009_genesis_support_inbox.test.sql $su/tests/0010_genesis_support_help_center.test.sql $su/tests/0013_genesis_support_queues.test.sql $su/tests/0014_genesis_support_agent_tools.test.sql $su/tests/0015_genesis_support_agent_tools_bounds.test.sql $su/tests/0016_genesis_support_ticket_fixes.test.sql $su/tests/0017_genesis_support_help_answers.test.sql $su/tests/0018_genesis_support_agent_queue.test.sql $su/tests/0019_genesis_support_diagnostics.test.sql $su/tests/0022_genesis_support_staff_tools.test.sql"
  "support-zero-config|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql $su/0021_genesis_support_default_hooks.sql $su/0004_genesis_support_tickets.sql $su/0023_genesis_support_hook_defaults.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $su/0005_genesis_support_chat_on_tickets.sql $su/0006_genesis_support_chat_tenants.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $su/0007_genesis_support_email_on_tickets.sql $su/0008_genesis_support_email_tenants.sql $su/0009_genesis_support_inbox.sql $su/0010_genesis_support_help_center.sql $su/0013_genesis_support_queues.sql $su/0014_genesis_support_agent_tools.sql $su/0015_genesis_support_agent_tools_bounds.sql $su/0016_genesis_support_ticket_fixes.sql $su/0017_genesis_support_help_answers.sql $su/0018_genesis_support_agent_queue.sql $su/0019_genesis_support_diagnostics.sql $sb/0020_genesis_settings.sql $sb/0021_genesis_settings_integer.sql $sb/0022_genesis_platform_admins.sql $sb/0023_genesis_settings_tenant_person.sql $su/0020_genesis_support_settings.sql $su/0022_genesis_support_staff_tools.sql $su/0030_genesis_support_notifications.sql $su/0026_genesis_support_diagnostics_access.sql $su/0028_genesis_support_diagnostics_fixes.sql $su/0032_genesis_support_staff_admin_list.sql $su/0033_genesis_support_settings_resolver.sql|$su/tests/0001_genesis_support_chat.test.sql $su/tests/0002_genesis_support_email.test.sql $su/tests/0004_genesis_support_tickets.test.sql $su/tests/0006_genesis_support_chat_tenants.test.sql $su/tests/0008_genesis_support_email_tenants.test.sql $su/tests/0009_genesis_support_inbox.test.sql $su/tests/0010_genesis_support_help_center.test.sql $su/tests/0013_genesis_support_queues.test.sql $su/tests/0014_genesis_support_agent_tools.test.sql $su/tests/0015_genesis_support_agent_tools_bounds.test.sql $su/tests/0016_genesis_support_ticket_fixes.test.sql $su/tests/0017_genesis_support_help_answers.test.sql $su/tests/0018_genesis_support_agent_queue.test.sql $su/tests/0019_genesis_support_diagnostics.test.sql $su/tests/0022_genesis_support_staff_tools.test.sql $su/tests/0023_genesis_support_hook_defaults.test.sql $su/tests/0020_genesis_support_settings.test.sql $su/tests/0026_genesis_support_diagnostics_access.test.sql $su/tests/0028_genesis_support_diagnostics_fixes.test.sql $su/tests/0032_genesis_support_staff_admin_list.test.sql $su/tests/0033_genesis_support_settings_resolver.test.sql"
  "support-app-hooks|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql $su/0021_genesis_support_default_hooks.sql $su/0004_genesis_support_tickets.sql $su/0023_genesis_support_hook_defaults.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $su/0005_genesis_support_chat_on_tickets.sql $su/0006_genesis_support_chat_tenants.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $su/0007_genesis_support_email_on_tickets.sql $su/0008_genesis_support_email_tenants.sql $su/0009_genesis_support_inbox.sql $su/0010_genesis_support_help_center.sql $su/0013_genesis_support_queues.sql $su/0014_genesis_support_agent_tools.sql $su/0015_genesis_support_agent_tools_bounds.sql $su/0016_genesis_support_ticket_fixes.sql $su/0017_genesis_support_help_answers.sql $su/0018_genesis_support_agent_queue.sql $su/0019_genesis_support_diagnostics.sql $sb/0020_genesis_settings.sql $sb/0021_genesis_settings_integer.sql $sb/0022_genesis_platform_admins.sql $sb/0023_genesis_settings_tenant_person.sql $su/0020_genesis_support_settings.sql $su/0022_genesis_support_staff_tools.sql $su/0030_genesis_support_notifications.sql $su/0026_genesis_support_diagnostics_access.sql $su/0028_genesis_support_diagnostics_fixes.sql $su/0032_genesis_support_staff_admin_list.sql $su/0033_genesis_support_settings_resolver.sql scripts/pgtap-local/app-hooks.sql|$su/tests/0022_genesis_support_staff_tools.test.sql $su/tests/0023_genesis_support_hook_defaults.test.sql $su/tests/0026_genesis_support_diagnostics_access.test.sql"
  "support-2c|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql $su/0021_genesis_support_default_hooks.sql $su/0004_genesis_support_tickets.sql $su/0023_genesis_support_hook_defaults.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $su/0005_genesis_support_chat_on_tickets.sql $su/0006_genesis_support_chat_tenants.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $su/0007_genesis_support_email_on_tickets.sql $su/0008_genesis_support_email_tenants.sql $su/0009_genesis_support_inbox.sql $su/0010_genesis_support_help_center.sql $su/0013_genesis_support_queues.sql $su/0014_genesis_support_agent_tools.sql $su/0015_genesis_support_agent_tools_bounds.sql $su/0016_genesis_support_ticket_fixes.sql $su/0017_genesis_support_help_answers.sql $su/0018_genesis_support_agent_queue.sql $su/0019_genesis_support_diagnostics.sql $sb/0020_genesis_settings.sql $sb/0021_genesis_settings_integer.sql $sb/0023_genesis_settings_tenant_person.sql $su/0020_genesis_support_settings.sql $su/0022_genesis_support_staff_tools.sql $su/0026_genesis_support_diagnostics_access.sql $su/0028_genesis_support_diagnostics_fixes.sql $su/0029_genesis_support_desks.sql $su/0030_genesis_support_notifications.sql $su/0031_genesis_support_email_reply.sql $su/0033_genesis_support_settings_resolver.sql $su/0034_genesis_support_agent_admin.sql|$su/tests/0029_genesis_support_desks.test.sql $su/tests/0030_genesis_support_notifications.test.sql $su/tests/0031_genesis_support_email_reply.test.sql $su/tests/0034_genesis_support_agent_admin.test.sql"
  "support-upgrade-2b|$sb/0004_genesis_tenant_features.sql $sb/0016_genesis_viewer_people.sql $sb/0006_genesis_support.sql $su/0003_genesis_support_findings.sql $su/0004_genesis_support_tickets.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $su/0005_genesis_support_chat_on_tickets.sql $su/0006_genesis_support_chat_tenants.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $su/0007_genesis_support_email_on_tickets.sql $su/0008_genesis_support_email_tenants.sql $su/0009_genesis_support_inbox.sql $su/0010_genesis_support_help_center.sql $su/0013_genesis_support_queues.sql $su/0014_genesis_support_agent_tools.sql $su/0015_genesis_support_agent_tools_bounds.sql $su/0016_genesis_support_ticket_fixes.sql $su/0017_genesis_support_help_answers.sql $su/0018_genesis_support_agent_queue.sql $su/0019_genesis_support_diagnostics.sql scripts/pgtap-local/upgrade-2b-seed.sql $sb/0020_genesis_settings.sql $su/0020_genesis_support_settings.sql $su/0028_genesis_support_diagnostics_fixes.sql $su/0021_genesis_support_default_hooks.sql $su/0022_genesis_support_staff_tools.sql $su/0023_genesis_support_hook_defaults.sql|scripts/pgtap-local/upgrade-2b-check.test.sql"
  "chat|$sb/0016_genesis_viewer_people.sql $ch/0001_genesis_chat.sql $ch/0002_genesis_chat_coaching.sql $ch/0003_genesis_chat_search_threads.sql $ch/0004_genesis_chat_tenants.sql $ch/0005_genesis_chat_attachment_paths.sql $ch/0006_genesis_chat_read_receipts.sql $ch/0007_genesis_chat_unread_and_delete_for_me.sql $ch/0008_genesis_chat_cleared_history.sql|$ch/tests/*.test.sql"
  "ai|packages/ai/migrations/0001_genesis_ai.sql|packages/ai/migrations/tests/*.test.sql"
  "collab|packages/collab/migrations/0001_genesis_collab.sql|packages/collab/migrations/tests/*.test.sql"
  "media|packages/media/migrations/0001_genesis_media.sql packages/media/migrations/0002_genesis_media_targets_key_grants.sql|packages/media/migrations/tests/*.test.sql"
  "mcp|$sb/0020_genesis_settings.sql $sb/0021_genesis_settings_integer.sql $sb/0022_genesis_platform_admins.sql $sb/0023_genesis_settings_tenant_person.sql $sb/0024_genesis_settings_host.sql $sb/0025_genesis_settings_pattern.sql packages/mcp/migrations/0001_genesis_mcp.sql|packages/mcp/migrations/tests/*.test.sql"
  "notifications|packages/notifications/migrations/0001_genesis_notifications.sql|packages/notifications/migrations/tests/*.test.sql"
  "sites|packages/sites/migrations/0001_genesis_sites.sql packages/sites/migrations/0002_genesis_sites_posts.sql packages/sites/migrations/0003_genesis_sites_post_dates.sql|packages/sites/migrations/tests/*.test.sql"
)

# Every migration is applied: one no suite lists joins its package's own suite (the suite named for
# the package), or else every suite that applies that package's migrations, upgrade suites aside
# (they replay a release as it shipped).
applied=" $(for s in "${SUITES[@]}"; do IFS='|' read -r _ migrations _ <<<"$s"; echo "$migrations"; done | tr '\n' ' ') "
for m in packages/*/migrations/*.sql; do
  [ -e "$m" ] || continue
  case "$applied" in *" $m "*) continue ;; esac
  p=${m#packages/}; pkg=${p%%/*}
  own=""
  for i in "${!SUITES[@]}"; do case "${SUITES[$i]}" in "$pkg|"*) own=$i ;; esac; done
  for i in "${!SUITES[@]}"; do
    IFS='|' read -r name migrations tests <<<"${SUITES[$i]}"
    if [ -n "$own" ]; then [ "$i" = "$own" ] || continue
    else case "$name" in *upgrade*) continue ;; esac; case " $migrations " in *" packages/$pkg/migrations/"*) ;; *) continue ;; esac
    fi
    echo "Not in a suite, so applied in $name: $m"
    SUITES[$i]="$name|$migrations $m|$tests"
  done
done

# Every test file runs: one no suite lists gets an automatic suite of its own package.
listed=" $(for s in "${SUITES[@]}"; do IFS='|' read -r _ _ tests <<<"$s"; eval "echo $tests"; done | tr '\n' ' ') "
failed=0
unlisted=""
for t in packages/*/migrations/tests/*.test.sql packages/supabase/sql/testing/tests/*.test.sql; do
  [ -e "$t" ] || continue
  case "$listed" in *" $t "*) ;; *) unlisted="$unlisted $t" ;; esac
done
for pkg in $(for t in $unlisted; do p=${t#packages/}; echo "${p%%/*}"; done | sort -u); do
  tests=$(for t in $unlisted; do case $t in packages/"$pkg"/*) printf '%s ' "$t" ;; esac; done)
  echo "Not in a suite, so run over $pkg's own migrations: $tests"
  migrations=""
  for m in packages/"$pkg"/migrations/*.sql; do [ -e "$m" ] && migrations="$migrations $m"; done
  SUITES+=("$pkg-auto|${migrations# }|${tests% }")
done
for want in "$@"; do
  case " ${SUITES[*]%%|*} " in *" $want "*) ;; *) echo "NO SUCH SUITE: $want"; failed=1 ;; esac
done

for s in "${SUITES[@]}"; do
  IFS='|' read -r name migrations tests <<<"$s"
  if [ $# -gt 0 ]; then case " $* " in *" $name "*) ;; *) continue ;; esac; fi
  echo "== $name"
  db="genesis_pgtap_${name//-/_}"
  # shellcheck disable=SC2086
  if ! PGTAP_APP_STUBS=1 PGDATABASE_TEST="$db" "$here/apply.sh" $migrations; then failed=1; continue; fi
  # shellcheck disable=SC2086
  pg_prove -U "${PGUSER:-postgres}" -d "$db" $tests || failed=1
done
exit $failed

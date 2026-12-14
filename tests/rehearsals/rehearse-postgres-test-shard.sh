#!/bin/sh
set -eu

shard=${1:-}
repository_root=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
work_directory=$(mktemp -d "${TMPDIR:-/tmp}/tekdocs-postgres-${shard:-unknown}.XXXXXX")
environment_file="$work_directory/postgres-shard.env"
project_name="tekdocs_postgres_${shard:-unknown}_$$"
coverage_directory="$repository_root/artifacts/postgres-coverage/$shard"
matrix_file="apps/core/tests/test_permission_idor_matrix.py"
needs_diagram_renderer=false
case "$shard" in core|diagram-migration) needs_diagram_renderer=true ;; esac

shard_compose() {
  if [ "$needs_diagram_renderer" = "true" ]; then
    set -- -f "$repository_root/tests/rehearsals/compose.diagram-migration.yml" "$@"
  fi
  docker compose --project-name "$project_name" --env-file "$environment_file" \
    -f "$repository_root/compose.yml" -f "$repository_root/compose.test.yml" "$@"
}

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "PostgreSQL test shard $shard failed; recent database and migration logs follow." >&2
    shard_compose logs --no-color --tail=120 db migrate >&2 || true
  fi
  shard_compose down --volumes --remove-orphans --rmi local >/dev/null 2>&1 || true
  rm -rf "$work_directory"
}
trap cleanup EXIT HUP INT TERM

case "$shard" in
  route-access)
    set -- "$matrix_file::test_every_authenticated_route_denies_anonymous_and_non_member"
    ;;
  route-methods)
    set -- \
      "$matrix_file::test_every_cataloged_mutation_method_denies_read_only_members" \
      "$matrix_file::test_identifier_routes_reject_malformed_uuid_paths_without_entering_a_view"
    ;;
  route-session)
    set -- \
      "$matrix_file::test_every_unsafe_route_rejects_a_session_without_csrf" \
      "$matrix_file::test_every_cataloged_privileged_mutation_method_requires_mfa"
    ;;
  accounts)
    set -- apps/accounts/tests
    ;;
  core)
    core_files=$(find "$repository_root/backend/apps/core/tests" -name 'test_*.py' -type f \
      ! -name 'test_migration_stabilization.py' \
      ! -name 'test_permission_idor_matrix.py' -print | sort | sed "s|$repository_root/backend/||")
    # The five large matrix functions run in the other shards. Selecting the
    # remainder by exclusion automatically includes any new matrix test.
    # shellcheck disable=SC2086
    set -- $core_files "$matrix_file" -k \
      "not test_every_authenticated_route_denies_anonymous_and_non_member and not test_every_cataloged_mutation_method_denies_read_only_members and not test_identifier_routes_reject_malformed_uuid_paths_without_entering_a_view and not test_every_unsafe_route_rejects_a_session_without_csrf and not test_every_cataloged_privileged_mutation_method_requires_mfa"
    ;;
  core-a|core-a-1|core-a-2|core-a-3|core-a-4|core-a-5|core-b|core-c)
    case "$shard" in
      core-a|core-a-1|core-a-2|core-a-3|core-a-4|core-a-5) partition=1 ;;
      core-b) partition=2 ;;
      core-c) partition=0 ;;
    esac
    core_files=$(find "$repository_root/backend/apps/core/tests" -name 'test_*.py' -type f \
      ! -name 'test_migration_stabilization.py' \
      ! -name 'test_content_include_schema_cleanup.py' \
      ! -name 'test_document_discovery.py' \
      ! -name 'test_exception_response_boundaries.py' \
      ! -name 'test_pq_cms.py' \
      ! -name 'test_historical_signatures.py' \
      ! -name 'test_permission_idor_matrix.py' \
      ! -name 'test_key_entity_publication_migration.py' \
      ! -name 'test_content_key_publication_migration.py' \
      ! -name 'test_diagram_publication_migration.py' \
      ! -name 'test_monitored_source_migration.py' \
      ! -name 'test_native_monitored_sources.py' \
      ! -name 'test_client_published_migration.py' -print | sort | \
      awk -v partition="$partition" \
        'NR % 3 == partition && $0 !~ /\/test_template_enrollment_migration\.py$/' | \
      sed "s|$repository_root/backend/||")
    # Keep the original aggregate selector available, but divide its complete
    # modules into stable branches that can be refined without redistributing
    # the independently captured baseline family.
    case "$shard" in
      core-a-1|core-a-2|core-a-3|core-a-4|core-a-5)
        case "$shard" in core-a-1) subpartition=1 ;; core-a-2|core-a-3|core-a-4|core-a-5) subpartition=0 ;; esac
        core_files=$(printf '%s\n' "$core_files" | awk -v partition="$subpartition" 'NR % 2 == partition')
        ;;
    esac
    # The slower former second half needs its own two complete, disjoint groups.
    case "$shard" in
      core-a-2|core-a-3|core-a-4|core-a-5)
        case "$shard" in core-a-2|core-a-4|core-a-5) subpartition=1 ;; core-a-3) subpartition=0 ;; esac
        core_files=$(printf '%s\n' "$core_files" | awk -v partition="$subpartition" 'NR % 2 == partition')
        ;;
    esac
    # The previously validated core-a-2 group grew beyond the unchanged
    # 30-minute hosted budget. Divide only that group again, preserving core-a-3.
    case "$shard" in
      core-a-2|core-a-4|core-a-5)
        case "$shard" in core-a-2) subpartition=1 ;; core-a-4|core-a-5) subpartition=0 ;; esac
        core_files=$(printf '%s\n' "$core_files" | awk -v partition="$subpartition" 'NR % 2 == partition')
        ;;
    esac
    # Content composition dominates the final branch. Give it an independent
    # runner so both resulting shards retain the established 30-minute budget.
    case "$shard" in
      core-a-4)
        core_files=$(printf '%s\n' "$core_files" | awk '$0 !~ /\/test_content_composition\.py$/')
        ;;
      core-a-5)
        core_files=$(printf '%s\n' "$core_files" | awk '$0 ~ /\/test_content_composition\.py$/')
        ;;
    esac
    # Keep the validated allocation stable: inserting one filename into the
    # round-robin inventory otherwise redistributes every later legacy module.
    case "$shard" in
      core-a|core-a-1)
        core_files=$(printf '%s\n%s\n%s\n' "$core_files" \
          'apps/core/tests/test_document_discovery.py' \
          'apps/core/tests/test_exception_response_boundaries.py')
        ;;
      core-b)
        core_files=$(printf '%s\n%s\n%s\n%s\n' "$core_files" \
          'apps/core/tests/test_content_include_schema_cleanup.py' \
          'apps/core/tests/test_pq_cms.py' \
          'apps/core/tests/test_historical_signatures.py')
        ;;
    esac
    # shellcheck disable=SC2086
    set -- $core_files
    if [ "$shard" = "core-c" ]; then
      set -- "$@" "$matrix_file" -k \
        "not test_every_authenticated_route_denies_anonymous_and_non_member and not test_every_cataloged_mutation_method_denies_read_only_members and not test_identifier_routes_reject_malformed_uuid_paths_without_entering_a_view and not test_every_unsafe_route_rejects_a_session_without_csrf and not test_every_cataloged_privileged_mutation_method_requires_mfa"
    fi
    ;;
  template-migration-a|template-migration-b|template-migration-c)
    case "$shard" in
      template-migration-a) partition=0 ;;
      template-migration-b) partition=1 ;;
      template-migration-c) partition=2 ;;
    esac
    template_nodes=$(python3 - "$repository_root/backend/apps/core/tests/test_template_enrollment_migration.py" "$partition" <<'PARTITION'
import ast
import sys
from pathlib import Path

functions = [node.name for node in ast.parse(Path(sys.argv[1]).read_text()).body
             if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test_")]
for index, name in enumerate(functions):
    if index % 3 == int(sys.argv[2]):
        print(f"apps/core/tests/test_template_enrollment_migration.py::{name}")
PARTITION
)
    # Select whole functions so pytest retains every parametrized case.
    # shellcheck disable=SC2086
    set -- $template_nodes
    ;;
  key-entity-migration)
    set -- apps/core/tests/test_key_entity_publication_migration.py
    ;;
  client-publication-migration)
    set -- apps/core/tests/test_client_published_migration.py
    ;;
  monitored-migration)
    set -- \
      apps/core/tests/test_monitored_source_migration.py \
      apps/core/tests/test_native_monitored_sources.py
    ;;
  diagram-migration)
    set -- apps/core/tests/test_diagram_publication_migration.py
    ;;
  content-key-migration)
    set -- apps/core/tests/test_content_key_publication_migration.py
    ;;
  template-migration)
    set -- apps/core/tests/test_template_enrollment_migration.py
    ;;
  migration-foundation)
    set -- \
      apps/core/tests/test_migration_stabilization.py::test_billing_foundation_upgrades_from_document_operations \
      apps/core/tests/test_migration_stabilization.py::test_invoice_issue_upgrades_an_exact_prior_draft_without_allocating_a_number \
      apps/core/tests/test_migration_stabilization.py::test_legacy_supplement_drafts_upgrade_to_complete_revisions \
      apps/core/tests/test_migration_stabilization.py::test_legacy_scope_helper_privileges_reverse_and_reapply
    ;;
  migration-isolation)
    set -- apps/core/tests/test_migration_stabilization.py::test_latest_isolation_migration_reverses_and_reapplies_without_data_loss
    ;;
  migration-guards)
    set -- \
      apps/core/tests/test_migration_stabilization.py::test_primary_file_owner_backfill_preserves_identity_and_guard \
      apps/core/tests/test_migration_stabilization.py::test_the_newest_guard_migration_reverses_and_reapplies_without_losing_retained_evidence \
      apps/core/tests/test_migration_stabilization.py::test_publication_manifest_v3_guard_reverses_and_reapplies_without_rewriting_evidence
    ;;
  runtime)
    set -- \
      apps/core/tests/test_inventory.py::test_runtime_assigned_reader_can_read_asset_with_unassigned_supplier \
      apps/core/tests/test_migration_stabilization.py::test_legacy_scope_helper_privileges_reverse_and_reapply \
      apps/core/tests/test_workspaces.py::test_runtime_role_workspace_routes_enforce_assigned_client_boundary \
      apps/accounts/tests/test_client_portal_boundary.py::test_runtime_role_client_portal_context_is_exactly_organization_scoped \
      apps/accounts/tests/test_client_portal_boundary.py::test_runtime_role_can_accept_client_invitation \
      apps/core/tests/test_scoping.py::test_runtime_role_scoped_queries_compose_with_database_workspace_isolation \
      apps/core/tests/test_runtime_rls.py::test_runtime_organization_scope_requires_system_principal_to_stage_tenant_person_identity \
      apps/core/tests/test_runtime_rls.py::test_runtime_role_administrator_can_create_and_reopen_fail_closed_organization \
      apps/core/tests/test_runtime_rls.py::test_runtime_role_request_enforces_assigned_only_entity_search_and_mentions \
      apps/core/tests/test_runtime_rls.py::test_runtime_role_preserves_request_actor_and_system_outbox_principal \
      apps/core/tests/test_runtime_rls.py::test_runtime_client_member_sees_only_its_organization_anchor_and_system_scope_restores_actor \
      apps/core/tests/test_runtime_rls.py::test_runtime_entity_anchors_require_entitled_user_or_explicit_system_principal \
      apps/core/tests/test_webhooks.py::test_inbound_signature_replay_tampering_and_expiration
    ;;
  *)
    echo "Usage: $0 {route-access|route-methods|route-session|accounts|core|core-a|core-a-1|core-a-2|core-a-3|core-a-4|core-a-5|core-b|core-c|key-entity-migration|content-key-migration|diagram-migration|monitored-migration|client-publication-migration|template-migration|template-migration-a|template-migration-b|template-migration-c|migration-foundation|migration-isolation|migration-guards|runtime}" >&2
    exit 2
    ;;
esac

# Compose intentionally keeps migration/bootstrap startup on production settings.
# pytest's ini default loses to that inherited environment; the CLI override
# selects test isolation, including opt-in repository custody, for every shard.
set -- "$@" --ds=tekdocs.settings.test

if [ "${TEKDOCS_POSTGRES_SHARD_LIST_ONLY:-false}" = "true" ]; then
  printf '%s\n' "$@"
  exit 0
fi

"$repository_root/scripts/bootstrap-env.sh" "$environment_file" >/dev/null
{
  echo "TEKDOCS_PORT=0"
  echo "MAILPIT_UI_PORT=0"
} >> "$environment_file"

echo "Starting isolated PostgreSQL test shard: $shard"
shard_compose build --quiet migrate
shard_compose up -d db valkey mailpit --wait
if [ "$needs_diagram_renderer" = "true" ]; then
  shard_compose up -d --build --wait diagram-renderer
fi
shard_compose run --rm migrate

if [ "$shard" = "runtime" ]; then
  shard_compose run --rm migrate pytest "$@" --durations=25
else
  mkdir -p "$coverage_directory"
  chmod 0777 "$coverage_directory"
  coverage_file="$coverage_directory/coverage.$shard"
  rm -f "$coverage_file"
  shard_compose run --rm \
    -v "$coverage_directory:/coverage" \
    -e "COVERAGE_FILE=/coverage/coverage.$shard" \
    migrate pytest "$@" -v --cov --cov-report= --cov-fail-under=0 --durations=25
  test -s "$coverage_file"
  echo "PostgreSQL test shard $shard wrote $coverage_file"
fi

echo "PostgreSQL test shard $shard passed"

SHELL := /bin/sh
SECURITY_REVIEW_RECORD ?= .github/automated-security-review.json
SECURITY_EVIDENCE_DIRECTORY ?= artifacts/security-evidence
SECURITY_EVIDENCE_OUTPUT ?= artifacts/security-evidence.json
DIAGRAM_EVIDENCE_DIRECTORY ?= artifacts/diagram-release-evidence
DIAGRAM_EVIDENCE_OUTPUT ?= artifacts/diagram-release-evidence.json
CANDIDATE_COMMIT ?= $(shell git rev-parse HEAD)

.PHONY: release-status recovery-preflight

BACKEND_IMAGE_GATES := check security test-recovery-archive test-repository-recovery test-worker-boundaries test-operations-security test-database-error-security test-network-error-security test-document-error-security \
	test test-localization test-api-contracts test-api-tokens test-webhooks test-integrations test-imports \
	test-integration-stabilization test-integration-validation test-integration-security test-provider-security test-monitoring-stabilization \
	test-compliance-catalogs test-compliance-monitoring-validation test-auth-abuse \
	test-client-portal-boundary test-outbox test-notifications test-notification-email \
	test-portal-notification-stabilization test-portal-notification-validation test-policy \
	test-isolation test-rls test-organizations test-workspaces test-people \
	test-sites test-custom-fields test-relationships test-recovery test-stabilization \
	test-public-beta-performance test-entity-rbac-validation test-documentation-validation \
	test-file-export-stabilization test-content-index test-content-composition test-content-read test-content-authoring test-document-migration-inventory test-diagram-exports \
	test-publication-control test-credential-references test-catalogs test-inventory \
	test-inventory-validation test-commercial test-billing-foundation test-invoice-drafts test-invoice-delivery test-invoice-recurrence test-networks test-network-stabilization \
	test-network-validation test-secret-files test-markdown test-compose test-e2e test-e2e-all \
	test-browser-artifact-hygiene test-e2e-live

.PHONY: test-notifications test-notification-email test-portal-notification-stabilization test-portal-notification-validation test-postgres-matrix notification-upgrade-rehearsal notification-mail-outage-rehearsal portal-notification-upgrade-rehearsal portal-notification-backup-rehearsal placement-audience-upgrade-rehearsal
.PHONY: test-compliance-catalogs test-compliance-monitoring-validation compliance-monitoring-upgrade-rehearsal compliance-monitoring-backup-rehearsal supported-recovery-rehearsal repository-foundation-acceptance supported-upgrade-matrix test-localization check-ui-language check-responsive-route-inventory check-responsive-acceptance test-public-beta-performance test-browser-artifact-hygiene test-automated-security-review-gate assemble-security-evidence assemble-diagram-release-evidence automated-security-review-gate external-security-review-gate wiki-check check-renderer-dependency-contract test-diagram-exports diagram-export-release-gate
.PHONY: backend-test-images $(BACKEND_IMAGE_GATES) test-restore-project

.PHONY: mailpit-image-rehearsal

.PHONY: bootstrap build up down logs check check-frontend test test-frontend test-api-contracts test-api-tokens test-webhooks test-integrations test-integration-stabilization test-integration-validation test-monitoring-stabilization test-auth-abuse test-client-portal-boundary test-outbox test-policy test-isolation test-rls test-runtime-authorization test-organizations test-workspaces test-people test-sites test-custom-fields test-relationships test-recovery test-stabilization test-entity-rbac-validation test-documentation-validation test-file-export-stabilization test-content-index test-content-composition test-content-read test-content-authoring file-export-release-gate test-publication-control test-credential-references test-catalogs test-inventory test-inventory-validation test-commercial test-billing-foundation test-invoice-drafts test-invoice-delivery test-networks test-network-stabilization test-network-validation test-secret-files test-markdown test-compose test-e2e test-e2e-all test-e2e-live security dast release-gate schema migrations mail-test compose-doctor production-image-rehearsal clean-install-rehearsal upgrade-rehearsal client-portal-upgrade-rehearsal outbox-upgrade-rehearsal documentation-backup-rehearsal documentation-upgrade-rehearsal file-export-upgrade-rehearsal publication-control-upgrade-rehearsal key-publication-upgrade-rehearsal inventory-backup-rehearsal inventory-upgrade-rehearsal network-backup-rehearsal network-upgrade-rehearsal integration-upgrade-rehearsal integration-validation-upgrade-rehearsal integration-backup-rehearsal monitoring-upgrade-rehearsal monitoring-backup-rehearsal compliance-monitoring-upgrade-rehearsal compliance-monitoring-backup-rehearsal

bootstrap:
	./scripts/bootstrap-env.sh .env
	npm --prefix frontend install --no-audit --no-fund
	docker compose build

build:
	docker compose build

backend-test-images:
	docker compose build backend migrate

$(BACKEND_IMAGE_GATES): backend-test-images

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs --tail=150

check: check-frontend
	./scripts/check-version.sh
	./scripts/check-supply-chain-pins.sh
	$(MAKE) test-automated-security-review-gate
	./scripts/check-wiki.py
	./scripts/check-product-boundary.py
	$(MAKE) check-ui-language
	$(MAKE) check-responsive-route-inventory
	$(MAKE) check-responsive-acceptance
	./scripts/check-compose-config.sh
	docker run --rm -v "$(CURDIR):/repo:ro" -w /repo rhysd/actionlint:1.7.7@sha256:887a259a5a534f3c4f36cb02dca341673c6089431057242cdc931e9f133147e9
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend ruff check .
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend mypy apps tekdocs
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend python manage.py makemigrations --check --dry-run
	./scripts/check-openapi.sh

test-frontend:
	./scripts/frontend-gate.sh test

check-frontend: test-frontend
	./scripts/frontend-gate.sh verify

test-automated-security-review-gate:
	python3 -m unittest discover -s scripts/tests -p 'test_*.py'

assemble-security-evidence:
	python3 scripts/assemble_security_evidence.py --input-directory "$(SECURITY_EVIDENCE_DIRECTORY)" --candidate-commit "$(CANDIDATE_COMMIT)" --output "$(SECURITY_EVIDENCE_OUTPUT)"

assemble-diagram-release-evidence:
	python3 scripts/diagram_release_evidence.py assemble --input-directory "$(DIAGRAM_EVIDENCE_DIRECTORY)" --candidate-commit "$(CANDIDATE_COMMIT)" --output "$(DIAGRAM_EVIDENCE_OUTPUT)"

automated-security-review-gate:
	python3 scripts/check_automated_security_review.py --record "$(SECURITY_REVIEW_RECORD)" --candidate-commit "$(CANDIDATE_COMMIT)"

external-security-review-gate: automated-security-review-gate

wiki-check:
	./scripts/check-wiki.py $(if $(WIKI_CHECKOUT),--checkout "$(WIKI_CHECKOUT)")

.PHONY: test-release-delivery
test-release-delivery:
	python3 -m unittest scripts.tests.test_finalize_ci_release scripts.tests.test_production_release -v

release-status:
	python3 scripts/release_status.py --online

recovery-preflight:
	python3 scripts/recovery_preflight.py

check-renderer-dependency-contract:
	python3 scripts/check_renderer_dependency_contract.py

test: test-frontend
	docker compose run --rm migrate pytest --cov

test-postgres-matrix:
	./tests/rehearsals/rehearse-postgres-test-matrix.sh

test-localization: test-frontend
	$(MAKE) check-ui-language
	docker compose run --rm migrate pytest apps/core/tests/test_email_settings.py apps/core/tests/test_notification_delivery_scheduling.py -q

check-ui-language:
	python3 scripts/check-ui-language.py

check-responsive-route-inventory:
	python3 scripts/check-responsive-route-inventory.py

check-responsive-acceptance:
	python3 scripts/check-responsive-acceptance.py

test-api-contracts: check-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_api_contracts.py -q

test-api-tokens: test-frontend
	docker compose run --rm migrate pytest apps/accounts/tests/test_api_tokens.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q

test-webhooks: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_webhooks.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-integrations: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_microsoft_graph_provider.py apps/core/tests/test_halopsa_provider.py apps/core/tests/test_halopsa_integration.py apps/core/tests/test_ninjaone_provider.py apps/core/tests/test_ninjaone_integration.py apps/core/tests/test_integrations.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-integration-stabilization: check-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_microsoft_graph_provider.py apps/core/tests/test_halopsa_provider.py apps/core/tests/test_halopsa_integration.py apps/core/tests/test_ninjaone_provider.py apps/core/tests/test_ninjaone_integration.py apps/core/tests/test_integration_stabilization.py apps/core/tests/test_integrations.py apps/core/tests/test_webhooks.py apps/accounts/tests/test_api_tokens.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-integration-validation: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_microsoft_graph_provider.py apps/core/tests/test_halopsa_provider.py apps/core/tests/test_halopsa_integration.py apps/core/tests/test_ninjaone_provider.py apps/core/tests/test_ninjaone_integration.py apps/core/tests/test_api_contracts.py apps/accounts/tests/test_api_tokens.py apps/core/tests/test_webhooks.py apps/core/tests/test_integrations.py apps/core/tests/test_integration_stabilization.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-monitoring-stabilization: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_domains.py apps/core/tests/test_domain_monitoring_egress.py apps/core/tests/test_certificate_monitoring.py apps/core/tests/test_certificate_monitoring_egress.py apps/core/tests/test_monitoring_stabilization.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-compliance-catalogs: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_compliance_catalogs.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_entity_rbac_validation.py apps/core/tests/test_migration_stabilization.py -q

test-compliance-monitoring-validation: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_compliance_catalogs.py apps/core/tests/test_domains.py apps/core/tests/test_domain_monitoring_egress.py apps/core/tests/test_certificate_monitoring.py apps/core/tests/test_certificate_monitoring_egress.py apps/core/tests/test_monitoring_stabilization.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_entity_rbac_validation.py apps/core/tests/test_migration_stabilization.py -q

test-auth-abuse:
	docker compose run --rm migrate pytest apps/accounts/tests -q

test-imports:
	docker compose run --rm migrate pytest apps/core/tests/test_imports.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q -k 'import or runtime_rls or route_permission_inventory'

test-integration-security:
	docker compose run --rm migrate pytest apps/core/tests/test_integrations.py apps/core/tests/test_integration_stabilization.py apps/core/tests/test_integration_error_boundaries.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q -k 'integration or runtime_rls or route_permission_inventory'

test-provider-security:
	docker compose run --rm migrate pytest apps/core/tests/test_microsoft_graph_provider.py apps/core/tests/test_halopsa_provider.py apps/core/tests/test_halopsa_integration.py apps/core/tests/test_ninjaone_provider.py apps/core/tests/test_ninjaone_integration.py apps/core/tests/test_unifi_integration.py -q

test-client-portal-boundary: test-frontend
	docker compose run --rm migrate pytest apps/accounts/tests/test_client_portal_boundary.py apps/accounts/tests/test_invitations.py apps/accounts/tests/test_invitation_acceptance.py apps/accounts/tests/test_auth_session.py apps/core/tests/test_portal_documents.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-outbox:
	docker compose run --rm migrate pytest apps/core/tests/test_outbox.py -q
	docker compose run --rm migrate pytest apps/accounts/tests/test_invitations.py apps/accounts/tests/test_invitation_acceptance.py -q
	docker compose run --rm migrate pytest apps/core/tests/test_documents.py -q
	docker compose run --rm migrate pytest apps/core/tests/test_runtime_rls.py -q

test-notifications: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_notifications.py -q
	docker compose run --rm migrate pytest apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q

test-notification-email: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_email.py apps/core/tests/test_notification_email.py apps/core/tests/test_notification_delivery_scheduling.py apps/core/tests/test_notifications.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-portal-notification-stabilization: test-frontend
	docker compose run --rm migrate pytest apps/accounts/tests/test_client_portal_boundary.py apps/core/tests/test_portal_documents.py apps/core/tests/test_outbox.py apps/core/tests/test_notifications.py apps/core/tests/test_notification_email.py apps/core/tests/test_notification_delivery_scheduling.py apps/core/tests/test_portal_notification_stabilization.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-portal-notification-validation: test-frontend
	docker compose run --rm migrate pytest apps/accounts/tests/test_client_portal_boundary.py apps/accounts/tests/test_invitations.py apps/accounts/tests/test_invitation_acceptance.py apps/accounts/tests/test_auth_session.py apps/accounts/tests/test_custom_roles.py apps/core/tests/test_documents.py apps/core/tests/test_portal_documents.py apps/core/tests/test_outbox.py apps/core/tests/test_notifications.py apps/core/tests/test_email.py apps/core/tests/test_notification_email.py apps/core/tests/test_notification_delivery_scheduling.py apps/core/tests/test_portal_notification_stabilization.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-policy:
	docker compose run --rm migrate pytest apps/accounts/tests/test_access_control.py apps/accounts/tests/test_custom_roles.py apps/core/tests/test_scoping.py apps/core/tests/test_workspaces.py apps/core/tests/test_relationships.py apps/core/tests/test_permission_idor_matrix.py -q

test-isolation:
	docker compose run --rm migrate pytest apps/core/tests/test_scoping.py apps/core/tests/test_permission_idor_matrix.py -q

test-rls:
	docker compose run --rm migrate pytest apps/core/tests/test_runtime_rls.py -q

test-runtime-authorization:
	./tests/rehearsals/rehearse-postgres-test-shard.sh runtime

test-organizations:
	docker compose run --rm migrate pytest apps/core/tests/test_organizations.py apps/core/tests/test_scoping.py -q

test-workspaces:
	docker compose run --rm migrate pytest apps/core/tests/test_capability_contract.py apps/core/tests/test_workspaces.py apps/core/tests/test_scoping.py -q

test-people:
	docker compose run --rm migrate pytest apps/core/tests/test_people.py apps/core/tests/test_scoping.py -q

test-sites:
	docker compose run --rm migrate pytest apps/core/tests/test_sites.py apps/core/tests/test_people.py apps/core/tests/test_scoping.py -q

test-custom-fields:
	docker compose run --rm migrate pytest apps/core/tests/test_custom_fields.py apps/core/tests/test_scoping.py -q

test-relationships:
	docker compose run --rm migrate pytest apps/core/tests/test_relationships.py apps/core/tests/test_scoping.py -q

test-recovery:
	docker compose run --rm migrate pytest apps/core/tests/test_recycle_bin.py apps/core/tests/test_audit_immutability.py apps/core/tests/test_permission_idor_matrix.py -q

test-recovery-archive:
	docker compose run --rm --no-deps migrate pytest apps/core/tests/test_recovery_archive.py apps/core/tests/test_recovery_preflight.py -q

.PHONY: test-pq-cms
test-pq-cms:
	docker compose exec -T -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend pytest apps/core/tests/test_pq_cms.py apps/core/tests/test_recovery_archive.py apps/core/tests/test_recovery_preflight.py apps/core/tests/test_crypto.py apps/core/tests/test_secret_files.py -q

test-repository-recovery:
	docker compose run --rm migrate pytest apps/core/tests/test_repository_recovery.py apps/core/tests/test_recovery_archive.py -q

test-restore-project:
	python3 tests/rehearsals/test-restore-project.py

test-stabilization:
	docker compose run --rm migrate pytest apps/accounts/tests/test_access_control.py apps/accounts/tests/test_custom_roles.py apps/core/tests/test_scoping.py apps/core/tests/test_workspaces.py apps/core/tests/test_relationships.py apps/core/tests/test_recycle_bin.py apps/core/tests/test_audit_immutability.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py apps/core/tests/test_stabilization_performance.py -q

test-public-beta-performance: check-frontend
	docker compose run --rm migrate python manage.py provision_runtime_role
	docker compose run --rm -e TEKDOCS_ENFORCE_LATENCY_BUDGETS=true migrate pytest apps/core/tests/test_public_beta_capacity.py -m performance -q -s
	docker compose run --rm -e TEKDOCS_ENFORCE_LATENCY_BUDGETS=true migrate pytest apps/core/tests/test_content_performance.py -m performance -q -s
	docker compose run --rm -e TEKDOCS_ENFORCE_LATENCY_BUDGETS=true migrate pytest apps/core/tests/test_stabilization_performance.py apps/core/tests/test_inventory_stabilization.py apps/core/tests/test_portal_notification_stabilization.py -q -s
	./tests/rehearsals/rehearse-browser-performance.sh

test-entity-rbac-validation:
	docker compose run --rm migrate pytest apps/core/tests/test_entity_rbac_validation.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q

test-documentation-validation:
	docker compose run --rm migrate pytest apps/core/tests/test_documents.py apps/core/tests/test_attachment_security.py apps/core/tests/test_rendering.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_stabilization_performance.py -q

test-file-export-stabilization: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_documents.py apps/core/tests/test_attachment_security.py apps/accounts/tests/test_api_tokens.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q

test-content-index:
	docker compose run --rm migrate pytest apps/core/tests/test_document_discovery.py apps/core/tests/test_content_profile.py apps/core/tests/test_content_index.py apps/core/tests/test_runtime_rls.py -q

test-content-composition:
	docker compose run --rm migrate pytest apps/core/tests/test_content_profile.py apps/core/tests/test_content_index.py apps/core/tests/test_content_composition.py apps/core/tests/test_runtime_rls.py -q

test-document-error-security:
	docker compose run --rm migrate pytest apps/core/tests/test_database_error_boundaries.py apps/core/tests/test_publication_read_failures.py apps/core/tests/test_documents.py apps/core/tests/test_content_composition.py apps/core/tests/test_content_authoring.py -k 'not upgrade' -q

test-content-read:
	docker compose run --rm migrate pytest apps/core/tests/test_content_profile.py apps/core/tests/test_content_index.py apps/core/tests/test_content_composition.py apps/core/tests/test_content_read.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py::test_entity_link_upgrade_rebuilds_from_accepted_git -q

test-content-authoring:
	docker compose run --rm migrate pytest apps/core/tests/test_document_discovery.py apps/core/tests/test_content_profile.py apps/core/tests/test_content_index.py apps/core/tests/test_content_composition.py apps/core/tests/test_content_read.py apps/core/tests/test_content_authoring.py apps/core/tests/test_repository_source_validation.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_api_contracts.py -q

.PHONY: test-document-migration-inventory
test-document-migration-inventory:
	docker compose run --rm migrate pytest apps/core/tests/test_document_migration_inventory.py apps/core/tests/test_document_migration_publications.py apps/core/tests/test_document_publication_migration.py apps/core/tests/test_document_git_publications.py apps/core/tests/test_file_backed_publication_migration.py apps/core/tests/test_key_entity_publication_migration.py apps/core/tests/test_content_key_publication_migration.py apps/core/tests/test_diagram_publication_migration.py apps/core/tests/test_monitored_source_migration.py apps/core/tests/test_client_published_migration.py apps/core/tests/test_shared_block_publication_migration.py apps/core/tests/test_repeated_shared_block_migration.py apps/core/tests/test_cross_workspace_reuse_migration.py apps/core/tests/test_template_enrollment_migration.py apps/core/tests/test_template_library_composition.py apps/core/tests/test_runtime_rls.py -q

.PHONY: document-migration-upgrade-rehearsal
document-migration-upgrade-rehearsal:
	sh tests/rehearsals/rehearse-document-migration-upgrade.sh

.PHONY: document-migration-release-gate
document-migration-release-gate: check test-publication-browser-live test-content-authoring test-document-migration-inventory document-migration-upgrade-rehearsal production-image-rehearsal

file-export-release-gate: check test-file-export-stabilization test-e2e-all test-e2e-live file-export-upgrade-rehearsal documentation-backup-rehearsal production-image-rehearsal security

test-diagram-exports:
	docker compose run --rm migrate
	docker compose run --rm migrate pytest --ds=tekdocs.settings.test apps/core/tests/test_diagram_exports.py apps/core/tests/test_documents.py -q
	./tests/rehearsals/rehearse-diagram-exports.sh

diagram-export-release-gate: check test-diagram-exports test-e2e-all test-e2e-live file-export-upgrade-rehearsal documentation-backup-rehearsal production-image-rehearsal security

test-publication-control: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_documents.py apps/accounts/tests/test_custom_roles.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-credential-references:
	docker compose run --rm migrate pytest apps/core/tests/test_credential_references.py apps/accounts/tests/test_custom_roles.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py -q

test-catalogs:
	docker compose run --rm migrate pytest apps/core/tests/test_catalogs.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-inventory:
	docker compose run --rm migrate pytest apps/core/tests/test_inventory.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-inventory-validation:
	docker compose run --rm migrate pytest apps/core/tests/test_catalogs.py apps/core/tests/test_inventory.py apps/core/tests/test_inventory_stabilization.py apps/core/tests/test_commercial.py apps/core/tests/test_credential_references.py apps/core/tests/test_attachment_security.py apps/core/tests/test_relationships.py apps/core/tests/test_recycle_bin.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-commercial:
	docker compose run --rm migrate pytest apps/core/tests/test_commercial.py apps/core/tests/test_recycle_bin.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-billing-foundation:
	docker compose run --rm migrate pytest apps/core/tests/test_money.py apps/core/tests/test_billing_foundation.py apps/core/tests/test_entity_rbac_validation.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-invoice-recurrence:
	docker compose run --rm migrate pytest apps/core/tests/test_invoice_recurrence.py apps/core/tests/test_recurring_invoices.py apps/core/tests/test_recurring_invoice_api.py apps/core/tests/test_money.py -q

test-invoice-drafts:
	docker compose run --rm migrate pytest apps/core/tests/test_invoice_issue.py apps/core/tests/test_invoice_drafts.py apps/core/tests/test_stock_inventory.py apps/core/tests/test_money.py apps/core/tests/test_billing_foundation.py apps/core/tests/test_entity_rbac_validation.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-invoice-delivery: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_invoice_delivery.py apps/core/tests/test_invoice_issue.py apps/core/tests/test_invoice_drafts.py apps/core/tests/test_money.py apps/core/tests/test_billing_foundation.py apps/core/tests/test_entity_rbac_validation.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-networks:
	docker compose run --rm migrate pytest apps/core/tests/test_network_inventory.py apps/core/tests/test_network_addressing.py apps/core/tests/test_network_endpoints.py apps/core/tests/test_network_services.py apps/core/tests/test_network_circuits.py apps/core/tests/test_netbox_reconciliation.py apps/core/tests/test_network_transfer.py apps/core/tests/test_relationships.py apps/core/tests/test_permission_idor_matrix.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_migration_stabilization.py -q

test-network-stabilization:
	docker compose run --rm migrate pytest apps/core/tests/test_network_stabilization.py -q -s

test-network-error-security:
	docker compose run --rm migrate pytest apps/core/tests/test_network_error_boundaries.py apps/core/tests/test_network_inventory.py apps/core/tests/test_network_addressing.py apps/core/tests/test_network_endpoints.py apps/core/tests/test_network_services.py apps/core/tests/test_network_circuits.py apps/core/tests/test_netbox_reconciliation.py apps/core/tests/test_runtime_rls.py -q

test-network-validation: test-networks test-network-stabilization test-frontend

test-secret-files:
	docker compose run --rm migrate pytest apps/core/tests/test_secret_files.py apps/core/tests/test_health.py apps/core/tests/test_email_settings.py -q

test-worker-boundaries:
	docker compose run --rm migrate pytest apps/core/tests/test_worker_boundaries.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_secret_files.py apps/core/tests/test_email_settings.py -q

test-operations-security:
	docker compose run --rm migrate pytest apps/core/tests/test_outbox.py apps/core/tests/test_webhooks.py apps/core/tests/test_notification_email.py apps/core/tests/test_notification_delivery_scheduling.py apps/core/tests/test_documents.py apps/core/tests/test_remote_document_egress.py apps/core/tests/test_worker_boundaries.py apps/core/tests/test_runtime_rls.py -q

test-database-error-security:
	docker compose run --rm migrate pytest apps/core/tests/test_exception_response_boundaries.py apps/core/tests/test_database_error_boundaries.py apps/core/tests/test_business_error_boundaries.py apps/core/tests/test_commercial.py apps/core/tests/test_inventory_stabilization.py apps/core/tests/test_catalogs.py apps/core/tests/test_inventory.py apps/core/tests/test_stock_inventory.py apps/core/tests/test_invoice_drafts.py apps/core/tests/test_invoice_issue.py apps/core/tests/test_invoice_delivery.py apps/core/tests/test_runtime_rls.py apps/core/tests/test_content_composition.py::test_repository_evidence_api_retains_safe_staff_summary_and_denies_portal apps/core/tests/test_content_composition.py::test_repository_evidence_api_enforces_exact_organization_scope apps/core/tests/test_content_composition.py::test_primary_file_package_static_and_portal_retain_complete_chain -q

test-markdown: test-frontend
	docker compose run --rm migrate pytest apps/core/tests/test_rendering.py -q

test-compose:
	docker compose -f compose.yml -f compose.test.yml up -d --build --wait
	curl --fail --silent http://localhost:$${TEKDOCS_PORT:-3200}/api/v1/health/ready
	curl --fail --silent http://127.0.0.1:$${MAILPIT_UI_PORT:-8025}/readyz
	docker compose exec -T backend python manage.py send_test_email operator-test@example.invalid
	docker compose exec -T backend python manage.py check --deploy
	./scripts/check-compose-provenance.sh

test-e2e:
	./tests/rehearsals/rehearse-browser-e2e.sh chromium

test-e2e-all:
	./tests/rehearsals/rehearse-browser-e2e.sh all

test-browser-artifact-hygiene:
	./tests/rehearsals/test-browser-artifact-hygiene.sh
	sh ./tests/rehearsals/test-performance-artifact-permissions.sh

test-production-setup:
	./tests/rehearsals/test-production-setup.sh

test-e2e-live:
	./tests/rehearsals/rehearse-live-workspace-e2e.sh

.PHONY: test-publication-browser-live
test-publication-browser-live:
	./tests/rehearsals/rehearse-publication-browser.sh

security:
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false backend pip-audit
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false backend bandit -c pyproject.toml -r apps tekdocs
	./scripts/frontend-gate.sh audit
	docker compose run --rm --no-deps --entrypoint node diagram-renderer check-licenses.mjs
	python3 scripts/scan_source_secrets.py
	docker build --pull --no-cache --target production -t tekdocs-backend-security ./backend
	docker build --pull --no-cache --target production -t tekdocs-frontend-security ./frontend
	docker build --pull --no-cache -t tekdocs-diagram-renderer-security ./renderer
	docker build --pull --no-cache -t tekdocs-mailpit-security ./mailpit
	docker run --rm -v "$(CURDIR)/scripts/check-python-licenses.py:/check-python-licenses.py:ro" tekdocs-backend-security python /check-python-licenses.py
	docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest@sha256:7cced7cae583819fc7806d4cbc0dbbc7cad18b99f7d3e235192e6da8c091045c image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 tekdocs-backend-security
	docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest@sha256:7cced7cae583819fc7806d4cbc0dbbc7cad18b99f7d3e235192e6da8c091045c image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 tekdocs-frontend-security
	docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest@sha256:7cced7cae583819fc7806d4cbc0dbbc7cad18b99f7d3e235192e6da8c091045c image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 tekdocs-diagram-renderer-security
	docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:latest@sha256:7cced7cae583819fc7806d4cbc0dbbc7cad18b99f7d3e235192e6da8c091045c image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 tekdocs-mailpit-security

dast:
	TEKDOCS_RUN_DAST=true sh ./tests/rehearsals/rehearse-production-image.sh

# Current-destination rehearsals only. Fixed-destination historical checkpoints
# remain standalone targets; see planning/releases/README.md.
release-gate: check test-publication-browser-live test-postgres-matrix test-public-beta-performance test-compose test-frontend-routing test-e2e-all test-e2e-live security production-image-rehearsal clean-install-rehearsal upgrade-rehearsal notification-mail-outage-rehearsal portal-notification-upgrade-rehearsal portal-notification-backup-rehearsal documentation-upgrade-rehearsal documentation-backup-rehearsal file-export-upgrade-rehearsal inventory-upgrade-rehearsal inventory-backup-rehearsal network-upgrade-rehearsal network-backup-rehearsal integration-validation-upgrade-rehearsal integration-backup-rehearsal monitoring-backup-rehearsal compliance-monitoring-upgrade-rehearsal compliance-monitoring-backup-rehearsal supported-recovery-rehearsal repository-foundation-acceptance supported-upgrade-matrix recurring-invoice-backup-rehearsal

compose-doctor:
	./scripts/check-compose-provenance.sh

mailpit-image-rehearsal:
	docker build -t tekdocs-mailpit-security ./mailpit
	python3 tests/rehearsals/test-mailpit-image.py
	MAILPIT_PREVIOUS_IMAGE=axllent/mailpit:edge@sha256:0b58ee82ee3082a07fa76128337d6e8354b221da726837170eaaa4f789e70b1a python3 tests/rehearsals/test-mailpit-image.py

production-image-rehearsal:
	sh ./tests/rehearsals/rehearse-production-image.sh

clean-install-rehearsal:
	./tests/rehearsals/rehearse-clean-install.sh

upgrade-rehearsal:
	./tests/rehearsals/rehearse-upgrade.sh

client-portal-upgrade-rehearsal:
	./tests/rehearsals/rehearse-client-portal-upgrade.sh

outbox-upgrade-rehearsal:
	./tests/rehearsals/rehearse-outbox-upgrade.sh

notification-upgrade-rehearsal:
	./tests/rehearsals/rehearse-notification-upgrade.sh

notification-mail-outage-rehearsal:
	./tests/rehearsals/rehearse-notification-mail-outage.sh

portal-notification-upgrade-rehearsal:
	./tests/rehearsals/rehearse-portal-notification-upgrade.sh

portal-notification-backup-rehearsal:
	./tests/rehearsals/rehearse-portal-notification-backup.sh

documentation-backup-rehearsal:
	./tests/rehearsals/rehearse-documentation-backup.sh

documentation-upgrade-rehearsal:
	./tests/rehearsals/rehearse-documentation-upgrade.sh

file-export-upgrade-rehearsal:
	./tests/rehearsals/rehearse-file-export-upgrade.sh

publication-control-upgrade-rehearsal:
	./tests/rehearsals/rehearse-publication-control-upgrade.sh

key-publication-upgrade-rehearsal:
	./tests/rehearsals/rehearse-key-publication-upgrade.sh

placement-audience-upgrade-rehearsal:
	./tests/rehearsals/rehearse-placement-audience-upgrade.sh

.PHONY: recurring-invoice-backup-rehearsal
recurring-invoice-backup-rehearsal:
	./tests/rehearsals/rehearse-recurring-invoice-backup.sh

inventory-backup-rehearsal:
	./tests/rehearsals/rehearse-inventory-backup.sh

inventory-upgrade-rehearsal:
	./tests/rehearsals/rehearse-inventory-upgrade.sh

network-backup-rehearsal:
	./tests/rehearsals/rehearse-network-backup.sh

network-upgrade-rehearsal:
	./tests/rehearsals/rehearse-network-upgrade.sh

integration-upgrade-rehearsal:
	./tests/rehearsals/rehearse-integration-upgrade.sh

integration-validation-upgrade-rehearsal:
	TEKDOCS_INTEGRATION_UPGRADE_FROM_REF=fc8aec7 TEKDOCS_INTEGRATION_UPGRADE_FROM_VERSION=0.6.9 TEKDOCS_INTEGRATION_UPGRADE_TO_VERSION=$$(tr -d '[:space:]' < VERSION) ./tests/rehearsals/rehearse-integration-upgrade.sh

integration-backup-rehearsal:
	./tests/rehearsals/rehearse-integration-backup.sh

monitoring-upgrade-rehearsal:
	./tests/rehearsals/rehearse-monitoring-upgrade.sh

monitoring-backup-rehearsal:
	./tests/rehearsals/rehearse-monitoring-backup.sh

compliance-monitoring-upgrade-rehearsal:
	./tests/rehearsals/rehearse-compliance-monitoring-upgrade.sh

compliance-monitoring-backup-rehearsal:
	./tests/rehearsals/rehearse-compliance-monitoring-backup.sh

supported-recovery-rehearsal: test-restore-project
	./tests/rehearsals/rehearse-supported-recovery.sh

repository-foundation-acceptance:
	python3 -m unittest discover -s scripts/tests -p test_recovery_secret_capture.py -q
	./tests/rehearsals/rehearse-repository-foundation.sh

supported-upgrade-matrix:
	./tests/rehearsals/rehearse-supported-upgrade-matrix.sh

schema:
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend python manage.py spectacular --validate > backend/openapi.yml

migrations:
	docker compose run --rm --no-deps -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend python manage.py makemigrations

mail-test:
	@test -n "$(EMAIL_TO)" || (echo "Usage: make mail-test EMAIL_TO=you@example.com" && exit 2)
	docker compose exec -T backend python manage.py send_test_email "$(EMAIL_TO)"

.PHONY: test-frontend-routing
test-frontend-routing:
	docker build --target production -t tekdocs-frontend-routing-check frontend
	python3 tests/rehearsals/test_frontend_routing.py

.PHONY: test-historical-signatures
test-historical-signatures:
	docker compose exec -T -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend pytest apps/core/tests/test_historical_signatures.py apps/core/tests/test_pq_cms.py apps/core/tests/test_recovery_archive.py apps/core/tests/test_recovery_preflight.py apps/core/tests/test_crypto.py apps/core/tests/test_secret_files.py -q

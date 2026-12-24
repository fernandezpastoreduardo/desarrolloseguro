// GENERADO por scripts/log-dump/generate-allowlist.mjs a partir del código fuente. No editar a mano.
// Servicios de docker compose que entran en el volcado (persistent-logs-dump.md §2.1).
export const ALLOWED_SERVICES = Object.freeze([
  "development-security-worker",
  "development-security-retention-scheduler",
  "development-security-certification-scheduler",
  "development-security-api",
]);



export const ALLOWED_SCAN_JOB_OUTCOMES = Object.freeze([
  "idle",
  "completed",
  "lease_lost",
  "retrying",
  "failed"
]);

export const ALLOWED_SCAN_JOB_ERROR_CODES = Object.freeze([
  "invalid_hostname",
  "scan_check_coverage_incomplete",
  "scan_check_duplicate",
  "scan_check_invalid",
  "scan_control_not_allowlisted",
  "scan_evidence_invalid",
  "scan_lease_lost",
  "scan_profile_controls_incomplete",
  "scan_profile_not_catalogued",
  "scan_scope_not_allowlisted",
  "scan_check_payload_not_allowlisted",
  "scan_check_required_invalid",
  "scan_check_severity_not_allowlisted",
  "scan_check_summary_not_allowlisted",
  "scan_check_limitation_not_allowlisted",
  "scan_check_evidence_payload_not_allowlisted",
  "scan_check_evidence_size_exceeded",
  "scan_verdict_does_not_match_checks",
  "invalid_scan_checks",
  "invalid_scan_report",
  "scan_run_insert_failed",
  "worker_processing_failed"
]);

export const ALLOWED_SCAN_JOB_PROCESSING_STAGES = Object.freeze([
  "preflight",
  "lease_recovery",
  "claim",
  "validate_job",
  "execute",
  "persist_failure",
  "validate_result",
  "persist_success"
]);

export const ALLOWED_SCAN_FAILURE_CODES = Object.freeze([
  "coordinator_unavailable",
  "coordinator_socket_untrusted",
  "runtime_volume_failed",
  "broker_failed",
  "egress_failed",
  "executor_failed",
  "transport_failed"
]);

export const ALLOWED_SCHEDULER_CATEGORIES = Object.freeze([
  "retention_cycle_failed",
  "certification_audit_cycle_failed",
  "retention_cycle_completed",
  "certification_audit_cycle_completed",
  "retention_scheduler_failed",
  "certification_scheduler_failed"
]);

export const ALLOWED_DIAGNOSTIC_CODES = Object.freeze([
  "docker_runtime_command_failed",
  "docker_runtime_unavailable",
  "docker_command_timeout",
  "docker_command_output_too_large",
  "docker_daemon_unavailable",
  "docker_permission_denied",
  "docker_resource_in_use",
  "docker_removal_in_progress",
  "runtime_coordinator_unavailable",
  "runtime_coordinator_socket_untrusted",
  "executor_response_invalid",
  "executor_result_invalid",
  "executor_application_failed",
  "runtime_broker_process_error",
  "runtime_broker_process_exited",
  "runtime_broker_process_killed",
  "runtime_broker_container_start_failed",
  "runtime_broker_network_missing",
  "runtime_broker_image_unavailable",
  "runtime_broker_mount_invalid",
  "runtime_broker_container_runtime_failed",
  "runtime_broker_name_conflict",
  "runtime_broker_entrypoint_failed",
  "runtime_broker_application_failed",
  "runtime_broker_ready_timeout",
  "runtime_broker_ready_failed",
  "runtime_volume_create_failed",
  "runtime_volume_prepare_failed",
  "runtime_broker_start_failed",
  "runtime_cleanup_retry",
  "runtime_cleanup_failed",
  "runtime_execution_timeout",
  "executor_response_too_large",
  "provider_catalog_discovery_invalid",
  "provider_catalog_active_missing",
  "provider_catalog_provider_limit_exceeded",
  "provider_catalog_discovery_identity_conflict",
  "provider_catalog_discovery_evidence_conflict",
  "provider_catalog_discovery_fact_conflict",
  "provider_catalog_discovery_document_conflict",
  "provider_catalog_discovery_payload_invalid",
  "provider_catalog_discovery_conflict",
  "provider_catalog_discovery_version_collision",
  "invalid_provider_catalog_discovery",
  "provider_catalog_active_version_changed",
  "provider_catalog_provider_already_known",
  "provider_catalog_discovery_snapshot_mismatch",
  "invalid_provider_catalog_discovery_merge",
  "provider_catalog_discovery_provider_identity_invalid",
  "provider_catalog_discovery_merge_snapshot_mismatch",
  "provider_catalog_discovery_merge_document_mismatch",
  "provider_catalog_version_collision",
  "database_unique_constraint_failed",
  "database_check_constraint_failed",
  "scan_evidence_invalid",
  "privacy_browser_run_failed",
  "privacy_proxy_unavailable",
  "privacy_runtime_config_missing"
]);

export const ALLOWED_DIAGNOSTIC_STAGES = Object.freeze([
  "volume_create",
  "volume_prepare",
  "broker_start",
  "broker_ready",
  "executor",
  "executor_container_cleanup",
  "broker_container_cleanup",
  "volume_cleanup",
  "privacy_browser_observation",
  "privacy_assessment",
  "cookie_legal_findings",
  "service_comparison",
  "first_entry_policy_access",
  "response_validation",
  "runtime_session_create",
  "executor_execution",
  "runtime_session_cleanup",
  "network_probe_collection",
  "evidence_sanitization",
  "public_policy_assessment",
  "result_assembly",
  "scan_runtime_executor",
  "processor_registry_assessment",
  "processor_auditor_read",
  "internal_audit_summary",
  "provider_catalog_initial_read",
  "provider_discovery_identity",
  "provider_discovery_record",
  "provider_document_discovery_mapping",
  "provider_document_catalog_record",
  "provider_catalog_refresh_read",
  "provider_documentation_assessment",
  "provider_comparison_merge",
  "provider_catalog_result_assembly"
]);

export const SCAN_JOB_OUTCOMES = ALLOWED_SCAN_JOB_OUTCOMES;
export const SCAN_JOB_ERROR_CODES = ALLOWED_SCAN_JOB_ERROR_CODES;
export const SCAN_JOB_PROCESSING_STAGES = ALLOWED_SCAN_JOB_PROCESSING_STAGES;
export const SCAN_FAILURE_CODES = ALLOWED_SCAN_FAILURE_CODES;
export const SCHEDULER_CATEGORIES = ALLOWED_SCHEDULER_CATEGORIES;
export const DIAGNOSTIC_CODES = ALLOWED_DIAGNOSTIC_CODES;
export const DIAGNOSTIC_STAGES = ALLOWED_DIAGNOSTIC_STAGES;

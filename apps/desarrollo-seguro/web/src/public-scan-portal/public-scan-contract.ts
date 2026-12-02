import { ACCEPT_JSON_HEADER } from "./public-scan-wire-model-policy.js";

export {
  ANALYSIS_REQUEST_STATES,
  ACCEPT_JSON_HEADER,
  PUBLIC_HISTORY_LIMIT,
  REPORT_ID_PATTERN,
  DOMAIN_STATES,
  SCAN_FAILURE_CODES,
  ENROLLMENTS,
  PROFILE_VERSIONS,
  SCAN_VERDICTS,
  SCAN_TRIGGERS,
  CHECK_STATUSES,
  CHECK_SEVERITIES,
  CHECK_METHODS,
  PUBLIC_SCOPE_PATHS,
  MAX_REPORT_CHECKS,
  isAnalysisRequest,
  isPublicHostname,
  isUuid,
  isSafePublicTargetPath,
} from "./public-scan-wire-model-policy.js";
export {
  isDomainStatus,
  isPublicReport,
  isPublicReportHistory,
} from "./public-scan-report-policy.js";
export type {
  AnalysisRequestResult,
  DomainState,
  ScanFailureCode,
  Enrollment,
  ProfileVersion,
  ScanVerdict,
  ScanTrigger,
  CheckStatus,
  CheckSeverity,
  PublicCheck,
  PublicProcessorDisclosure,
  PublicProcessorTransparencyAssessment,
  PublicPolicyTransparencyAssessment,
  PublicServiceComparison,
  PublicServiceItem,
  PublicServiceProviderDocumentation,
  ProcessorServiceEntry,
  InternalAuditCriterionId,
  InternalAuditPublicSummary,
  InternalAuditDiagnostic,
  PublicReport,
  DomainStatus,
  PublicReportHistoryEntry,
} from "./public-scan-wire-model-policy.js";
export type { ScanFailureDiagnostic } from "@desarrolloseguro/core/scan-failure-diagnostic";

export async function readPublicJson(response: Response): Promise<unknown> {
  const contentType = response.headers
    .get("Content-Type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (contentType !== ACCEPT_JSON_HEADER && !contentType?.endsWith("+json")) {
    throw new Error("invalid_public_response_content_type");
  }
  return response.json() as Promise<unknown>;
}

export const PUBLIC_AUDIT_CAPTURE_PHASES_V1 = [
  "before_consent",
  "rejected",
  "accepted",
  "after_withdrawal",
] as const;

export const PUBLIC_AUDIT_CAPTURE_CONTROL_IDS_V1 = [
  "DS-DNS-01",
  "DS-TLS-01",
  "DS-HTTP-01",
  "DS-HDR-01",
] as const;

export const PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1 = {
  before_consent: ["initial"],
  rejected: ["after_action"],
  accepted: ["after_action", "after_reload"],
  after_withdrawal: ["after_action", "after_reload"],
} as const;

export type PublicAuditCapturePhaseV1 = (typeof PUBLIC_AUDIT_CAPTURE_PHASES_V1)[number];
export type PublicAuditCaptureBranchV1 = "reject" | "accept_withdraw";
export type PublicAuditCaptureCheckpointV1 = "initial" | "after_action" | "after_reload";
export type PublicAuditCaptureSchemeV1 = "http" | "https";
export type PublicAuditCaptureProtocolV1 = "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other";
export type PublicAuditCaptureSourceStatusV1 = "complete" | "incomplete";
export type PublicAuditCaptureCaptureCauseV1 =
  | "capture_observation_incomplete"
  | "capture_timeout"
  | "capture_protocol_failed"
  | "capture_budget_exceeded";
export type PublicAuditCaptureSourceCauseV1 = PublicAuditCaptureCaptureCauseV1
  | "dns_metadata_unavailable"
  | "dns_observation_limit_exceeded"
  | "dns_resolution_blocked"
  | "tls_metadata_unavailable"
  | "tls_validation_failed"
  | "http_metadata_unavailable"
  | "redirect_metadata_inconsistent"
  | "headers_metadata_unavailable";
export type PublicAuditCaptureSourceNameV1 = "network" | "dns" | "tls" | "headers";
export type PublicAuditCaptureResourceTypeV1 =
  | "document" | "stylesheet" | "image" | "media" | "font" | "script"
  | "texttrack" | "xhr" | "fetch" | "eventsource" | "websocket" | "manifest" | "other";
export type PublicAuditCaptureOutcomeV1 = "completed" | "failed" | "blocked" | "pending";

export type PublicAuditCaptureNetworkFactV1 = {
  branch: PublicAuditCaptureBranchV1;
  sequence: number;
  documentSequence: number | null;
  connectionSequence: number | null;
  phaseAtStart: PublicAuditCapturePhaseV1;
  checkpoint: PublicAuditCaptureCheckpointV1;
  responsePhase: PublicAuditCapturePhaseV1 | null;
  hostname: string;
  scheme: PublicAuditCaptureSchemeV1;
  resourceType: PublicAuditCaptureResourceTypeV1;
  isMainDocument: boolean;
  outcome: PublicAuditCaptureOutcomeV1;
  statusCode: number | null;
  redirect: null | {
    toHostname: string;
    toScheme: PublicAuditCaptureSchemeV1;
    followed: boolean;
  };
  securityHeaders: null | {
    hsts: boolean;
    nosniff: boolean;
    frameProtection: boolean;
    referrerPolicy: boolean;
    csp: boolean;
  };
};

export type PublicAuditCaptureDnsFactV1 = {
  branch: PublicAuditCaptureBranchV1;
  sequence: number;
  checkpoint: PublicAuditCaptureCheckpointV1;
  hostname: string;
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null;
  aaaaRecordCount: number | null;
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown";
};

export type PublicAuditCaptureTlsFactV1 = {
  branch: PublicAuditCaptureBranchV1;
  connectionSequence: number;
  hostname: string;
  observedPhase: PublicAuditCapturePhaseV1;
  checkpoint: PublicAuditCaptureCheckpointV1;
  protocol: PublicAuditCaptureProtocolV1 | null;
  certificate: "valid" | "invalid" | "unknown";
  hostnameMatch: "match" | "mismatch" | "unknown";
};

export type PublicAuditCaptureCheckpointFactV1 = {
  branch: PublicAuditCaptureBranchV1;
  checkpoint: PublicAuditCaptureCheckpointV1;
  status: "complete" | "incomplete";
  observedAt: string | null;
  causeCode: PublicAuditCaptureCaptureCauseV1 | null;
};

export type PublicAuditCapturePhaseFactsV1 = {
  phase: PublicAuditCapturePhaseV1;
  checkpoints: PublicAuditCaptureCheckpointFactV1[];
  sources: Record<PublicAuditCaptureSourceNameV1, PublicAuditCaptureSourceStatusV1>;
  causes: Record<PublicAuditCaptureSourceNameV1, PublicAuditCaptureSourceCauseV1 | null>;
  events: PublicAuditCaptureNetworkFactV1[];
  dnsResolutions: PublicAuditCaptureDnsFactV1[];
};

export type PublicAuditCaptureDeterministicFactsV1 = {
  contractVersion: 1;
  requestId: string;
  requestedHostname: string;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV1 | null;
  phases: PublicAuditCapturePhaseFactsV1[];
  tlsConnections: PublicAuditCaptureTlsFactV1[];
};

export type PublicAuditCaptureCauseCodeV1 = PublicAuditCaptureSourceCauseV1
  | "required_evidence_missing"
  | "observer_result_invalid";
export type PublicAuditCaptureControlStatusV1 = "observed" | "unknown" | "failed";
export type PublicAuditCaptureControlIdV1 = (typeof PUBLIC_AUDIT_CAPTURE_CONTROL_IDS_V1)[number];

export type PublicAuditCaptureDnsEvidenceV1 = {
  resolutions: PublicAuditCaptureDnsFactV1[];
  unresolvedDestinations: Array<{
    branch: PublicAuditCaptureBranchV1;
    hostname: string;
    causeCode: "dns_metadata_unavailable";
  }>;
};
export type PublicAuditCaptureTlsEvidenceV1 = { connections: PublicAuditCaptureTlsFactV1[] };
export type PublicAuditCaptureHttpEvidenceV1 = {
  documents: Array<{
    documentSequence: number;
    responses: Array<{
      requestSequence: number;
      hostname: string;
      scheme: PublicAuditCaptureSchemeV1;
      outcome: PublicAuditCaptureOutcomeV1;
      statusCode: number | null;
      redirect: null | {
        toHostname: string;
        toScheme: PublicAuditCaptureSchemeV1;
        statusCode: number;
        followed: boolean;
      };
    }>;
    finalHostname: string | null;
    finalScheme: PublicAuditCaptureSchemeV1 | null;
  }>;
};
export type PublicAuditCaptureHeadersEvidenceV1 = {
  documentResponses: Array<{
    documentSequence: number;
    requestSequence: number;
    hostname: string;
    scheme: "https";
    statusCode: number;
    hsts: boolean;
    nosniff: boolean;
    frameProtection: boolean;
    referrerPolicy: boolean;
    csp: boolean;
  }>;
};

export type PublicAuditCaptureEvidenceV1 = PublicAuditCaptureDnsEvidenceV1
  | PublicAuditCaptureTlsEvidenceV1
  | PublicAuditCaptureHttpEvidenceV1
  | PublicAuditCaptureHeadersEvidenceV1;
export type PublicAuditCaptureControlV1 = {
  controlId: PublicAuditCaptureControlIdV1;
  status: PublicAuditCaptureControlStatusV1;
  evidence: PublicAuditCaptureEvidenceV1;
  causeCode: PublicAuditCaptureCauseCodeV1 | null;
  missingFields: string[];
};
export type PublicAuditCapturePhaseCheckpointOutputV1 = {
  checkpoint: PublicAuditCaptureCheckpointV1;
  status: "observed" | "unknown";
  observedAt: string | null;
  causeCode: PublicAuditCaptureCauseCodeV1 | null;
};
export type PublicAuditCaptureObservedControlV1 = PublicAuditCaptureControlV1 & { observedAt: string | null };
export type PublicAuditCapturePhaseOutputV1 = {
  phase: PublicAuditCapturePhaseV1;
  checkpoints: PublicAuditCapturePhaseCheckpointOutputV1[];
  controls: PublicAuditCaptureObservedControlV1[];
};
export type PublicAuditCaptureCoverageV1 = {
  complete: boolean;
  incompletePhases: PublicAuditCapturePhaseV1[];
  missingCheckpoints: Array<{
    phase: PublicAuditCapturePhaseV1;
    checkpoint: PublicAuditCaptureCheckpointV1;
  }>;
  causeCodes: PublicAuditCaptureCauseCodeV1[];
};
export type PublicAuditCaptureDeterministicObservationsV1 = {
  policyVersion: "public-audit-capture-deterministic-observations-v1";
  requestId: string;
  requestedHostname: string;
  phases: PublicAuditCapturePhaseOutputV1[];
  coverage: PublicAuditCaptureCoverageV1;
};

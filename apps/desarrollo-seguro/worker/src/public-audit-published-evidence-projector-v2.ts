import {
  parsePublicAuditPublishedEvidenceV1,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditDeterministicEvidenceV1,
  type PublicAuditDeterministicMeasurementsV1,
  type PublicAuditPublishedEvidenceV1,
} from "@desarrolloseguro/core";
import { createPublicAuditDeterministicEvidenceRefV2 } from "./public-audit-deterministic-measurements-projector-v2.js";

export type PublicAuditPublishedEvidenceProjectionV2 = {
  evidence: PublicAuditPublishedEvidenceV1[];
  dataFlows: [];
  recipientObservationStatus: "unknown";
};

/** Projects only validated deterministic evidence; unobserved subsystems remain unknown. */
export function projectPublicAuditPublishedEvidenceV2(
  facts: PublicAuditCaptureDeterministicFactsV2,
  measurements: PublicAuditDeterministicMeasurementsV1,
): PublicAuditPublishedEvidenceProjectionV2 {
  try {
    if (!isRecord(facts) || facts.contractVersion !== 2 || !isRecord(measurements) ||
        measurements.policyVersion !== "public-audit-deterministic-measurements-v1" ||
        facts.requestId !== measurements.requestId || !Array.isArray(facts.branches) ||
        !Array.isArray(measurements.evidence)) invalid();

    const captureRows = flattenFacts(facts);
    const evidence = measurements.evidence.map((measurement) => projectEvidence(measurement, captureRows));
    const parsed = parsePublicAuditPublishedEvidenceV1({
      evidence,
      dataFlows: [],
      recipientObservationStatus: "unknown",
      sourceRefs: [],
    });
    if (parsed.dataFlows.length !== 0 || parsed.recipientObservationStatus !== "unknown") invalid();
    return { evidence: parsed.evidence, dataFlows: [], recipientObservationStatus: "unknown" };
  } catch {
    throw new Error("public_audit_published_evidence_projector_v2_invalid");
  }
}

type CaptureRow = {
  branch: string;
  phase: string;
  checkpoint: string;
  kind: "http" | "headers" | "dns" | "tls";
  value: Record<string, unknown>;
};

function flattenFacts(facts: PublicAuditCaptureDeterministicFactsV2): CaptureRow[] {
  const rows: CaptureRow[] = [];
  for (const branch of facts.branches) {
    if (!isRecord(branch) || !Array.isArray(branch.phases)) invalid();
    for (const phase of branch.phases) {
      if (!isRecord(phase) || typeof phase.phase !== "string") invalid();
      for (const [kind, field] of [["dns", "dnsResolutions"], ["tls", "tlsConnections"]] as const) {
        const values = phase[field];
        if (!Array.isArray(values)) invalid();
        for (const value of values) {
          if (!isRecord(value) || value.branch !== branch.branch) invalid();
          rows.push({ branch: branch.branch, phase: publicPhase(phase.phase), checkpoint: String(value.checkpoint), kind, value });
        }
      }
      if (!Array.isArray(phase.events)) invalid();
      for (const value of phase.events) {
        if (!isRecord(value) || value.branch !== branch.branch) invalid();
        const attribution = { branch: branch.branch, phase: publicPhase(phase.phase),
          checkpoint: String(value.checkpoint), value };
        rows.push({ ...attribution, kind: "http" });
        if (value.securityHeaders !== null) rows.push({ ...attribution, kind: "headers" });
      }
    }
  }
  return rows;
}

function projectEvidence(
  measurement: PublicAuditDeterministicEvidenceV1,
  captureRows: readonly CaptureRow[],
): PublicAuditPublishedEvidenceV1 {
  const matches = captureRows.filter((row) => correlates(measurement, row));
  if (matches.length !== 1) invalid();
  const capture = matches[0]!.value;
  const base = { evidenceRef: measurement.evidenceRef, phase: measurement.phase, observedAt: measurement.observedAt };
  switch (measurement.kind) {
    case "http":
      if (!isOneOf(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"] as const, capture.method)) invalid();
      return {
        ...base, type: "network", hostname: measurement.hostname, resourceType: measurement.resourceType,
        scheme: measurement.scheme, method: capture.method, outcome: measurement.responseOutcome,
        statusCode: measurement.statusCode, dataCategory: "network_metadata",
      };
    case "dns":
      return {
        ...base, type: "dns", hostname: measurement.hostname, status: measurement.status,
        aRecordCount: measurement.aRecordCount, aaaaRecordCount: measurement.aaaaRecordCount,
        addressClass: measurement.addressClass, authorization: measurement.authorization,
      };
    case "tls":
      return {
        ...base, type: "tls", hostname: measurement.hostname, protocol: measurement.protocol,
        certificate: measurement.certificate, hostnameMatch: measurement.hostnameMatch,
      };
    case "headers":
      return {
        ...base, type: "headers", hostname: measurement.hostname, statusCode: measurement.statusCode,
        hsts: measurement.hsts, nosniff: measurement.nosniff, frameProtection: measurement.frameProtection,
        referrerPolicy: measurement.referrerPolicy, csp: measurement.csp,
      };
  }
}

function correlates(measurement: PublicAuditDeterministicEvidenceV1, row: CaptureRow): boolean {
  if (measurement.kind !== row.kind || measurement.branch !== row.branch || measurement.phase !== row.phase ||
      measurement.checkpoint !== row.checkpoint || measurement.hostname !== row.value.hostname ||
      measurement.observedAt !== row.value.observedAt) return false;
  if (measurement.kind === "http") {
    return measurement.evidenceRef === evidenceRef(row) && row.value.sequence === measurement.requestSequence &&
      row.value.documentSequence === measurement.documentSequence &&
      row.value.scheme === measurement.scheme && row.value.resourceType === measurement.resourceType &&
      row.value.outcome === measurement.responseOutcome && row.value.statusCode === measurement.statusCode;
  }
  if (measurement.kind === "dns") {
    return measurement.evidenceRef === evidenceRef(row) && row.value.status === measurement.status &&
      row.value.aRecordCount === measurement.aRecordCount && row.value.aaaaRecordCount === measurement.aaaaRecordCount &&
      row.value.addressClass === measurement.addressClass && row.value.authorization === measurement.authorization;
  }
  if (measurement.kind === "tls") {
    return measurement.evidenceRef === evidenceRef(row) &&
      row.value.protocol === measurement.protocol && row.value.certificate === measurement.certificate &&
      row.value.hostnameMatch === measurement.hostnameMatch;
  }
  return measurement.evidenceRef === evidenceRef(row) && row.value.sequence === measurement.requestSequence &&
    row.value.statusCode === measurement.statusCode &&
    row.value.securityHeaders !== null && isRecord(row.value.securityHeaders) &&
    row.value.securityHeaders.hsts === measurement.hsts && row.value.securityHeaders.nosniff === measurement.nosniff &&
    row.value.securityHeaders.frameProtection === measurement.frameProtection &&
    row.value.securityHeaders.referrerPolicy === measurement.referrerPolicy && row.value.securityHeaders.csp === measurement.csp;
}

function evidenceRef(row: CaptureRow): string {
  const sequence = row.kind === "tls" ? row.value.connectionSequence : row.value.sequence;
  if (typeof sequence !== "number") invalid();
  return createPublicAuditDeterministicEvidenceRefV2({
    kind: row.kind,
    branch: row.branch as "reject" | "accept_withdraw",
    phase: row.phase as "before_consent" | "rejected" | "accepted" | "withdrawn",
    checkpoint: row.checkpoint as "initial" | "after_action" | "after_reload",
    sequence,
  });
}

function publicPhase(phase: string): string {
  return phase === "after_withdrawal" ? "withdrawn" : phase;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("public_audit_published_evidence_projector_v2_invalid");
}

import { createHash } from "node:crypto";
import {
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditDeterministicMeasurementsV1,
  type PublicAuditCaptureBranchV2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCapturePhaseV2,
  type PublicAuditDeterministicEvidenceV1,
  type PublicAuditDeterministicMeasurementsV1,
  type PublicAuditMeasurementControlV1,
  type PublicAuditMeasurementPhaseV1,
  type PublicAuditMeasurementCauseV1,
  type PublicAuditNavigationEventsV1,
  parsePublicAuditNavigationEventsV1,
  parseTransportHttpHomepageEvidenceV2,
  parseTransportHstsPolicyEvidenceV2,
} from "@desarrolloseguro/core";
import { isSameRegistrableSite } from "./registrable-site.js";
import { wwwAliasOf } from "./www-alias.js";

const MEASUREMENT_VERSION = "public-audit-deterministic-measurements-v1" as const;
const OBSERVATION_VERSION = "public-audit-deterministic-observation-v1" as const;
const CONTROLS: readonly PublicAuditMeasurementControlV1[] = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"];
const PHASES: readonly PublicAuditMeasurementPhaseV1[] = ["before_consent", "rejected", "accepted", "withdrawn"];
const NAMESPACE = "public-audit-measurements-projector-v2";
type BrowserEvidenceKindV2 = "cookie" | "web_storage" | "third_party_request";

export function createPublicAuditDeterministicEvidenceRefV2(input: {
  kind: "dns" | "tls" | "http" | "headers" | BrowserEvidenceKindV2 | "identifier_measurement" | "identifier_transmission";
  branch: PublicAuditCaptureBranchV2;
  phase: PublicAuditMeasurementPhaseV1;
  checkpoint: "initial" | "after_action" | "after_reload";
  sequence: number;
}): string {
  if (!Number.isSafeInteger(input.sequence) || input.sequence < 1) {
    throw new Error("public_audit_deterministic_evidence_identity_invalid");
  }
  const identity = `${input.kind}:${input.branch}:${input.phase}:${input.checkpoint}:${input.sequence}`;
  return deterministicUuid(identity);
}

export type PublicAuditMeasurementsProjectorContextV2 = {
  startedAt: string;
  completedAt: string;
  facts: unknown;
  navigationEvents: unknown;
  /**
   * Hechos `transport_http_homepage` ya medidos por la sonda de transporte (tarea 2 del hallazgo B). Ausente o vacío:
   * las mediciones no cambian. No forman parte de la captura de navegación.
   */
  transportHttpHomepage?: readonly unknown[];
};

/** Projects validated capture facts into the strict Core measurement DTO without observing anything. */
export function projectPublicAuditDeterministicMeasurementsV2(
  contextInput: PublicAuditMeasurementsProjectorContextV2,
): PublicAuditDeterministicMeasurementsV1 {
  try {
    const facts = parsePublicAuditCaptureDeterministicFactsV2(contextInput.facts);
    const navigationEvents = parsePublicAuditNavigationEventsV1(contextInput.navigationEvents, {
      requestedHostname: facts.requestedHostname,
      startedAt: contextInput.startedAt,
      completedAt: contextInput.completedAt,
    });
    const context = { ...contextInput, facts, navigationEvents };
    const transportRows = (contextInput.transportHttpHomepage ?? []).map((row) =>
      isTransportHstsPolicyRow(row) ? parseTransportHstsPolicyEvidenceV2(row) : parseTransportHttpHomepageEvidenceV2(row));
    const evidence = [...projectEvidence(facts, navigationEvents), ...transportRows];
    const observations = CONTROLS.flatMap((controlId) => PHASES.map((phase) => {
      const refs = evidence.filter((row) => row.kind === evidenceKind(controlId) && row.phase === phase)
        .map((row) => row.evidenceRef);
      const required = requiredCoverage(phase);
      const complete = required.every(({ branch, checkpoint }) => {
        const phaseFacts = findPhase(facts, branch, phase);
        const checkpointFact = phaseFacts?.checkpoints.find((row) => row.checkpoint === checkpoint);
        return checkpointFact?.status === "complete" && phaseFacts?.sources[sourceFor(controlId)] === "complete" &&
          hasCheckpointEvidence(facts.requestedHostname, phaseFacts, evidence, controlId, branch, phase, checkpoint);
      });
      const observationTime = complete
        ? latestEvidenceTime(evidence.filter((row) => refs.includes(row.evidenceRef)))
        : latestRequiredCheckpointTime(facts, phase);
      return {
        policyVersion: OBSERVATION_VERSION,
        observationRef: deterministicUuid(`${controlId}:${phase}:observation`),
        controlId,
        phase,
        status: complete ? "observed" as const : "unknown" as const,
        outcome: complete ? "observed" as const : "inconclusive" as const,
        causeCode: complete ? null : causeFor(facts, phase, controlId),
        observedAt: observationTime,
        evidenceRefs: refs,
      };
    }));
    return parsePublicAuditDeterministicMeasurementsV1({
      policyVersion: MEASUREMENT_VERSION,
      requestId: facts.requestId,
      observations,
      evidence,
    }, context);
  } catch {
    throw new Error("public_audit_deterministic_measurements_projector_v2_invalid");
  }
}

/**
 * DNS y certificado exigen siempre el nombre pedido y además cada destino observado. No dependen de que la sonda HTTP dejara
 * eventos: sin ellos, lo medido del nombre pedido sigue contando. Un subdominio de destino que no es la variante `www`
 * no se mide y no se exige.
 */
function hasCheckpointEvidence(
  requestedHostname: string,
  phaseFacts: NonNullable<ReturnType<typeof findPhase>>,
  evidence: PublicAuditDeterministicEvidenceV1[],
  control: PublicAuditMeasurementControlV1,
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditMeasurementPhaseV1,
  checkpoint: "initial" | "after_action" | "after_reload",
): boolean {
  const rows = evidence.filter((row) => row.kind !== "transport_http_homepage" && row.kind !== "transport_hsts_policy" &&
    row.kind === evidenceKind(control) &&
    row.phase === phase && row.branch === branch && row.checkpoint === checkpoint);
  const alias = wwwAliasOf(requestedHostname);
  const examined = (hostname: string) => hostname === requestedHostname || hostname === alias ||
    !isSameRegistrableSite(requestedHostname, hostname);
  if (control === "DS-DNS-01") {
    const expected = new Set([requestedHostname, ...phaseFacts.events.filter((event) => event.checkpoint === checkpoint)
      .flatMap((event) => [event.hostname, ...(event.redirect?.followed ? [event.redirect.toHostname] : [])])]);
    return [...expected].filter(examined).every((hostname) =>
      rows.some((row) => row.kind === "dns" && row.hostname === hostname));
  }
  if (control === "DS-TLS-01") {
    const expected = new Set([requestedHostname, ...phaseFacts.events
      .filter((event) => event.checkpoint === checkpoint && event.scheme === "https")
      .flatMap((event) => [event.hostname, ...(event.redirect?.followed && event.redirect.toScheme === "https"
        ? [event.redirect.toHostname] : [])])]);
    return [...expected].filter(examined).every((hostname) =>
      rows.some((row) => row.kind === "tls" && row.hostname === hostname));
  }
  return rows.length > 0;
}

function projectEvidence(
  facts: PublicAuditCaptureDeterministicFactsV2,
  navigationEvents: PublicAuditNavigationEventsV1,
): PublicAuditDeterministicEvidenceV1[] {
  const rows: PublicAuditDeterministicEvidenceV1[] = [];
  for (const branch of facts.branches) {
    for (const phaseFacts of branch.phases) {
      const phase = publicPhase(phaseFacts.phase);
      for (const fact of phaseFacts.dnsResolutions) rows.push({
        evidenceRef: createPublicAuditDeterministicEvidenceRefV2({
          kind: "dns", branch: branch.branch, phase, checkpoint: fact.checkpoint, sequence: fact.sequence,
        }),
        kind: "dns", phase, observedAt: fact.observedAt, branch: branch.branch,
        checkpoint: fact.checkpoint, hostname: fact.hostname, status: fact.status,
        aRecordCount: fact.aRecordCount, aaaaRecordCount: fact.aaaaRecordCount,
        addressClass: fact.addressClass, authorization: fact.authorization,
      });
      for (const fact of phaseFacts.tlsConnections) rows.push({
        evidenceRef: createPublicAuditDeterministicEvidenceRefV2({
          kind: "tls", branch: branch.branch, phase, checkpoint: fact.checkpoint, sequence: fact.connectionSequence,
        }),
        kind: "tls", phase, observedAt: fact.observedAt, branch: branch.branch,
        checkpoint: fact.checkpoint, hostname: fact.hostname, protocol: fact.protocol,
        certificate: fact.certificate, hostnameMatch: fact.hostnameMatch,
        ...(fact.tls10Accepted !== undefined ? { tls10Accepted: fact.tls10Accepted } : {}),
        ...(fact.tls11Accepted !== undefined ? { tls11Accepted: fact.tls11Accepted } : {}),
      });
      rows.push(...browserEvidenceRows(branch.branch, phaseFacts));
      for (const fact of phaseFacts.events) {
        if (!fact.isMainDocument || fact.documentSequence === null) continue;
        const nav = navigationEvents.documentNavigations.find((event) => event.branch === branch.branch &&
          event.phase === phaseFacts.phase && event.checkpoint === fact.checkpoint &&
          event.sequence === fact.sequence && event.toHostname === fact.hostname && event.toScheme === fact.scheme);
        const requested = navigationEvents.requestedNavigations.find((event) => event.branch === branch.branch &&
          event.phase === phaseFacts.phase && event.checkpoint === fact.checkpoint);
        const source = phaseFacts.events.find((candidate) => candidate.isMainDocument &&
          candidate.documentSequence === fact.documentSequence && candidate.sequence < fact.sequence &&
          candidate.redirect?.followed && candidate.redirect.toHostname === fact.hostname &&
          candidate.redirect.toScheme === fact.scheme && candidate.outcome === "completed" &&
          candidate.statusCode !== null && [301, 302, 303, 307, 308].includes(candidate.statusCode));
        let transition: "initial" | "http_redirect" | "redirect_destination" | "document_navigation" | null = null;
        let redirectSourceSequence: number | null = null;
        let toHostname: string | null = null;
        let toScheme: "http" | "https" | null = null;
        let initiator: "script" | "unknown" | null = null;
        if (fact.redirect !== null) {
          transition = "http_redirect";
          toHostname = fact.redirect.toHostname;
          toScheme = fact.redirect.toScheme;
        } else if (source) {
          transition = "redirect_destination";
          redirectSourceSequence = source.sequence;
        } else if (nav) {
          transition = "document_navigation";
          toHostname = nav.toHostname;
          toScheme = nav.toScheme;
          initiator = nav.initiatorType === "script" ? "script" : "unknown";
        } else if (phaseFacts.phase === "before_consent" && fact.hostname === facts.requestedHostname && requested) {
          transition = "initial";
        }
        if (transition) rows.push({
          evidenceRef: createPublicAuditDeterministicEvidenceRefV2({
            kind: "http", branch: branch.branch, phase, checkpoint: fact.checkpoint, sequence: fact.sequence,
          }),
          kind: "http", phase, observedAt: fact.observedAt, branch: branch.branch,
          checkpoint: fact.checkpoint, hostname: fact.hostname, documentSequence: fact.documentSequence,
          requestSequence: fact.sequence, scheme: fact.scheme, resourceType: fact.resourceType,
          responseOutcome: fact.outcome, statusCode: fact.statusCode, transition,
          redirectSourceSequence, toHostname, toScheme, initiator,
        });
        if (fact.scheme === "https" && fact.securityHeaders !== null && fact.statusCode !== null) rows.push({
          evidenceRef: createPublicAuditDeterministicEvidenceRefV2({
            kind: "headers", branch: branch.branch, phase, checkpoint: fact.checkpoint, sequence: fact.sequence,
          }),
          kind: "headers", phase, observedAt: fact.observedAt, branch: branch.branch,
          checkpoint: fact.checkpoint, hostname: fact.hostname, requestSequence: fact.sequence,
          statusCode: fact.statusCode, ...fact.securityHeaders,
        });
      }
    }
  }
  return rows;
}

function requiredCoverage(phase: PublicAuditMeasurementPhaseV1): Array<{
  branch: PublicAuditCaptureBranchV2; checkpoint: "initial" | "after_action" | "after_reload";
}> {
  if (phase === "before_consent") return [
    { branch: "reject", checkpoint: "initial" },
    { branch: "accept_withdraw", checkpoint: "initial" },
  ];
  if (phase === "rejected") return [{ branch: "reject", checkpoint: "after_action" }];
  return [
    { branch: "accept_withdraw", checkpoint: "after_action" },
    { branch: "accept_withdraw", checkpoint: "after_reload" },
  ];
}

function findPhase(facts: PublicAuditCaptureDeterministicFactsV2, branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditMeasurementPhaseV1) {
  return facts.branches.find((row) => row.branch === branch)?.phases.find((row) => publicPhase(row.phase) === phase);
}

function latestRequiredCheckpointTime(facts: PublicAuditCaptureDeterministicFactsV2,
  phase: PublicAuditMeasurementPhaseV1): string | null {
  const times = requiredCoverage(phase).map(({ branch, checkpoint }) =>
    findPhase(facts, branch, phase)?.checkpoints.find((row) => row.checkpoint === checkpoint)?.observedAt ?? null);
  const availableTimes = times.filter((time): time is string => time !== null);
  return availableTimes.length !== times.length ? null : availableTimes.sort(compareUtcInstants).at(-1) ?? null;
}

function causeFor(facts: PublicAuditCaptureDeterministicFactsV2, phase: PublicAuditMeasurementPhaseV1,
  control: PublicAuditMeasurementControlV1): PublicAuditMeasurementCauseV1 {
  const source = sourceFor(control);
  for (const { branch, checkpoint } of requiredCoverage(phase)) {
    const phaseFacts = findPhase(facts, branch, phase);
    const checkpointCause = phaseFacts?.checkpoints.find((row) => row.checkpoint === checkpoint)?.causeCode;
    if (checkpointCause) return checkpointCause;
    const cause = phaseFacts?.causes[source];
    if (cause) return cause;
  }
  return "required_evidence_missing";
}

function sourceFor(control: PublicAuditMeasurementControlV1): "network" | "dns" | "tls" | "headers" {
  if (control === "DS-DNS-01") return "dns";
  if (control === "DS-TLS-01") return "tls";
  if (control === "DS-HTTP-01") return "network";
  return "headers";
}

function evidenceKind(control: PublicAuditMeasurementControlV1): PublicAuditDeterministicEvidenceV1["kind"] {
  if (control === "DS-DNS-01") return "dns";
  if (control === "DS-TLS-01") return "tls";
  if (control === "DS-HTTP-01") return "http";
  return "headers";
}

function publicPhase(phase: PublicAuditCapturePhaseV2): PublicAuditMeasurementPhaseV1 {
  return phase === "after_withdrawal" ? "withdrawn" : phase;
}

function latestEvidenceTime(rows: PublicAuditDeterministicEvidenceV1[]): string | null {
  return rows.map(({ observedAt }) => observedAt).sort(compareUtcInstants).at(-1) ?? null;
}

/** Los hechos de transporte llegan en una misma lista; el kind decide qué parser los valida. */
function isTransportHstsPolicyRow(row: unknown): boolean {
  return typeof row === "object" && row !== null && (row as { kind?: unknown }).kind === "transport_hsts_policy";
}

function compareUtcInstants(left: string, right: string): number {
  return Date.parse(left) - Date.parse(right);
}

function deterministicUuid(identity: string): string {
  const bytes = createHash("sha256").update(`${NAMESPACE}:${identity}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Browser state exists only in the phases that admit it, each at its own checkpoint: `before_consent`/`initial` and
 * `rejected`/`after_action`. The position of each row in its list is its identity, so identical third-party requests
 * stay distinct events. Any list in another phase fails.
 */
function browserEvidenceRows(
  branch: PublicAuditCaptureBranchV2,
  phaseFacts: PublicAuditCaptureDeterministicFactsV2["branches"][number]["phases"][number],
): PublicAuditDeterministicEvidenceV1[] {
  const hasBrowserRows = phaseFacts.cookies.length + phaseFacts.webStorage.length + phaseFacts.thirdPartyRequests.length > 0;
  if (phaseFacts.phase !== "before_consent" && phaseFacts.phase !== "rejected") {
    if (hasBrowserRows) throw new Error("public_audit_browser_evidence_outside_browser_phases");
    return [];
  }
  // La carga inicial se captura en las dos ramas (rechazo y aceptar/retirar), con el mismo estado del navegador: se publica
  // una sola vez, la de la rama de rechazo, que además es la única con fase «rejected». Si no, cada cookie, clave y
  // petición saldría duplicada en el informe (18 cookies donde hay 9).
  if (phaseFacts.phase === "before_consent" && branch !== "reject") return [];
  const base = phaseFacts.phase === "before_consent"
    ? { phase: "before_consent" as const, branch, checkpoint: "initial" as const }
    : { phase: "rejected" as const, branch, checkpoint: "after_action" as const };
  return [
    ...phaseFacts.cookies.map((fact, index) => ({
      evidenceRef: createPublicAuditDeterministicEvidenceRefV2({ kind: "cookie", ...base, sequence: index + 1 }),
      kind: "cookie" as const, ...base, observedAt: fact.observedAt, hostname: fact.domain,
      name: fact.name, secure: fact.secure, httpOnly: fact.httpOnly, sameSite: fact.sameSite,
      session: fact.session, setBy: fact.setBy, firstParty: fact.firstParty, recognition: fact.recognition,
    })),
    ...phaseFacts.webStorage.map((fact, index) => ({
      evidenceRef: createPublicAuditDeterministicEvidenceRefV2({ kind: "web_storage", ...base, sequence: index + 1 }),
      kind: "web_storage" as const, ...base, observedAt: fact.observedAt, hostname: fact.hostname,
      storageKind: fact.storageKind, keyName: fact.keyName, recognition: fact.recognition,
    })),
    ...phaseFacts.thirdPartyRequests.map((fact, index) => ({
      evidenceRef: createPublicAuditDeterministicEvidenceRefV2({ kind: "third_party_request", ...base, sequence: index + 1 }),
      kind: "third_party_request" as const, ...base, observedAt: fact.observedAt, hostname: fact.hostname,
      resourceType: fact.resourceType, statusCode: fact.statusCode, outcome: fact.outcome,
      hasIdentifierParam: fact.hasIdentifierParam, recognition: fact.recognition,
      ...(fact.documentedEndpoint !== undefined ? { documentedEndpoint: fact.documentedEndpoint } : {}),
      ...(fact.attemptedCategories !== undefined ? { attemptedCategories: fact.attemptedCategories } : {}),
    })),
  ];
}

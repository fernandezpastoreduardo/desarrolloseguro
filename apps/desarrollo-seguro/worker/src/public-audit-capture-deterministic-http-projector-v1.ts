import type {
  PublicAuditCaptureControlV1,
  PublicAuditCaptureHttpEvidenceV1,
  PublicAuditCaptureNetworkFactV1,
  PublicAuditCapturePhaseFactsV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

type RedirectCheckV1 = { inconsistentDocuments: Set<number>; crossedDocuments: Set<number> };

function allEvents(phases: PublicAuditCapturePhaseFactsV1[]): PublicAuditCaptureNetworkFactV1[] {
  return phases.flatMap((phase) => phase.events).filter((event) => event.isMainDocument);
}

function validateGlobalRedirectContinuity(events: PublicAuditCaptureNetworkFactV1[]): RedirectCheckV1 {
  const documents = new Map<number, PublicAuditCaptureNetworkFactV1[]>();
  for (const event of events) {
    const sequence = event.documentSequence;
    if (sequence === null) continue;
    const rows = documents.get(sequence) ?? [];
    rows.push(event);
    documents.set(sequence, rows);
  }
  const inconsistentDocuments = new Set<number>();
  const crossedDocuments = new Set<number>();
  for (const [documentSequence, rows] of documents) {
    rows.sort((a, b) => a.sequence - b.sequence);
    for (let index = 0; index < rows.length; index += 1) {
      const event = rows[index]!;
      const redirect = event.redirect;
      const next = rows[index + 1];
      if (!redirect) {
        if (next) inconsistentDocuments.add(documentSequence);
        continue;
      }
      if (!redirect.followed) {
        if (next) inconsistentDocuments.add(documentSequence);
        continue;
      }
      if (!next) {
        if (event.responsePhase !== null && event.responsePhase !== event.phaseAtStart) crossedDocuments.add(documentSequence);
        else inconsistentDocuments.add(documentSequence);
        continue;
      }
      if (next.hostname !== redirect.toHostname || next.scheme !== redirect.toScheme) {
        inconsistentDocuments.add(documentSequence);
        continue;
      }
      if (event.responsePhase !== next.phaseAtStart) crossedDocuments.add(documentSequence);
    }
  }
  return { inconsistentDocuments, crossedDocuments };
}

function buildDocuments(phase: PublicAuditCapturePhaseFactsV1, allMainEvents: PublicAuditCaptureNetworkFactV1[]): PublicAuditCaptureHttpEvidenceV1 {
  const localRows = phase.events.filter((event) => event.isMainDocument);
  const localGroups = new Map<number, PublicAuditCaptureNetworkFactV1[]>();
  const allGroups = new Map<number, PublicAuditCaptureNetworkFactV1[]>();
  for (const event of localRows) {
    const sequence = event.documentSequence!;
    const rows = localGroups.get(sequence) ?? [];
    rows.push(event);
    localGroups.set(sequence, rows);
  }
  for (const event of allMainEvents) {
    const sequence = event.documentSequence!;
    const rows = allGroups.get(sequence) ?? [];
    rows.push(event);
    allGroups.set(sequence, rows);
  }
  const documents = [...localGroups.entries()].sort(([a], [b]) => a - b).map(([documentSequence, rows]) => {
    rows.sort((a, b) => a.sequence - b.sequence);
    const globalRows = allGroups.get(documentSequence) ?? rows;
    globalRows.sort((a, b) => a.sequence - b.sequence);
    const final = globalRows.at(-1)!;
    return {
      documentSequence,
      responses: rows.map((event) => ({
        requestSequence: event.sequence,
        hostname: event.hostname,
        scheme: event.scheme,
        outcome: event.outcome,
        statusCode: event.statusCode,
        redirect: event.redirect === null ? null : {
          ...event.redirect,
          statusCode: event.statusCode!,
        },
      })),
      finalHostname: final.statusCode === null ? null : final.hostname,
      finalScheme: final.statusCode === null ? null : final.scheme,
    };
  });
  return { documents };
}

export function projectPublicAuditCaptureHttpV1(
  phase: PublicAuditCapturePhaseFactsV1,
  phases: PublicAuditCapturePhaseFactsV1[],
  requestedHostname: string,
): PublicAuditCaptureControlV1 {
  const evidence = buildDocuments(phase, allEvents(phases));
  if (phase.sources.network === "incomplete") {
    return { controlId: "DS-HTTP-01", status: "unknown", evidence, causeCode: phase.causes.network, missingFields: [] };
  }
  if (phase.phase === "before_consent") {
    for (const branch of ["reject", "accept_withdraw"] as const) {
      const initialDocuments = phase.events
        .filter((event) => event.branch === branch && event.checkpoint === "initial" && event.isMainDocument)
        .sort((a, b) => a.sequence - b.sequence);
      const firstInitialDocument = initialDocuments[0];
      if (!firstInitialDocument) {
        return {
          controlId: "DS-HTTP-01",
          status: "unknown",
          evidence,
          causeCode: "required_evidence_missing",
          missingFields: [`events[branch=${branch},hostname=${requestedHostname},checkpoint=initial].isMainDocument`],
        };
      }
      if (firstInitialDocument.hostname !== requestedHostname) {
        return {
          controlId: "DS-HTTP-01",
          status: "unknown",
          evidence,
          causeCode: "required_evidence_missing",
          missingFields: [`events[sequence=${firstInitialDocument.sequence}].hostname`],
        };
      }
      const initialDocumentSequences = new Set(initialDocuments.map((event) => event.documentSequence));
      if (initialDocumentSequences.size !== 1) {
        const secondNavigation = initialDocuments.find((event) => event.documentSequence !== firstInitialDocument.documentSequence)!;
        return {
          controlId: "DS-HTTP-01",
          status: "unknown",
          evidence,
          causeCode: "required_evidence_missing",
          missingFields: [`events[sequence=${secondNavigation.sequence}].documentSequence`],
        };
      }
    }
  }
  if (phase.events.some((event) => event.responsePhase !== null && event.responsePhase !== event.phaseAtStart)) {
    return { controlId: "DS-HTTP-01", status: "unknown", evidence, causeCode: "capture_observation_incomplete", missingFields: [] };
  }
  const events = phase.events.filter((event) => event.isMainDocument);
  const documentSequences = new Set(events.flatMap((event) => event.documentSequence === null ? [] : [event.documentSequence]));
  const redirectCheck = validateGlobalRedirectContinuity(allEvents(phases));
  if ([...documentSequences].some((sequence) => redirectCheck.inconsistentDocuments.has(sequence))) {
    return { controlId: "DS-HTTP-01", status: "failed", evidence: { documents: [] }, causeCode: "observer_result_invalid", missingFields: [] };
  }
  if ([...documentSequences].some((sequence) => redirectCheck.crossedDocuments.has(sequence))) {
    return { controlId: "DS-HTTP-01", status: "unknown", evidence, causeCode: "capture_observation_incomplete", missingFields: [] };
  }
  const missing = events.filter((event) => event.statusCode === null || event.responsePhase !== phase.phase)
    .map((event) => `events[sequence=${event.sequence}].statusCode`);
  if (missing.length > 0) {
    return {
      controlId: "DS-HTTP-01",
      status: "unknown",
      evidence,
      causeCode: "required_evidence_missing",
      missingFields: missing.sort((left, right) => left.localeCompare(right, "en")),
    };
  }
  return { controlId: "DS-HTTP-01", status: "observed", evidence, causeCode: null, missingFields: [] };
}

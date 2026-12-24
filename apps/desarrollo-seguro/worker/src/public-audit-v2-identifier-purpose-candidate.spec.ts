import type { Request, Response } from "playwright";
import { describe, expect, it, vi } from "vitest";

import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { buildCookielessIdentifier, type RepeatProofOutcome, type StoredProofOutcome } from "./public-audit-v2-cookieless-result.js";
import { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { PublicAuditV2CookielessDiagnostic } from "./public-audit-v2-cookieless-diagnostics.js";
import { storedProofFromReload } from "./public-audit-v2-cookieless-stored-proof.js";
import {
  createIdentifierFingerprinter,
  fingerprintStoredValues,
  repeatedIdentifierFingerprints,
  type IdentifierFingerprinter,
} from "./public-audit-v2-identifier-fingerprints.js";
import { evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 } from "./public-audit-tracker-identifier-before-choice-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierCandidateFindingsV2 } from "./public-audit-tracker-identifier-candidate-before-choice-findings-v2.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

vi.mock("./public-audit-v2-identifier-purpose-rules-table.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-identifier-purpose-rules-table.js")>()),
  IDENTIFIER_PURPOSE_RULES: (await import("./public-audit-v2-identifier-rules-test-fixture.js")).TEST_IDENTIFIER_PURPOSE_RULES,
}));

/*
 * Integración de la finalidad no exenta (spec: public-audit-v2-cookieless-identifier-tracking.md): petición real (simulada)
 * → registro de carga con el clasificador → pruebas «almacenado» y «repetido» → filas publicadas → regla candidata.
 * Sin navegador: las peticiones y respuestas son objetos mínimos. Los valores se comprueban solo como ausentes de la salida.
 */

const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
const AT = "2026-12-18T10:00:00.000Z";
const VALUE = "ds-visitor-12345";
const GA_URL = (value: string) => `https://www.google-analytics.com/g/collect?cid=${value}`;
const HOTJAR_URL = (value: string) => `https://static.hotjar.com/c/hotjar-1.gif?uid=${value}`;

const entryFor = (hostname: string): PublicAuditV2BrowserThirdPartyRequest => ({
  hostname,
  resourceType: "image",
  statusCode: 200,
  outcome: "completed",
  hasIdentifierParam: true,
});

type Load = { recorder: CookielessLoadRecorder; entries: PublicAuditV2BrowserThirdPartyRequest[]; diagnostics: PublicAuditV2CookielessDiagnostic[] };

/** Registra una carga con las URLs indicadas; cada petición responde 200 real. */
function recordLoad(fingerprinter: IdentifierFingerprinter, urls: Array<{ url: string; hostname: string }>): Load {
  const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
  const recorder = new CookielessLoadRecorder({
    catalog: CATALOG,
    fingerprinter,
    emit: (stage, causeCode) => diagnostics.push({ type: "public_audit_v2_cookieless_identifier", stage, causeCode }),
  });
  const entries = urls.map(({ url, hostname }) => {
    const entry = entryFor(hostname);
    recorder.recordTrackedRequest({ url: () => url } as unknown as Request, entry);
    recorder.recordTrackedResponse({ status: () => 200, headers: () => ({}) } as unknown as Response, entry);
    return entry;
  });
  return { recorder, entries, diagnostics };
}

const ids = () => {
  let next = 0;
  return () => `123e4567-e89b-42d3-a456-${String((next += 1)).padStart(12, "0")}`;
};

/** Filas publicadas de `before_consent` que produce la medición (C3b-1) a partir de las pruebas. */
function publishedRows(stored: StoredProofOutcome, repeat: RepeatProofOutcome): PublicAuditPublishedEvidenceV1[] {
  const identifier = buildCookielessIdentifier(stored, repeat);
  const rows: PublicAuditPublishedEvidenceV1[] = [
    { evidenceRef: "m-1", type: "identifier_measurement", phase: "before_consent", observedAt: AT, status: identifier.status, completedProofs: identifier.completedProofs } as PublicAuditPublishedEvidenceV1,
  ];
  for (const provider of identifier.providers) {
    rows.push({
      evidenceRef: `t-${provider.providerId}`,
      type: "identifier_transmission",
      phase: "before_consent",
      observedAt: AT,
      providerId: provider.providerId,
      proof: provider.proof,
    } as PublicAuditPublishedEvidenceV1);
  }
  return rows;
}

const NO_REPEAT: RepeatProofOutcome = { status: "completed", providerIds: [], fingerprintsByProvider: {} };
const NO_STORED: StoredProofOutcome = { status: "completed", providerIds: [], fingerprintsByProvider: {} };

describe("finalidad no exenta en la medición y en la regla candidata", () => {
  it("a stored Google Analytics cid is non_exempt: the proof counts and the accredited finding is produced, with no candidate", () => {
    const fingerprinter = createIdentifierFingerprinter();
    const snapshot = fingerprintStoredValues([VALUE], fingerprinter);
    const reload = recordLoad(fingerprinter, [{ url: GA_URL(VALUE), hostname: "www.google-analytics.com" }]);
    const stored = storedProofFromReload(snapshot, reload.recorder.fingerprintsByProvider(reload.entries));
    const rows = publishedRows(stored, NO_REPEAT);

    expect(rows.find((row) => row.type === "identifier_transmission")).toMatchObject({ providerId: "google-analytics", proof: "stored" });
    const accredited = evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2(rows, ids());
    expect(accredited.findings).toEqual([expect.objectContaining({ findingCode: "tracking_identifier_before_choice", status: "accredited", certainty: "confirmed" })]);
    expect(accredited.findings[0]!.evidenceRefs).toEqual(["t-google-analytics", "m-1"]);
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(rows, ids()).findings).toEqual([]);
  });

  it("a repeated Google Analytics cid (same first and reload, absent from a clean context) is candidate repeated", () => {
    const fingerprinter = createIdentifierFingerprinter();
    const first = recordLoad(fingerprinter, [{ url: GA_URL(VALUE), hostname: "www.google-analytics.com" }]);
    const second = recordLoad(fingerprinter, [{ url: GA_URL(VALUE), hostname: "www.google-analytics.com" }]);
    const clean = recordLoad(fingerprinter, [{ url: GA_URL("ds-other-clean-99"), hostname: "www.google-analytics.com" }]);
    const repeatedFingerprints = repeatedIdentifierFingerprints(
      [...first.recorder.fingerprintsByProvider(first.entries).values()].flat(),
      [...second.recorder.fingerprintsByProvider(second.entries).values()].flat(),
      [...clean.recorder.fingerprintsByProvider(clean.entries).values()].flat(),
    );
    expect(repeatedFingerprints).toHaveLength(1);
    const repeat: RepeatProofOutcome = {
      status: "completed",
      providerIds: ["google-analytics"],
      fingerprintsByProvider: { "google-analytics": repeatedFingerprints },
    };
    const candidate = evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(publishedRows(NO_STORED, repeat), ids());
    expect(candidate.findings).toEqual([expect.objectContaining({ findingCode: "tracking_identifier_candidate_repeated" })]);
  });

  it("a Hotjar uid is undetermined: no provider is measured, no candidate, and only a valueless diagnostic is emitted", () => {
    const fingerprinter = createIdentifierFingerprinter();
    const snapshot = fingerprintStoredValues([VALUE], fingerprinter);
    const reload = recordLoad(fingerprinter, [{ url: HOTJAR_URL(VALUE), hostname: "static.hotjar.com" }]);
    const stored = storedProofFromReload(snapshot, reload.recorder.fingerprintsByProvider(reload.entries));
    const rows = publishedRows(stored, NO_REPEAT);

    expect(stored).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
    expect(rows).toEqual([expect.objectContaining({ type: "identifier_measurement", status: "measured" })]);
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(rows, ids())).toEqual({ findings: [], factGroups: [] });
    expect(reload.diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "request_fingerprint", causeCode: "purpose_undetermined" }]);
    expect(JSON.stringify(reload.diagnostics)).not.toContain(VALUE);
  });

  it("a Google Analytics request with a non-listed parameter does not produce a candidate", () => {
    const fingerprinter = createIdentifierFingerprinter();
    const snapshot = fingerprintStoredValues([VALUE], fingerprinter);
    const reload = recordLoad(fingerprinter, [{ url: `https://www.google-analytics.com/g/collect?uid=${VALUE}`, hostname: "www.google-analytics.com" }]);
    const stored = storedProofFromReload(snapshot, reload.recorder.fingerprintsByProvider(reload.entries));
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(publishedRows(stored, NO_REPEAT), ids()).findings).toEqual([]);
  });

  it("a mixed request counts only its non_exempt parameter; the undetermined one is measured but not counted", () => {
    const fingerprinter = createIdentifierFingerprinter();
    const other = "ds-other-value-777";
    const snapshot = fingerprintStoredValues([other], fingerprinter);
    const reload = recordLoad(fingerprinter, [{ url: `https://www.google-analytics.com/g/collect?cid=${VALUE}&uid=${other}`, hostname: "www.google-analytics.com" }]);
    const byProvider = reload.recorder.fingerprintsByProvider(reload.entries);
    expect(byProvider.get("google-analytics")).toEqual([fingerprinter.fingerprint(VALUE)]);
    const stored = storedProofFromReload(snapshot, byProvider);
    expect(stored).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });
});

/**
 * Recorrido del certificado TLS no válido (dictamen 24): sonda → hallazgo técnico → condiciones del tope → fuente de
 * la nota. Orden y evidencia por etapa:
 *   1. captura de red con certificado caducado → agregado → hallazgo `tls_certificate_expired` sin base legal;
 *   2. el literal publicado es el aprobado y el hallazgo no tiene tope: con los hechos actuales no constan las
 *      condiciones de otro host, ruta secundaria ni destino de navegación, así que la lista de elegibles queda vacía;
 *   3. la lista de controles de la nota no activa el tope del hallazgo no elegible, y sí lo activa si la lista lo incluye.
 */
import { describe, expect, it } from "vitest";
import { evaluatePublicAuditTlsCertificateFindingV1, evaluatePublicAuditTlsTechnicalCapV1 } from "@desarrolloseguro/core";
import { resolvePublicAuditFindingCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { buildPublicAuditSingleScoreControls } from "./public-audit-single-score-controls.js";

const T = "2026-12-24T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174130",
  runId: "123e4567-e89b-42d3-a456-426614174131",
  requestId: "123e4567-e89b-42d3-a456-426614174132",
};

function expiredCapture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "expired", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
  };
}

let next = 0;
const createId = () => `123e4567-e89b-42d3-a456-${String(426614174700 + next++).padStart(12, "0")}`;

describe("recorrido TLS caducado: hallazgo, literal y tope (dictamen 24)", () => {
  const aggregate = () => assemblePublicAuditBaselineAggregateV2({
    capture: expiredCapture(), reportId: "123e4567-e89b-42d3-a456-426614174133",
    startedAt: "2026-12-24T10:00:00.000Z", completedAt: "2026-12-24T10:00:10.000Z", createId,
  });

  it("etapa 1-2: publishes the technical finding with the approved literal and no legal basis", () => {
    const { run, report } = aggregate();
    const published = report.findings.find(({ findingCode }) => findingCode === "tls_certificate_expired");
    expect(published).toMatchObject({ classification: "technical", status: "accredited", severity: "grave", legalBasisRefs: [] });
    expect(resolvePublicAuditFindingCopyV1("tls_certificate_expired").title)
      .toBe("El certificado TLS del sitio no es válido para la conexión observada");
    expect(run.deterministicMeasurements.evidence.some((row) => row.kind === "tls")).toBe(true);
  });

  it("etapa 2: the cap gate keeps the expired finding without cap while other host and path are unobservable", () => {
    const { run } = aggregate();
    const finding = evaluatePublicAuditTlsCertificateFindingV1(run, createId());
    expect(finding).not.toBeNull();
    const decision = evaluatePublicAuditTlsTechnicalCapV1(run, finding!);
    expect(decision.applies).toBe(false);
    expect(decision.unmetConditions).toEqual(expect.arrayContaining(["other_host_not_correct", "not_secondary_path_only"]));
  });

  it("etapa 3: the control list ignores the expired finding unless it is listed as eligible", () => {
    const { run, report } = aggregate();
    const published = report.findings.find(({ findingCode }) => findingCode === "tls_certificate_expired");
    const internal = evaluatePublicAuditTlsCertificateFindingV1(run, published!.findingId);
    expect(internal).not.toBeNull();
    const decision = evaluatePublicAuditTlsTechnicalCapV1(run, internal!);
    const eligible = decision.applies ? [published!.findingId] : [];
    expect(eligible).toEqual([]);
    const caps = (tlsCapEligibleFindingIds: string[]) => buildPublicAuditSingleScoreControls({
      essentialObservation: "complete", factGroups: [], rubricGroups: [], findings: report.findings,
      measured: { P1: false, P2: false, P3: false, P4: false, L1: false, L2: false, L3: false },
      afterRejectObserved: false, nonExemptCookiesBeforeChoice: null, tlsCapEligibleFindingIds,
      noticeVisualEvidencePerLoad: false, concordantRejections: 0, clarity: { status: "not_applicable", deduction: 0 }, 
      substituteLoads: ["not_exercised", "not_exercised"], substituteCountedInL2: false, rejectBehindConfigure: false, substituteExclusionExplained: false, substituteExclusionScope: "unknown",
    }).caps;
    expect(caps(eligible)).toEqual([]);
    expect(caps([published!.findingId]))
      .toEqual([{ reason: "tls_certificate_expired", findingRef: published!.findingId }]);
  });
});

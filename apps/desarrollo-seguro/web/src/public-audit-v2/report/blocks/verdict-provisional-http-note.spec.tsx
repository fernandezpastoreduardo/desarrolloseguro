import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  calculatePublicAuditRubricV2,
  evaluatePublicAuditHttpsMissingFindingV2,
  parsePublicAuditPublicReportV2,
  parseTransportHttpHomepageEvidenceV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";
import { PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1 } from "@desarrolloseguro/core/public-audit-provisional-http-note-v1";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { VerdictBlock } from "./verdict-block.js";
import { VerdictScoreNotes } from "./verdict-score-notes.js";
import { selectVerdict } from "./verdict-presenter.js";
import { SCORE_V3_COPY } from "../../copy/score-v3-copy.js";
import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

const TRANSPORT_EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174230";
const HTTPS_FINDING_ID = "123e4567-e89b-42d3-a456-426614174231";
const TIMESTAMP = "2026-12-10T12:00:00.000Z";

/**
 * Informe publicado por el parser real (`parsePublicAuditPublicReportV2`), sin mutar nada después de validarlo.
 * Con `statusCode` se añade la fila `transport_http_homepage` y el hallazgo que produce la regla de core (solo si la
 * respuesta es 2xx); con `null` no hay respuesta HTTP medida.
 */
function publishedReport(
  observation: "complete" | "incomplete",
  statusCode: number | null,
): PublishedReport {
  const base = publicAuditReportV2Fixture(observation);
  const transportFact = statusCode === null ? null : parseTransportHttpHomepageEvidenceV2({
    kind: "transport_http_homepage",
    evidenceRef: TRANSPORT_EVIDENCE_REF,
    hostname: base.hostname,
    phase: "before_consent",
    checkpoint: "initial",
    observedAt: TIMESTAMP,
    scheme: "http",
    statusCode,
  });
  const httpsFinding = transportFact === null ? null : evaluatePublicAuditHttpsMissingFindingV2([transportFact], HTTPS_FINDING_ID);
  const evidence = transportFact === null ? base.evidence : [
    ...base.evidence,
    { evidenceRef: TRANSPORT_EVIDENCE_REF, type: "transport_http_homepage", phase: "before_consent", observedAt: TIMESTAMP, hostname: base.hostname, scheme: "http", statusCode },
  ];
  const findings = httpsFinding === null ? base.findings : [...base.findings, httpsFinding];
  const factGroups = httpsFinding === null ? base.factGroups : [...base.factGroups, {
    factGroupRef: "transport-https-missing",
    findingIds: [HTTPS_FINDING_ID],
    evidenceRefs: [TRANSPORT_EVIDENCE_REF],
  }];
  const essentialObservationStatus = observation === "complete" ? "complete" : "incomplete";
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus,
    findings: findings as never,
    factGroups: factGroups.map(({ factGroupRef, findingIds, evidenceRefs }) => ({ factGroupRef, findingIds, evidenceRefs })) as never,
    evidenceRefs: evidence.map(({ evidenceRef }) => evidenceRef),
    sourceRefs: base.sources.map(({ sourceRef }) => sourceRef),
  });
  return parsePublicAuditPublicReportV2({
    ...base,
    // Con un hallazgo acreditado, el resumen del informe es «accredited_findings» (también con observación incompleta).
    ...(httpsFinding === null ? {} : { summaryCode: "accredited_findings" }),
    evidence,
    findings,
    factGroups: factGroups.map((group) => ({ ...group, causalRuleRef: "transport.https-redirect-missing.v1" })),
    rubric,
    rubricVersion: rubric.rubricVersion,
    score: rubric.score === null
      ? { ...base.score, state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps: rubric.severityCaps }
      : { ...base.score, state: "scored", value: rubric.score, reasonCodes: [], severityCaps: rubric.severityCaps },
  });
}

type PublishedReport = PublicAuditPublishedReportV2;

describe("Nota provisional por HTTP sin cifrar en informe incompleto (T1), con el parser real", () => {
  afterEach(cleanup);

  it("aplica: el veredicto muestra el literal aprobado y el modelo excluye la nota de rankings", () => {
    const model = selectVerdict(publishedReport("incomplete", 200));
    expect(model.provisionalHttpNote).toBe(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1);
    expect(model.rankingEligible).toBe(false);
    render(<VerdictScoreNotes model={model} />);
    expect(screen.getByText(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1)).toBeInTheDocument();
  });

  it("dictamen 25: con el aviso no se muestra la cifra en el anillo ni en el título, y el estado se conserva", () => {
    const model = selectVerdict(publishedReport("incomplete", 200));
    expect(model.scoreHidden).toBe(true);
    render(<VerdictBlock model={model} />);
    expect(screen.queryByText(/de 100/)).toBeNull();
    expect(screen.getByRole("heading", { level: 2 }).textContent).not.toMatch(/\d/);
    expect(screen.getByText(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1)).toBeInTheDocument();
  });

  it("sin aviso, la cifra se muestra como antes", () => {
    const model = selectVerdict(publishedReport("complete", 200));
    expect(model.scoreHidden).toBe(false);
  });

  it("no aplica con observación completa, aunque haya HTTP 200", () => {
    const model = selectVerdict(publishedReport("complete", 200));
    expect(model.provisionalHttpNote).toBeNull();
    expect(model.rankingEligible).toBe(true);
  });

  it("no aplica con 204: el hallazgo existe pero no prueba contenido", () => {
    expect(selectVerdict(publishedReport("incomplete", 204)).provisionalHttpNote).toBeNull();
  });

  it("no aplica con 404 ni sin fila HTTP", () => {
    expect(selectVerdict(publishedReport("incomplete", 404)).provisionalHttpNote).toBeNull();
    expect(selectVerdict(publishedReport("incomplete", null)).provisionalHttpNote).toBeNull();
  });
});

/** Textos que solo tienen sentido junto a una cifra (spec de UI 11.3). */
const FIGURE_ONLY_TEXTS = [
  SCORE_V3_COPY.provisionalShort, SCORE_V3_COPY.provisionalSummary, SCORE_V3_COPY.provisionalExtended,
  SCORE_V3_COPY.capSentence39, SCORE_V3_COPY.capSentence50, SCORE_V3_COPY.capFindingLink,
  SCORE_V3_COPY.previousMethodologyText, VERDICT_COPY.capsHeading, VERDICT_COPY.scoreExplanation,
];

function verdictText(report: PublishedReport): string {
  const { container } = render(<VerdictBlock model={selectVerdict(report)} />);
  return container.textContent ?? "";
}

describe("Sin cifra de nota no se explica la nota (spec de UI 11.3)", () => {
  afterEach(cleanup);

  it.each([
    ["V3 sin nota", () => reportWithScoreV3({ score: null })],
    ["V2 sin nota", () => publicAuditReportV2Fixture("incomplete")],
    ["V2 sin nota con límites por severidad y aviso T1", () => publishedReport("incomplete", 200)],
  ])("%s: sin «Provisional», textos de la nota, límite ni explicación", (_name, build) => {
    const text = verdictText(build());
    for (const forbidden of [...FIGURE_ONLY_TEXTS, SCORE_V3_COPY.provisionalLabel + SCORE_V3_COPY.provisionalShort]) {
      expect(text).not.toContain(forbidden);
    }
    expect(screen.queryByText(SCORE_V3_COPY.provisionalLabel, { exact: true })).toBeNull();
    expect(text).toContain(VERDICT_COPY.disclaimer);
  });

  it("cifra oculta por T1: quedan el aviso, «Provisional» y la cobertura (dictamen 25); el resto no", () => {
    const base = publishedReport("incomplete", 200);
    const report = parsePublicAuditPublicReportV2({
      ...base,
      scoreV3: {
        score: 50, unavailableReason: null, appliedCap: 50, coverage: 85, completeness: "partial", provisional: true,
        resolvedChecks: 17, totalChecks: 20, appliedCapFindingRef: HTTPS_FINDING_ID,
      },
    });
    expect(selectVerdict(report).scoreHidden).toBe(true);
    const text = verdictText(report);
    for (const forbidden of FIGURE_ONLY_TEXTS) expect(text).not.toContain(forbidden);
    expect(screen.getByText(SCORE_V3_COPY.provisionalLabel)).toBeInTheDocument();
    expect(text).toContain("17 de 20 comprobaciones resueltas.");
    expect(text).toContain(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1);
  });
});

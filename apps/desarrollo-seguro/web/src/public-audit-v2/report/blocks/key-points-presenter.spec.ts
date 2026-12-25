import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { selectKeyPoints } from "./key-points-presenter.js";

type Report = ReturnType<typeof publicAuditReportV2Fixture>;
type Finding = Report["findings"][number];

const finding = (findingCode: string, severity: Finding["severity"], classification: Finding["classification"], n: number): Finding => ({
  ...publicAuditReportV2Fixture("complete").findings[0]!,
  findingId: `00000000-0000-4000-8000-00000000000${n}`, findingCode, severity, classification, status: "accredited",
}) as Finding;

const withFindings = (findings: Finding[], mode: "complete" | "incomplete" = "complete"): Report =>
  ({ ...publicAuditReportV2Fixture(mode), findings }) as Report;

describe("selectKeyPoints", () => {
  it("groups the missing headers in one point and sorts the most serious first", () => {
    const model = selectKeyPoints(withFindings([
      finding("security_header_hsts_absent", "moderate", "technical", 1),
      finding("security_header_nosniff_absent", "low", "technical", 2),
      finding("tracking_storage_before_choice", "grave", "legal", 3),
    ]));
    expect(model.points.map(({ id }) => id)).toEqual(["00000000-0000-4000-8000-000000000003", "security-headers"]);
    expect(model.points[0]).toMatchObject({ tag: "Hallazgo jurídico", severity: "grave" });
    expect(model.points[1]).toMatchObject({ tag: "Hallazgo técnico", title: "Faltan 2 protecciones de seguridad en la web" });
    expect(model.points[1]!.todo).toMatch(/administre el servidor/u);
  });

  it("shows at most three points and counts the rest", () => {
    const model = selectKeyPoints(withFindings([
      finding("tls_certificate_expired", "grave", "technical", 1),
      finding("https_redirect_missing", "moderate", "technical", 2),
      finding("http_server_error", "moderate", "technical", 3),
      finding("dns_no_public_address", "low", "technical", 4),
      finding("security_header_hsts_absent", "low", "technical", 5),
    ]));
    expect(model.points).toHaveLength(3);
    expect(model.omitted).toBe(2);
  });

  it("with a complete observation but unevaluated parts it does not say there is nothing to fix", () => {
    const base = publicAuditReportV2Fixture("complete");
    const single = (score: object) => ({ ...base, findings: [], score: { ...base.score, ...score } }) as unknown as Report;
    for (const score of [
      { state: "not_evaluable", value: null },
      { state: "scored", value: 90, provisional: true },
      { state: "scored", value: 100, provisional: false, dimensions: { privacy: { status: "scored", score: 100 }, legal: { status: "not_evaluated" } } },
    ]) {
      const { nothing } = selectKeyPoints(single(score));
      expect(nothing).toMatch(/partes sin evaluar/iu);
      expect(nothing).not.toMatch(/Sin hallazgos acreditados/u);
    }
    const done = selectKeyPoints(single({ state: "scored", value: 100, provisional: false, dimensions: { privacy: { status: "scored", score: 100 }, legal: { status: "scored", score: 100 } } }));
    expect(done.nothing).toMatch(/^Sin hallazgos acreditados\./u);
    const zeroWeight = selectKeyPoints(single({ state: "scored", value: 100, provisional: false, dimensions: {
      privacy: { status: "scored", score: 100 }, legal: { status: "scored", score: 100 }, performance: { status: "scored", score: 100 }, security: { status: "scored", score: 100 },
      transparency: { status: "not_evaluated" }, accessibility: { status: "not_evaluated" },
    } }));
    expect(zeroWeight.nothing).toMatch(/^Sin hallazgos acreditados\./u);
  });

  it("never uses sanction words or calls technical facts legal", () => {
    const model = selectKeyPoints(withFindings([finding("tls_certificate_expired", "grave", "technical", 1), finding("security_header_csp_absent", "moderate", "technical", 2)]));
    const text = JSON.stringify(model);
    expect(text).not.toMatch(/infracci|sanci|multa|jurídic/iu);
  });

  it("says so when there is nothing accredited, complete or not", () => {
    expect(selectKeyPoints(withFindings([])).nothing).toMatch(/Sin hallazgos acreditados/u);
    expect(selectKeyPoints(withFindings([], "incomplete")).nothing).toMatch(/partes que no se pudieron comprobar/iu);
  });
});

describe("selectKeyPoints: el texto depende de lo observado sobre el aviso", () => {
  const before = finding("tracking_storage_before_choice", "grave", "legal", 1);
  const withNotice = (consentNotice: object | undefined): Report =>
    ({ ...withFindings([before]), ...(consentNotice === undefined ? {} : { consentNotice }) }) as Report;

  it("sin aviso acreditado no habla de un aviso que no existe", () => {
    const [point] = selectKeyPoints(withNotice({ visible: "no", observedMs: 5000 })).points;
    expect(point!.happens).toBe("Al entrar, la web ya guardaba en tu navegador herramientas de seguimiento (analítica o publicidad) y no mostraba ningún aviso para elegir.");
    expect(point!.todo).toBe("No cargar nada de seguimiento hasta tener el consentimiento, y pedirlo con un aviso que permita aceptar y rechazar.");
  });
  it("con aviso visible conserva el texto con aviso", () => {
    const [point] = selectKeyPoints(withNotice({ visible: "yes", options: [] })).points;
    expect(point!.happens).toMatch(/en el aviso de cookies/u);
  });
  it("sin saber si había aviso no menciona ninguno", () => {
    for (const notice of [undefined, { visible: "undetermined", loadsAgree: false }]) {
      const [point] = selectKeyPoints(withNotice(notice)).points;
      expect(point!.happens).toMatch(/^Al entrar, antes de que hicieras ninguna elección/u);
      expect(`${point!.happens} ${point!.todo}`).not.toMatch(/aviso/u);
    }
  });
  it("tras rechazar dice lo observado: las cookies seguían en el navegador", () => {
    const [point] = selectKeyPoints({ ...withFindings([finding("tracking_storage_persists_after_reject", "grave", "legal", 2)]) } as Report).points;
    expect(point!.happens).toBe("Tras pulsar «Rechazar», las cookies de seguimiento seguían en tu navegador.");
  });

  it("una política de contenido que existe pero no protege no se presenta como no enviada (H2)", () => {
    const base = publicAuditReportV2Fixture("complete");
    const evidenceRef = "00000000-0000-4000-8000-0000000000e1";
    const headers = { evidenceRef, type: "headers", cspPresent: true, cspDirectives: "frame-ancestors", csp: false };
    const csp = { ...finding("security_header_csp_absent", "moderate", "technical", 1), evidenceRefs: [evidenceRef] } as Finding;
    const select = (findings: Finding[]) =>
      selectKeyPoints({ ...base, findings, evidence: [headers] } as unknown as Report).points[0]!.happens;

    const onlyCsp = select([csp]);
    expect(onlyCsp).not.toContain("no envía");
    expect(onlyCsp).toContain("Sí existe una cabecera Content-Security-Policy, pero solo define:");
    expect(onlyCsp).toContain("frame-ancestors");

    const both = select([csp, finding("security_header_nosniff_absent", "low", "technical", 2)]);
    expect(both).toContain("El servidor no envía al navegador: nosniff");
    expect(both).not.toContain("política de contenido (");
    expect(both).toContain("Sí existe una cabecera Content-Security-Policy");
  });
});

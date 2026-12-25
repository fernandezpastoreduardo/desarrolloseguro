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

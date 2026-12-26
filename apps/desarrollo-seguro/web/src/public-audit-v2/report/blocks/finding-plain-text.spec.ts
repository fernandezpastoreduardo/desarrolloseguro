import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { selectApprovedPlainDetail, selectPlainFindingText } from "./finding-plain-text.js";

type Report = ReturnType<typeof publicAuditReportV2Fixture>;
type Finding = Report["findings"][number];

const finding = (findingCode: string, severity: Finding["severity"], classification: Finding["classification"], n: number): Finding => ({
  ...publicAuditReportV2Fixture("complete").findings[0]!,
  findingId: `00000000-0000-4000-8000-00000000000${n}`, findingCode, severity, classification, status: "accredited",
}) as Finding;

const withFindings = (findings: Finding[]): Report => ({ ...publicAuditReportV2Fixture("complete"), findings }) as Report;

const plainOf = (report: Report) => {
  const [first] = report.findings;
  return { plain: selectPlainFindingText(first!, report)!, approved: selectApprovedPlainDetail(first!, report) };
};

describe("frase llana de un hallazgo jurídico: depende de lo observado sobre el aviso", () => {
  const before = finding("tracking_storage_before_choice", "grave", "legal", 1);
  const withNotice = (consentNotice: object | undefined): Report =>
    ({ ...withFindings([before]), ...(consentNotice === undefined ? {} : { consentNotice }) }) as Report;

  it("sin aviso acreditado no habla de un aviso que no existe", () => {
    const point = plainOf(withNotice({ visible: "no", observedMs: 5000 })).plain;
    expect(point!.happens).toBe("Al entrar, la web ya guardaba en el navegador tecnologías de seguimiento, como analítica o publicidad, y no mostró ningún aviso para elegir durante la observación.");
    expect(point!.todo).toBe("No cargar nada de seguimiento hasta tener el consentimiento, y pedirlo con un aviso que permita aceptar y rechazar.");
  });
  it("con aviso visible conserva el texto con aviso", () => {
    const point = plainOf(withNotice({ visible: "yes", options: [] })).plain;
    expect(point!.happens).toMatch(/en el aviso de cookies/u);
  });
  it("sin saber si había aviso no menciona ninguno", () => {
    for (const notice of [undefined, { visible: "undetermined", loadsAgree: false }]) {
      const point = plainOf(withNotice(notice)).plain;
      expect(point!.happens).toBe("Al entrar, antes de que realizaras ninguna elección, se observaron tecnologías de seguimiento en el navegador. El análisis no pudo determinar si había un aviso visible en ese momento.");
    }
  });
  const persisting = (types: readonly ("cookie" | "web_storage")[]) => {
    const found = finding("tracking_storage_persists_after_reject", "grave", "legal", 2);
    const evidence = types.map((type, index) => ({ type, phase: "rejected", evidenceRef: `ev-${index}` }));
    return plainOf({ ...withFindings([{ ...found, evidenceRefs: evidence.map(({ evidenceRef }) => evidenceRef) } as Finding]), evidence } as unknown as Report).plain;
  };
  it("tras rechazar, solo presencia: el literal del dictamen 52 con «cookies» cuando todo lo observado son cookies", () => {
    expect(persisting(["cookie", "cookie"])).toMatchObject({
      title: "Las cookies de seguimiento siguen después de rechazar",
      happens: "Después de seleccionar «Rechazar», se observaron cookies de seguimiento en el navegador. Esta observación no permite determinar por sí sola si se instalaron o transmitieron nuevas cookies después del rechazo.",
    });
  });
  it("si no está probado que sean cookies, dice «tecnologías»", () => {
    for (const types of [["cookie", "web_storage"], ["web_storage"], []] as const) {
      expect(persisting(types)).toMatchObject({
        title: "Las tecnologías de seguimiento siguen después de rechazar",
        happens: "Después de seleccionar «Rechazar», se observaron tecnologías de seguimiento en el navegador. Esta observación no permite determinar por sí sola si se instalaron o transmitieron nuevas tecnologías después del rechazo.",
      });
    }
  });
  it("solo conserva el «Qué hacer» de los dos literales del dictamen 43 §12", () => {
    expect(plainOf(withNotice({ visible: "yes", options: [] })).approved?.todo).toMatch(/^Configurar el aviso/u);
    expect(plainOf(withNotice({ visible: "no", observedMs: 5000 })).approved).toBeUndefined();
    expect(plainOf(withFindings([finding("tls_certificate_expired", "grave", "technical", 1)])).approved).toBeUndefined();
  });
});

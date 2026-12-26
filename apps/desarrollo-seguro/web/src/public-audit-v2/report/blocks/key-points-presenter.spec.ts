import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { KEY_POINTS_COPY } from "../../copy/key-points-copy.js";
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
    expect(point!.happens).toBe("Al entrar, la web ya guardaba en el navegador tecnologías de seguimiento, como analítica o publicidad, y no mostró ningún aviso para elegir durante la observación.");
    expect(point!.todo).toBe("No cargar nada de seguimiento hasta tener el consentimiento, y pedirlo con un aviso que permita aceptar y rechazar.");
  });
  it("con aviso visible conserva el texto con aviso", () => {
    const [point] = selectKeyPoints(withNotice({ visible: "yes", options: [] })).points;
    expect(point!.happens).toMatch(/en el aviso de cookies/u);
  });
  it("sin saber si había aviso no menciona ninguno", () => {
    for (const notice of [undefined, { visible: "undetermined", loadsAgree: false }]) {
      const [point] = selectKeyPoints(withNotice(notice)).points;
      expect(point!.happens).toBe("Al entrar, antes de que realizaras ninguna elección, se observaron tecnologías de seguimiento en el navegador. El análisis no pudo determinar si había un aviso visible en ese momento.");
    }
  });
  const persisting = (types: readonly ("cookie" | "web_storage")[]) => {
    const found = finding("tracking_storage_persists_after_reject", "grave", "legal", 2);
    const evidence = types.map((type, index) => ({ type, phase: "rejected", evidenceRef: `ev-${index}` }));
    return selectKeyPoints({ ...withFindings([{ ...found, evidenceRefs: evidence.map(({ evidenceRef }) => evidenceRef) } as Finding]), evidence } as unknown as Report).points[0]!;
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
  it("dictamen 52: entradilla, HSTS, certificado no verificable y DNS", () => {
    const base = finding("security_header_hsts_absent", "grave", "technical", 1);
    const happens = (code: string) => selectKeyPoints(withFindings([{ ...base, findingCode: code } as Finding])).points[0]!.happens;
    expect(KEY_POINTS_COPY.intro).toBe("Lo primero que conviene mirar, según el orden de la metodología.");
    expect(happens("security_header_hsts_absent")).toContain("HSTS (indica al navegador que use la conexión cifrada mientras la política sea válida)");
    expect(happens("tls_certificate_not_verifiable")).toBe("El certificado no pudo validarse con una entidad de confianza reconocida.");
    expect(happens("dns_no_public_address")).toBe("El nombre de la web apunta, en esta observación, a direcciones no accesibles desde Internet.");
  });
});

describe("selectKeyPoints: Transparencia arriba", () => {
  const withNotice = (notice: object, findings: Finding[] = []): Report => ({
    ...withFindings(findings), consentNotice: { options: ["accept", "configure", "pay"], ...notice },
  }) as unknown as Report;

  it("sube el pago para rechazar y los socios declarados sin convertirlos en hallazgo", () => {
    const model = selectKeyPoints(withNotice({ declaredPartners: 889 }, [finding("security_header_hsts_absent", "low", "technical", 1)]));
    expect(model.notes.map(({ id }) => id)).toEqual(["paid-reject", "partners"]);
    expect(model.notes[1]!.text).toContain("889 socios");
    expect(model.points).toHaveLength(1);
    expect(model.omitted).toBe(0);
    expect(JSON.stringify(model.notes)).not.toMatch(/incumpl|infracci/iu);
  });

  it("no sube nada con rechazo disponible y pocos socios", () => {
    expect(selectKeyPoints(withNotice({ options: ["accept", "reject", "pay"], declaredPartners: 250 })).notes).toEqual([]);
    expect(selectKeyPoints(withFindings([])).notes).toEqual([]);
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

  it("con la cabecera presente que no protege, ni el título dice que falta ni la acción que se añade (H2)", () => {
    const base = publicAuditReportV2Fixture("complete");
    const evidenceRef = "00000000-0000-4000-8000-0000000000e1";
    const headers = { evidenceRef, type: "headers", cspPresent: true, cspDirectives: "frame-ancestors", csp: false };
    const csp = { ...finding("security_header_csp_absent", "moderate", "technical", 1), evidenceRefs: [evidenceRef] } as Finding;
    const select = (findings: Finding[]) =>
      selectKeyPoints({ ...base, findings, evidence: [headers] } as unknown as Report).points[0]!;

    const only = select([csp]);
    expect(only.title).toBe("Una protección de seguridad de la web no es suficiente");
    expect(only.todo).not.toContain("añade");

    const mixed = select([csp, finding("security_header_nosniff_absent", "low", "technical", 2)]);
    expect(mixed.title).toBe("Hay 2 protecciones de seguridad que revisar en la web");
    expect(mixed.todo).toContain("añade las que faltan y corrige las que no bastan");

    const absent = select([finding("security_header_nosniff_absent", "low", "technical", 2)]);
    expect(absent.title).toBe("Falta una protección de seguridad en la web");
    expect(absent.todo).toContain("las añade");
  });
});

describe("identificador enviado después de rechazar", () => {
  const sentAfterReject = (row: object = {}, extra: object = {}) => {
    const found = finding("tracking_identifier_after_reject", "grave", "legal", 3);
    const evidence = [{ type: "identifier_transmission", phase: "rejected", evidenceRef: "ev-0", providerId: "google-analytics", ...row }];
    return selectKeyPoints({ ...withFindings([{ ...found, evidenceRefs: ["ev-0"] } as Finding]), evidence, ...extra } as unknown as Report).points[0]!;
  };
  const named = { beforeChoiceConnections: { version: 1, loads: [{ rows: [{ providerId: "google-analytics", provider: "Google Analytics" }], stored: [] }] } };

  it("petición completada: se acreditó la transmisión y a quién", () => {
    expect(sentAfterReject({}, named)).toMatchObject({
      title: "Se sigue enviando un identificador después de rechazar",
      happens: "Después de seleccionar «Rechazar», se acreditó la transmisión a Google Analytics de un identificador ya guardado en el navegador.",
    });
  });

  it("envío bloqueado: dice que intentó transmitirlo", () => {
    expect(sentAfterReject({ attempted: true }, named)).toMatchObject({
      title: "La web intenta seguir enviando un identificador después de rechazar",
      happens: "Después de seleccionar «Rechazar», la página intentó transmitir a Google Analytics un identificador ya guardado en el navegador. El análisis bloqueó el envío antes de su entrega.",
    });
  });

  it("sin nombre de proveedor publicado no lo inventa", () => {
    expect(sentAfterReject().happens).toContain("a un proveedor de seguimiento ");
  });
});

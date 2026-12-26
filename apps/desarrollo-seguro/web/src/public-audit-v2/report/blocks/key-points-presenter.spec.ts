import { describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { KEY_POINTS_COPY } from "../../copy/key-points-copy.js";
import { TRANSPARENCY_COPY, TRANSPARENCY_SIGNAL_TEXTS } from "../../copy/transparency-copy.js";
import { selectPlainFindingText } from "./finding-plain-text.js";
import { selectKeyPoints } from "./key-points-presenter.js";

type Report = ReturnType<typeof publicAuditReportV2Fixture>;
type Finding = Report["findings"][number];

const finding = (findingCode: string, severity: Finding["severity"], classification: Finding["classification"], n: number): Finding => ({
  ...publicAuditReportV2Fixture("complete").findings[0]!,
  findingId: `00000000-0000-4000-8000-00000000000${n}`, findingCode, severity, classification, status: "accredited",
}) as Finding;
const legal = (n: number) => finding("tracking_storage_before_choice", "grave", "legal", n);
const technical = (n: number) => finding("tls_certificate_expired", "grave", "technical", n);

/** Informe sin peticiones ni mediciones propias de la fixture: cada caso añade solo lo suyo. */
const withFindings = (findings: Finding[], extra: object = {}, mode: "complete" | "incomplete" = "complete"): Report =>
  ({ ...publicAuditReportV2Fixture(mode), findings, evidence: [], consentStage: undefined, ...extra }) as unknown as Report;

const request = (n: number, providerId: string | null, outcome = "completed") => ({
  evidenceRef: `00000000-0000-4000-8000-0000000000${10 + n}`, phase: "before_consent", type: "third_party_request",
  hostname: `h${n}.example`, outcome,
  recognition: providerId === null ? null : { origin: "curated", providerId, category: "analytics" },
});
const pay = { consentNotice: { options: ["accept", "configure", "pay"], declaredPartners: 889 } };
const lcp = (lcpMs: number, status = "measured") => ({ performanceMeasurements: [{ profile: "mobile", status, metrics: { lcpMs } }] });
const ids = (report: Report) => selectKeyPoints(report).points.map(({ id }) => id);

describe("selectKeyPoints: tope y orden (RD-2)", () => {
  const busy = { ...pay, evidence: [request(1, "google-analytics")], ...lcp(6000) };

  it.each([
    [0, ["paid-reject", "third-party-requests", "partners", "00000000-0000-4000-8000-000000000009"]],
    [2, ["paid-reject", "third-party-requests"]],
    [3, ["paid-reject"]],
    [5, []],
  ])("con %i jurídicos deja los demás hechos hasta un total de cuatro", (count, expected) => {
    const legals = Array.from({ length: count }, (_, index) => legal(index + 1));
    expect(ids(withFindings([...legals, technical(9)], busy))).toEqual(expected);
  });

  it("la velocidad entra al final y solo si ya se valora «Mala»", () => {
    expect(selectKeyPoints(withFindings([], lcp(6240))).points[0]!.sentences)
      .toEqual(["En un móvil de prueba, lo principal de la página tardó 6,2 segundos en verse."]);
    expect(ids(withFindings([], lcp(3000)))).toEqual([]);
    expect(ids(withFindings([], lcp(9000, "not_measured_failed")))).toEqual([]);
  });

  it("agrupa las cabeceras en un punto, ordena por gravedad y no enseña siglas ni «Qué hacer»", () => {
    const model = selectKeyPoints(withFindings([
      finding("security_header_hsts_absent", "moderate", "technical", 1),
      finding("security_header_nosniff_absent", "low", "technical", 2),
      technical(3),
    ]));
    expect(model.points.map(({ title }) => title)).toEqual([
      "El certificado de la conexión cifrada está caducado", "Faltan 2 protecciones de seguridad en la web",
    ]);
    expect(model.points.every(({ tag, sentences }) => tag === "Hallazgo técnico" && sentences.length === 0)).toBe(true);
    expect(JSON.stringify(model)).not.toMatch(/HSTS|nosniff|infracci|sanci|multa|jurídic|administre/iu);
  });

  it("una cabecera presente que no protege no «falta» (H2)", () => {
    const evidenceRef = "00000000-0000-4000-8000-0000000000e1";
    const headers = { evidenceRef, type: "headers", cspPresent: true, cspDirectives: "frame-ancestors", csp: false };
    const csp = { ...finding("security_header_csp_absent", "moderate", "technical", 1), evidenceRefs: [evidenceRef] } as Finding;
    const title = (findings: Finding[]) => selectKeyPoints(withFindings(findings, { evidence: [headers] })).points[0]!.title;
    expect(title([csp])).toBe("Una protección de seguridad de la web no es suficiente");
    expect(title([csp, finding("security_header_nosniff_absent", "low", "technical", 2)]))
      .toBe("Hay 2 protecciones de seguridad que revisar en la web");
    expect(title([finding("security_header_nosniff_absent", "low", "technical", 2)])).toBe("Falta una protección de seguridad en la web");
  });

  it("cuenta los técnicos que no caben solo cuando salió alguno", () => {
    const five = [technical(1), finding("https_redirect_missing", "moderate", "technical", 2),
      finding("http_server_error", "moderate", "technical", 3), finding("dns_no_public_address", "low", "technical", 4),
      finding("security_header_hsts_absent", "low", "technical", 5)];
    expect(selectKeyPoints(withFindings(five))).toMatchObject({ omitted: 1 });
    expect(selectKeyPoints(withFindings([legal(1), legal(2), legal(3), legal(4), technical(9)])).omitted).toBe(0);
  });
});

describe("selectKeyPoints: hechos sin hallazgo", () => {
  it("peticiones a terceros: recuento, proveedores de catálogo y orden observado", () => {
    const report = withFindings([], {
      evidence: [request(1, "google-analytics"), request(2, null), request(3, null, "failed")],
      consentNotice: { options: ["accept", "reject"], trackingOrder: "no_tracking_cookies" },
    });
    expect(selectKeyPoints(report).points[0]!.sentences).toEqual([
      "Antes de elegir, el navegador de prueba intentó hacer 3 peticiones a terceros.",
      "Identificamos el proveedor de 1: Google Analytics (analítica). Del resto no indicamos proveedor ni finalidad.",
      "No vimos cookies de seguimiento al entrar.",
    ]);
  });

  it("sin proveedor de catálogo no identifica ni habla del resto", () => {
    expect(selectKeyPoints(withFindings([], { evidence: [request(1, null)] })).points[0]!.sentences)
      .toEqual(["Antes de elegir, el navegador de prueba hizo 1 petición a terceros."]);
  });

  it("pago para rechazar (dictamen 53) y socios declarados desde 251, sin lenguaje de incumplimiento", () => {
    const points = selectKeyPoints(withFindings([], pay)).points;
    expect(points.map(({ title }) => title)).toEqual([KEY_POINTS_COPY.paidRejectTitle, KEY_POINTS_COPY.partnersTitle]);
    expect(points[0]!.sentences).toEqual([TRANSPARENCY_SIGNAL_TEXTS["TR-B4"]]);
    expect(points[1]!.sentences).toEqual([TRANSPARENCY_COPY.partnerStatement(889)]);
    expect(JSON.stringify(points)).not.toMatch(/incumpl|infracci/iu);
    expect(ids(withFindings([], { consentNotice: { options: ["accept", "reject", "pay"], declaredPartners: 250 } }))).toEqual([]);
  });

  it("botón sustituto de «Rechazar»: se dice salvo que ya lo diga la nota bajo la cifra o un hallazgo", () => {
    const choice = { consentChoice: { choice: "necessary_only", buttonLabel: "Solo necesarias", trackingObserved: true } };
    expect(ids(withFindings([], choice))).toEqual(["substitute-reject"]);
    expect(selectKeyPoints(withFindings([], choice), true).points).toEqual([]);
    expect(ids(withFindings([finding("tracking_storage_persists_after_reject", "grave", "legal", 1)], choice))).toEqual([]);
  });

  it("sin aviso exigible repite el párrafo de la etapa de consentimiento", () => {
    const stage = { consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" } };
    expect(selectKeyPoints(withFindings([], stage)).points[0]!.sentences[0])
      .toMatch(/^Durante las dos cargas independientes realizadas no se han identificado tecnologías sujetas/u);
  });
});

describe("selectKeyPoints: sin hallazgos acreditados", () => {
  it("lo dice, completo o no, aunque haya otros hechos", () => {
    expect(selectKeyPoints(withFindings([])).nothing).toMatch(/^Sin hallazgos acreditados\./u);
    expect(selectKeyPoints(withFindings([], pay)).nothing).toMatch(/^Sin hallazgos acreditados\./u);
    expect(selectKeyPoints(withFindings([], {}, "incomplete")).nothing).toMatch(/partes que no se pudieron comprobar/iu);
    expect(selectKeyPoints(withFindings([legal(1)])).nothing).toBeNull();
  });

  it("con partes sin evaluar no dice que no haya nada que corregir", () => {
    const base = publicAuditReportV2Fixture("complete");
    const single = (score: object) => withFindings([], { score: { ...base.score, ...score } });
    for (const score of [
      { state: "not_evaluable", value: null },
      { state: "scored", value: 90, provisional: true },
      { state: "scored", value: 100, provisional: false, dimensions: { privacy: { status: "scored", score: 100 }, legal: { status: "not_evaluated" } } },
    ]) {
      expect(selectKeyPoints(single(score)).nothing).toMatch(/partes sin evaluar/iu);
    }
    expect(selectKeyPoints(single({ state: "scored", value: 100, provisional: false, dimensions: {
      privacy: { status: "scored", score: 100 }, transparency: { status: "not_evaluated" }, accessibility: { status: "not_evaluated" },
    } })).nothing).toMatch(/^Sin hallazgos acreditados\./u);
  });
});

describe("identificador enviado después de rechazar", () => {
  const sentAfterReject = (row: object = {}, extra: object = {}) => {
    const found = finding("tracking_identifier_after_reject", "grave", "legal", 3);
    const evidence = [{ type: "identifier_transmission", phase: "rejected", evidenceRef: "ev-0", providerId: "google-analytics", ...row }];
    // Es un hallazgo jurídico: su frase llana la usa la tarjeta de arriba, no «Lo más importante».
    const cited = { ...found, evidenceRefs: ["ev-0"] } as Finding;
    return selectPlainFindingText(cited, { ...withFindings([cited]), evidence, ...extra } as unknown as Report)!;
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

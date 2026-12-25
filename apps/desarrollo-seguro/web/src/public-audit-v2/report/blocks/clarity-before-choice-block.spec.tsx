/** Bloque «Tratamiento previo a la elección» (dictamen 49, control P5). */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicAuditReport } from "../report-block.js";
import { REPORT_BLOCKS, renderReportBlocks } from "../report-block-registry.js";
import { ClarityBeforeChoiceBlock, selectClarityBeforeChoice } from "./clarity-before-choice-block.js";

const literal = (data: string) => "Antes de cualquier interacción con la web o con su aviso de consentimiento, la página "
  + `intentó enviar a Microsoft Clarity ${data}. El análisis bloqueó el envío antes de que llegara al destinatario. Este `
  + "hecho no acredita que Microsoft recibiera esos datos.";
const UNREADABLE = "Antes de cualquier interacción, la página intentó enviar una petición a Microsoft Clarity. El análisis "
  + "bloqueó el envío y no pudo determinar su contenido. Este hecho no acredita que Microsoft recibiera datos.";
const ATTEMPT = literal("la URL y el título de la página, datos del navegador y del dispositivo, contenido o estructura "
  + "de la página e identificadores de usuario y sesión");
const RESERVE = "Antes de cualquier interacción con la web o con su aviso de consentimiento, se observó una comunicación con "
  + "Microsoft Clarity. La información disponible no permite determinar todavía qué datos se transmitieron ni si existía "
  + "una base jurídica suficiente para esa comunicación.";

const row = {
  type: "third_party_request", phase: "before_consent", outcome: "blocked", documentedEndpoint: "clarity_collect",
  recognition: null,
};
const report = (status: string, extra: Record<string, unknown> = {}) => ({
  policyVersion: "public-audit-published-report-v2", evidence: [row], coverage: {},
  score: { methodology: "Metodología V4", controls: [{ controlId: "P5", status, deduction: status === "failed" ? 50 : 0 }] },
  ...extra,
}) as unknown as PublicAuditReport;

function text(input: PublicAuditReport): string {
  const model = selectClarityBeforeChoice(input);
  return model === null ? "" : render(<ClarityBeforeChoiceBlock model={model} />).container.textContent ?? "";
}

describe("Clarity antes de elegir en el informe", () => {
  afterEach(cleanup);

  it("con P5 fallado: literal del intento y preceptos potencialmente aplicables, sin sanción ni cuantías", () => {
    const load = { requestObserved: true,
      categories: ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"] };
    const shown = text(report("failed", { clarityBeforeChoice: { version: 1, loads: [load, load] } }));
    expect(shown).toContain("Tratamiento previo a la elección");
    expect(shown).toContain(ATTEMPT);
    expect(shown).toContain("Preceptos potencialmente aplicables: art. 22.2 LSSI; arts. 5.1.a, b y c y 6 RGPD");
    expect(shown).toContain("AEPD");
    expect(shown).not.toMatch(/sanci|multa|€|euros|se envió/iu);
    expect(shown).not.toContain(RESERVE);
  });

  const completedRow = { ...row, outcome: "completed", documentedEndpoint: undefined,
    recognition: { providerId: "microsoft-clarity" } };
  const loads = (categories: readonly string[] | null) =>
    ({ clarityBeforeChoice: { version: 1, loads: [{ requestObserved: true, categories }] } });

  it.each([
    ["solo una carga, con todos los datos", report("not_evaluated", { evidence: [], ...loads(
      ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"]) }), ATTEMPT],
    ["faltan categorías", report("not_evaluated", loads(["page_url", "browser_device", "user_session_ids"])),
      literal("la URL de la página, datos del navegador y del dispositivo e identificadores de usuario y sesión")],
    ["cuerpo ilegible", report("not_evaluated", loads([])), UNREADABLE],
    ["intento en la carga principal sin cargas limpias", report("not_evaluated"),
      UNREADABLE],
    ["las categorías solo en la fila observada", report("not_evaluated", {
      evidence: [{ ...row, attemptedCategories: ["page_title"] }] }), literal("el título de la página")],
  ])("sin resta, un intento nunca se describe como comunicación observada: %s", (_case, input, expected) => {
    const shown = text(input);
    expect(shown).toContain(expected);
    expect(shown).not.toContain("se observó una comunicación");
    expect(shown).not.toContain("Preceptos potencialmente aplicables");
  });

  it.each([
    ["petición completada", report("not_evaluated", { evidence: [completedRow] })],
    ["petición completada en una carga", report("not_evaluated", { evidence: [completedRow], ...loads(null) })],
  ])("sin intento, literal de reserva: %s", (_case, input) => {
    const shown = text(input);
    expect(shown).toContain(RESERVE);
    expect(shown).not.toContain("intento de transmisión");
  });

  it.each([
    ["P5 no aplica", report("not_applicable", { evidence: [] })],
    ["observación fallida sin Clarity", report("not_evaluated", { evidence: [] })],
    ["informe sin P5", report("failed", { score: { methodology: "Metodología V3", controls: [] } })],
  ])("no se pinta con %s", (_case, input) => {
    expect(selectClarityBeforeChoice(input)).toBeNull();
  });

  it("está en el registro y la sección del navegador no repite el texto en un informe con P5", () => {
    const completed = { ...row, evidenceRef: "a", hostname: "k.clarity.ms", resourceType: "xhr", statusCode: 200,
      outcome: "completed", hasIdentifierParam: false, observedAt: "2026-12-25T10:00:00.000Z",
      recognition: { origin: "curated", providerId: "microsoft-clarity", category: "heatmap" } };
    const input = report("not_evaluated", { evidence: [completed] });
    const blocks = renderReportBlocks(input, REPORT_BLOCKS.filter(({ id }) =>
      id === "browser-state" || id === "clarity-before-choice"));
    const shown = render(<>{blocks}</>).container.textContent ?? "";
    expect(shown.split(RESERVE)).toHaveLength(2);
  });
});

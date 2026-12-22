/**
 * Integración del detector de controles (NA2b y NA2c) con la etapa «no aplica» (NA1): de la lista de nodos de cada carga al
 * motivo final. Sin navegador: los nodos son sintéticos y representan lo que captura el llamador.
 */
import { describe, expect, it } from "vitest";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import type { PublicAuditV2RejectControlMeasure, PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import { cleanLoad, withLoads } from "./public-audit-v2-consent-stage-fixtures.js";
import type { ConsentStageLoadInput } from "./public-audit-v2-consent-stage-types.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";

const VIEWPORT: PublicAuditV2Viewport = { width: 1350, height: 940 };
const VISIBLE: PublicAuditV2RejectControlMeasure = {
  box: { x: 900, y: 600, width: 160, height: 44 },
  opacity: 1,
  visibility: "visible",
  centerCovered: false,
};
const HIDDEN: PublicAuditV2RejectControlMeasure = { ...VISIBLE, visibility: "hidden" };

const text = (value: string): PublicAuditV2ConsentControlNode => ({ role: "text", text: value });
const button = (value: string, extra: Partial<PublicAuditV2ConsentControlNode> = {}): PublicAuditV2ConsentControlNode => ({
  role: "button",
  text: value,
  ...extra,
});
const inPanel = (value: string, extra: Partial<PublicAuditV2ConsentControlNode> = {}) => button(value, { ...extra, consentContainer: true });

/** Lectura de una carga: el detector clasifica sus nodos y el resultado entra como D8 en la carga. */
function loadFrom(nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>, overrides: Partial<ConsentStageLoadInput> = {}): ConsentStageLoadInput {
  const analysis = analyzePublicAuditV2ConsentControls(nodes, VIEWPORT);
  return cleanLoad({
    consentControls: analysis.classes,
    contextlessConsentControls: analysis.contextlessConsentControls,
    ...overrides,
  });
}

/** Dos cargas concordantes con los mismos nodos. */
const twice = (nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>) => withLoads(loadFrom(nodes), loadFrom(nodes));

describe("detector de controles → etapa «no aplica» (NA2b y NA2c, integración)", () => {
  it("aviso informativo de grumphya.com con cookies técnicas: no aplica", () => {
    const notice = [text("Utilizamos cookies técnicas."), { role: "link" as const, text: "Política de cookies" }, inPanel("Entendido")];
    expect(decideConsentStage(twice(notice))).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("«Rechazar» de una oferta comercial, sin contexto de cookies, no concluye «no aplica»", () => {
    const offer = [text("¿Quieres recibir nuestras ofertas?"), button("Rechazar"), button("Aceptar")];
    expect(decideConsentStage(twice(offer))).toEqual({
      status: "indeterminate",
      motive: "consent_control_without_context",
      detail: null,
    });
  });

  it("el mismo «Rechazar» con un gestor de consentimiento identificado sí es control: applicable", () => {
    const cmp = [text("Usamos cookies para mejorar tu experiencia."), inPanel("Rechazar todo"), inPanel("Aceptar cookies")];
    expect(decideConsentStage(twice(cmp))).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
  });

  it("panel de preferencias con categorías desactivadas y «Guardar preferencias» con contexto: applicable", () => {
    const panel = [text("Preferencias de cookies"), inPanel("Guardar preferencias", { saveCategoryState: "all_off" })];
    expect(decideConsentStage(twice(panel))).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
  });

  it("«Guardar preferencias» de un formulario ajeno a las cookies no es control ni cuenta como sin contexto", () => {
    const form = [text("Configura tus notificaciones."), button("Guardar preferencias", { saveCategoryState: "non_cookie" })];
    expect(decideConsentStage(twice(form))).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("«Aceptar» de un reproductor más un aviso informativo: no concluyente, nunca no aplica", () => {
    const page = [text("Vídeo incrustado"), button("Aceptar"), inPanel("Entendido")];
    expect(decideConsentStage(twice(page)).status).toBe("indeterminate");
    expect(decideConsentStage(twice(page))).toEqual({
      status: "indeterminate",
      motive: "consent_control_without_context",
      detail: null,
    });
  });

  it("un control con contexto de la primera carga gana sobre el sin contexto de la segunda", () => {
    const withPanel = [inPanel("Rechazar")];
    const withoutPanel = [button("Rechazar")];
    expect(decideConsentStage(withLoads(loadFrom(withPanel), loadFrom(withoutPanel)))).toEqual({
      status: "applicable",
      motive: "consent_control_located",
      detail: null,
    });
  });

  it("un control oculto no cuenta ni como con contexto ni como sin contexto", () => {
    const hidden = [inPanel("Rechazar", { measure: HIDDEN }), button("Rechazar", { measure: HIDDEN })];
    expect(decideConsentStage(twice(hidden))).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
  });

  it("un control visible sin contexto sí cuenta como sin contexto", () => {
    const visible = [button("Rechazar", { measure: VISIBLE })];
    expect(decideConsentStage(twice(visible)).motive).toBe("consent_control_without_context");
  });

  it("cookies no exentas dan el flujo normal aunque el único control sea «Rechazar» sin contexto", () => {
    const nodes = [button("Rechazar")];
    const analysis = analyzePublicAuditV2ConsentControls(nodes, VIEWPORT);
    const load = cleanLoad({
      contextlessConsentControls: analysis.contextlessConsentControls,
      nonExempt: { total: 1, byCategory: { analytics: 1, advertising: 0, heatmap: 0, social: 0 } },
    });
    expect(decideConsentStage(withLoads(load, load))).toEqual({
      status: "applicable",
      motive: "unexempt_cookies_normal_flow",
      detail: null,
    });
  });

  it("cargas discordantes siguen dando loads_discordant antes del detector", () => {
    const first = loadFrom([inPanel("Rechazar")]);
    const second = loadFrom([inPanel("Rechazar")], { nonExempt: { total: 2, byCategory: { analytics: 2, advertising: 0, heatmap: 0, social: 0 } } });
    expect(decideConsentStage(withLoads(first, second))).toEqual({ status: "indeterminate", motive: "loads_discordant", detail: null });
  });
});

import { describe, expect, it } from "vitest";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { detectPublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES,
} from "./public-audit-v2-consent-control-vocabulary.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import type { PublicAuditV2RejectControlMeasure, PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import { cleanLoad, grumphyaInput, withLoads } from "./public-audit-v2-consent-stage-fixtures.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";

const VIEWPORT: PublicAuditV2Viewport = { width: 1350, height: 940 };
const VISIBLE: PublicAuditV2RejectControlMeasure = {
  box: { x: 900, y: 600, width: 160, height: 44 },
  opacity: 1,
  visibility: "visible",
  centerCovered: false,
};

const text = (value: string): PublicAuditV2ConsentControlNode => ({ role: "text", text: value });
const button = (value: string, extra: Partial<PublicAuditV2ConsentControlNode> = {}): PublicAuditV2ConsentControlNode => ({
  role: "button",
  text: value,
  ...extra,
});
const link = (value: string): PublicAuditV2ConsentControlNode => ({ role: "link", text: value });
/** Control dentro de un contenedor de consentimiento (contexto del llamador). */
const inPanel = (value: string): PublicAuditV2ConsentControlNode => button(value, { consentContainer: true });

/** Aviso informativo estilo grumphya.com: texto, enlace a la política y «Entendido». Sin controles de consentimiento. */
const informativeNotice: PublicAuditV2ConsentControlNode[] = [
  text("Utilizamos cookies técnicas para que el sitio funcione correctamente."),
  link("Política de cookies"),
  button("Entendido"),
];

describe("detectPublicAuditV2ConsentControls: avisos sin control de consentimiento", () => {
  it("aviso informativo con «Entendido» produce solo la clase informational (fixture grumphya.com)", () => {
    expect(detectPublicAuditV2ConsentControls(informativeNotice, VIEWPORT)).toEqual(["informational"]);
  });

  it.each(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES.map((name) => [name]))("«%s» es informational", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["informational"]);
  });

  it.each(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES.map((name) => [name]))("«%s» es dismiss", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["dismiss"]);
  });

  it.each(PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES.map((name) => [name]))("«%s» es ambiguous, nunca un control aceptado", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["ambiguous"]);
  });

  it("textos fuera del vocabulario no producen clase (Got it, Close, Continue browsing)", () => {
    for (const name of ["Got it", "Close", "Continue browsing"]) {
      expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual([]);
    }
  });

  it("una lista sin nodos no produce clases", () => {
    expect(detectPublicAuditV2ConsentControls([])).toEqual([]);
  });

  it("un texto con la palabra aceptar fuera de un control no cuenta", () => {
    expect(detectPublicAuditV2ConsentControls([text("Aceptar"), text("Rechazar")])).toEqual([]);
  });

  it("un enlace a la política de cookies no es control de configurar", () => {
    expect(detectPublicAuditV2ConsentControls([link("Política de cookies")], VIEWPORT)).toEqual([]);
  });
});

describe("detectPublicAuditV2ConsentControls: clases por vocabulario cerrado", () => {
  it.each(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES.map((name) => [name]))("«%s» es aceptar con contexto de consentimiento", (name) => {
    expect(detectPublicAuditV2ConsentControls([inPanel(name)], VIEWPORT)).toEqual(["accept"]);
  });

  it.each(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES.map((name) => [name]))("«%s» sin contexto de consentimiento no cuenta", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual([]);
  });

  it.each(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES.map((name) => [name]))("«%s» es configurar con contexto de consentimiento", (name) => {
    expect(detectPublicAuditV2ConsentControls([inPanel(name)], VIEWPORT)).toEqual(["configure"]);
  });

  it.each(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map((name) => [name]))("«%s» es un control de rechazar", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["reject"]);
  });

  it.each(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES.map((name) => [name]))("«%s» con categorías seleccionadas es save_preferences", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name, { saveCategoryState: "some_on" })], VIEWPORT)).toEqual(["save_preferences"]);
  });

  it("ignora mayúsculas y espacios sobrantes del nombre accesible", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("  ACEPTAR TODAS  ")], VIEWPORT)).toEqual(["accept"]);
  });

  it("el enlace también cuenta como control (rol link) con contexto de consentimiento", () => {
    expect(detectPublicAuditV2ConsentControls([link("Configurar cookies")], VIEWPORT)).toEqual([]);
    expect(detectPublicAuditV2ConsentControls([{ role: "link", text: "Configurar cookies", consentContainer: true }], VIEWPORT)).toEqual([
      "configure",
    ]);
    expect(detectPublicAuditV2ConsentControls([{ role: "link", text: "Aceptar", consentContainer: true }], VIEWPORT)).toEqual(["accept"]);
  });

  it("«Aceptar» de un reproductor o de otro contexto sin contexto de consentimiento no cuenta", () => {
    expect(detectPublicAuditV2ConsentControls([button("Aceptar")], VIEWPORT)).toEqual([]);
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { consentContainer: false })], VIEWPORT)).toEqual([]);
  });

  it("un identificador DOM de rechazo cuenta aunque el texto no sea reconocible", () => {
    for (const domId of PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS) {
      expect(detectPublicAuditV2ConsentControls([button("Hmm", { domId })], VIEWPORT)).toEqual(["reject"]);
    }
  });

  it("un rol distinto de button o link nunca es control", () => {
    expect(detectPublicAuditV2ConsentControls([{ role: "heading", text: "Aceptar" }], VIEWPORT)).toEqual([]);
  });
});

describe("configurar exige contexto de consentimiento (dictamen #13, 2.b)", () => {
  it("«Ajustes» de un reproductor sin contexto no cuenta", () => {
    expect(detectPublicAuditV2ConsentControls([button("Ajustes")], VIEWPORT)).toEqual([]);
  });

  it("«Ajustes» con contexto de consentimiento sí cuenta como configurar", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("Ajustes")], VIEWPORT)).toEqual(["configure"]);
  });

  it("contexto explícito falso o nulo no cuenta como configurar", () => {
    for (const consentContainer of [false, null, undefined]) {
      expect(detectPublicAuditV2ConsentControls([button("Settings", { consentContainer })], VIEWPORT)).toEqual([]);
    }
  });

  it("el contexto no convierte en control un texto de otro vocabulario", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("Entendido")], VIEWPORT)).toEqual(["informational"]);
  });
});

describe("guardar preferencias por estado de categorías (dictamen #13, 2.c)", () => {
  const SAVE = "Guardar preferencias";

  it("todas las categorías opcionales desactivadas: save_preferences (confirmación potencial de rechazo)", () => {
    expect(detectPublicAuditV2ConsentControls([button(SAVE, { saveCategoryState: "all_off" })], VIEWPORT)).toEqual(["save_preferences"]);
  });

  it("algunas o todas seleccionadas expresamente: save_preferences", () => {
    for (const saveCategoryState of ["some_on", "all_on"] as const) {
      expect(detectPublicAuditV2ConsentControls([button(SAVE, { saveCategoryState })], VIEWPORT)).toEqual(["save_preferences"]);
    }
  });

  it("categorías activadas por defecto o estado desconocido: ambiguous", () => {
    expect(detectPublicAuditV2ConsentControls([button(SAVE, { saveCategoryState: "defaults_on_or_unknown" })], VIEWPORT)).toEqual([
      "ambiguous",
    ]);
    expect(detectPublicAuditV2ConsentControls([button(SAVE)], VIEWPORT)).toEqual(["ambiguous"]);
    expect(detectPublicAuditV2ConsentControls([button(SAVE, { saveCategoryState: null })], VIEWPORT)).toEqual(["ambiguous"]);
  });

  it("preferencias ajenas a las cookies no son control", () => {
    expect(detectPublicAuditV2ConsentControls([button(SAVE, { saveCategoryState: "non_cookie" })], VIEWPORT)).toEqual([]);
  });
});

describe("detectPublicAuditV2ConsentControls: orden, visibilidad y forma de la salida", () => {
  it("devuelve una clase por control en orden DOM, aunque se mezclen clases", () => {
    const nodes = [inPanel("Configurar"), text("Texto"), button("Rechazar"), inPanel("Aceptar"), button("Entendido")];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["configure", "reject", "accept", "informational"]);
  });

  it("cuenta un control por cada mecanismo con el mismo nombre", () => {
    const nodes = [inPanel("Aceptar"), button("Aceptar", { mechanismKey: "b", consentContainer: true })];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["accept", "accept"]);
  });

  it("un control medido como oculto no cuenta", () => {
    const hidden = { ...VISIBLE, visibility: "hidden" };
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { measure: hidden, consentContainer: true })], VIEWPORT)).toEqual([]);
  });

  it("un control medido como visible sí cuenta", () => {
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { measure: VISIBLE, consentContainer: true })], VIEWPORT)).toEqual(["accept"]);
  });

  it("sin viewport, un control con medición no cuenta (fail-closed)", () => {
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { measure: VISIBLE, consentContainer: true })], null)).toEqual([]);
  });

  it("la salida está congelada", () => {
    expect(Object.isFrozen(detectPublicAuditV2ConsentControls([inPanel("Aceptar")], VIEWPORT))).toBe(true);
  });
});

describe("vocabularios disjuntos y frontera de clases", () => {
  const normalized = (names: ReadonlyArray<string>) => names.map(normalizePublicAuditV2ControlName);
  const allLists = {
    accept: normalized(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES),
    configure: normalized(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES),
    reject: normalized(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES),
    save: normalized(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES),
    ambiguous: normalized(PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES),
    informational: normalized(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES),
    dismiss: normalized(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES),
  };

  it("ningún nombre normalizado aparece en dos vocabularios", () => {
    const seen = new Map<string, string>();
    for (const [listName, names] of Object.entries(allLists)) {
      for (const name of names) {
        expect(seen.has(name), `«${name}» en ${listName} y ${seen.get(name)}`).toBe(false);
        seen.set(name, listName);
      }
    }
  });

  it("aceptar, rechazar y configurar no comparten nombres normalizados", () => {
    for (const name of allLists.accept) {
      expect(allLists.configure.includes(name) || allLists.reject.includes(name), name).toBe(false);
    }
  });

  it("los textos de aviso y de corroboración no figuran en las listas que cuentan como control", () => {
    const counted = [...allLists.accept, ...allLists.configure, ...allLists.reject, ...allLists.save];
    for (const word of ["entendido", "cerrar", "continuar navegando"]) expect(counted).not.toContain(word);
    for (const word of ["ok", "de acuerdo"]) expect(counted).not.toContain(word);
  });

  it("los textos de aviso y de corroboración solo aparecen en su clase", () => {
    expect(allLists.ambiguous).toEqual(["de acuerdo", "ok"]);
    expect(allLists.informational).toEqual(["entendido", "continuar navegando"]);
    expect(allLists.dismiss).toEqual(["cerrar"]);
  });
});

describe("salida consumida por decideConsentStage", () => {
  it("aviso informativo sin controles de consentimiento y sin cookies no exentas da no aplica", () => {
    const controls = detectPublicAuditV2ConsentControls(informativeNotice, VIEWPORT);
    const input = withLoads(cleanLoad({ consentControls: controls }), cleanLoad({ consentControls: controls }));
    expect(decideConsentStage(input).status).toBe("not_applicable");
    expect(decideConsentStage(grumphyaInput()).status).toBe("not_applicable");
  });

  it("un control de rechazo localizado lleva al flujo normal", () => {
    const nodes = [...informativeNotice, button("Rechazar")];
    const controls = detectPublicAuditV2ConsentControls(nodes, VIEWPORT);
    const input = withLoads(cleanLoad({ consentControls: controls }), cleanLoad({ consentControls: controls }));
    expect(decideConsentStage(input)).toEqual({ status: "applicable", motive: "consent_control_located", detail: null });
  });

  it("un «OK» sin corroboración como único candidato da indeterminate", () => {
    const controls = detectPublicAuditV2ConsentControls([button("OK")], VIEWPORT);
    const input = withLoads(cleanLoad({ consentControls: controls }), cleanLoad({ consentControls: controls }));
    expect(decideConsentStage(input)).toEqual({ status: "indeterminate", motive: "ambiguous_consent_control", detail: null });
  });
});

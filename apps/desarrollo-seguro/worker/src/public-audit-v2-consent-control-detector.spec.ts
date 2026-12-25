import { describe, expect, it } from "vitest";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import {
  analyzePublicAuditV2ConsentControls,
  detectPublicAuditV2ConsentControls,
} from "./public-audit-v2-consent-control-detector.js";
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES,
} from "./public-audit-v2-consent-control-vocabulary.js";
import { normalizePublicAuditV2ConsentControlName } from "./public-audit-v2-consent-control-normalize.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import type { ConsentControlClass } from "./public-audit-v2-consent-stage-types.js";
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
/** Control dentro de un contenedor de consentimiento (contexto del llamador, dictamen #14, 14.1). */
const inPanel = (value: string, extra: Partial<PublicAuditV2ConsentControlNode> = {}): PublicAuditV2ConsentControlNode =>
  button(value, { ...extra, consentContainer: true });

/**
 * Aviso informativo estilo grumphya.com: texto, enlace a la política y «Entendido» dentro del aviso de cookies. Sin
 * controles de consentimiento: «Entendido» solo se atribuye al mecanismo con contexto.
 */
const informativeNotice: PublicAuditV2ConsentControlNode[] = [
  text("Utilizamos cookies técnicas para que el sitio funcione correctamente."),
  link("Política de cookies"),
  inPanel("Entendido"),
];

describe("detectPublicAuditV2ConsentControls: avisos sin control de consentimiento", () => {
  it("aviso informativo con «Entendido» dentro del aviso produce solo la clase informational (fixture grumphya.com)", () => {
    expect(detectPublicAuditV2ConsentControls(informativeNotice, VIEWPORT)).toEqual(["informational"]);
  });

  it.each(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES.map((name) => [name]))("«%s» con contexto es informational", (name) => {
    expect(detectPublicAuditV2ConsentControls([inPanel(name)], VIEWPORT)).toEqual(["informational"]);
  });

  it.each(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES.map((name) => [name]))("«%s» sin contexto no se clasifica", (name) => {
    expect(analyzePublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 0 });
  });

  it.each(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES.map((name) => [name]))("«%s» con contexto es dismiss", (name) => {
    expect(detectPublicAuditV2ConsentControls([inPanel(name)], VIEWPORT)).toEqual(["dismiss"]);
  });

  it.each(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES.map((name) => [name]))("«%s» sin contexto no se clasifica ni cuenta como control", (name) => {
    expect(analyzePublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 0 });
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

  it.each(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map((name) => [name]))("«%s» con contexto es un control de rechazar", (name) => {
    expect(detectPublicAuditV2ConsentControls([inPanel(name)], VIEWPORT)).toEqual(["reject"]);
  });

  it.each(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map((name) => [name]))("«%s» sin contexto no cuenta como rechazo", (name) => {
    expect(analyzePublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 1 });
  });

  it.each(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES.map((name) => [name]))("«%s» con categorías seleccionadas es save_preferences", (name) => {
    expect(detectPublicAuditV2ConsentControls([inPanel(name, { saveCategoryState: "some_on" })], VIEWPORT)).toEqual(["save_preferences"]);
  });

  it.each(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES.map((name) => [name]))("«%s» sin contexto no es save_preferences", (name) => {
    expect(analyzePublicAuditV2ConsentControls([button(name, { saveCategoryState: "some_on" })], VIEWPORT)).toEqual({
      classes: [],
      contextlessConsentControls: 1,
    });
  });

  it("ignora mayúsculas y espacios sobrantes del nombre accesible", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("  ACEPTAR TODAS  ")], VIEWPORT)).toEqual(["accept"]);
  });

  it("«Aceptar» de un reproductor o de otro contexto sin contexto de consentimiento no cuenta como control", () => {
    expect(detectPublicAuditV2ConsentControls([button("Aceptar")], VIEWPORT)).toEqual([]);
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { consentContainer: false })], VIEWPORT)).toEqual([]);
  });

  it("el enlace también cuenta como control (rol link) con contexto de consentimiento", () => {
    expect(detectPublicAuditV2ConsentControls([link("Configurar cookies")], VIEWPORT)).toEqual([]);
    expect(detectPublicAuditV2ConsentControls([{ role: "link", text: "Configurar cookies", consentContainer: true }], VIEWPORT)).toEqual([
      "configure",
    ]);
    expect(detectPublicAuditV2ConsentControls([{ role: "link", text: "Aceptar", consentContainer: true }], VIEWPORT)).toEqual(["accept"]);
  });

  it("un identificador DOM de rechazo cuenta aunque el texto no sea reconocible, con contexto", () => {
    for (const domId of PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS) {
      expect(detectPublicAuditV2ConsentControls([inPanel("Hmm", { domId })], VIEWPORT)).toEqual(["reject"]);
    }
  });

  it("un identificador DOM de rechazo sin contexto no cuenta como rechazo", () => {
    for (const domId of PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS) {
      expect(analyzePublicAuditV2ConsentControls([button("Hmm", { domId })], VIEWPORT)).toEqual({
        classes: [],
        contextlessConsentControls: 1,
      });
    }
  });

  it("un rol distinto de button o link nunca es control", () => {
    expect(detectPublicAuditV2ConsentControls([{ role: "heading", text: "Aceptar" }], VIEWPORT)).toEqual([]);
  });
});

describe("configurar exige contexto de consentimiento (dictamen #13, 2.b)", () => {
  it("«Ajustes» de un reproductor sin contexto no cuenta", () => {
    expect(analyzePublicAuditV2ConsentControls([button("Ajustes")], VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 1 });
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
    expect(detectPublicAuditV2ConsentControls([inPanel("Suscribirme")], VIEWPORT)).toEqual([]);
    expect(detectPublicAuditV2ConsentControls([inPanel("Entendido")], VIEWPORT)).toEqual(["informational"]);
  });
});

describe("guardar preferencias por estado de categorías (dictamen #13, 2.c; contexto según dictamen #14, 14.1)", () => {
  const SAVE = "Guardar preferencias";

  it("todas las categorías opcionales desactivadas: save_preferences (confirmación potencial de rechazo)", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel(SAVE, { saveCategoryState: "all_off" })], VIEWPORT)).toEqual(["save_preferences"]);
  });

  it("algunas o todas seleccionadas expresamente: save_preferences", () => {
    for (const saveCategoryState of ["some_on", "all_on"] as const) {
      expect(detectPublicAuditV2ConsentControls([inPanel(SAVE, { saveCategoryState })], VIEWPORT)).toEqual(["save_preferences"]);
    }
  });

  it("categorías activadas por defecto o estado desconocido, con contexto: ambiguous", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel(SAVE, { saveCategoryState: "defaults_on_or_unknown" })], VIEWPORT)).toEqual([
      "ambiguous",
    ]);
    expect(detectPublicAuditV2ConsentControls([inPanel(SAVE)], VIEWPORT)).toEqual(["ambiguous"]);
    expect(detectPublicAuditV2ConsentControls([inPanel(SAVE, { saveCategoryState: null })], VIEWPORT)).toEqual(["ambiguous"]);
  });

  it("sin contexto, cualquier estado de categorías queda como control sin contexto", () => {
    for (const saveCategoryState of ["all_off", "some_on", "all_on", "defaults_on_or_unknown", null, undefined] as const) {
      expect(analyzePublicAuditV2ConsentControls([button(SAVE, { saveCategoryState })], VIEWPORT)).toEqual({
        classes: [],
        contextlessConsentControls: 1,
      });
    }
  });

  it("preferencias ajenas a las cookies no son control, con o sin contexto", () => {
    expect(analyzePublicAuditV2ConsentControls([button(SAVE, { saveCategoryState: "non_cookie" })], VIEWPORT)).toEqual({
      classes: [],
      contextlessConsentControls: 0,
    });
    expect(detectPublicAuditV2ConsentControls([inPanel(SAVE, { saveCategoryState: "non_cookie" })], VIEWPORT)).toEqual([]);
  });
});

describe("controles sin contexto (dictamen #14, 14.1)", () => {
  it("un «Rechazar» sin contexto de un aviso comercial no cuenta como rechazo y queda contado aparte", () => {
    const nodes = [text("¿Quieres recibir ofertas?"), button("Rechazar")];
    expect(analyzePublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 1 });
  });

  it("contexto explícito falso cuenta como sin contexto", () => {
    expect(analyzePublicAuditV2ConsentControls([button("Rechazar", { consentContainer: false })], VIEWPORT)).toEqual({
      classes: [],
      contextlessConsentControls: 1,
    });
  });

  it("un rechazo con contexto no queda contado como sin contexto", () => {
    expect(analyzePublicAuditV2ConsentControls([inPanel("Rechazar")], VIEWPORT)).toEqual({
      classes: ["reject"],
      contextlessConsentControls: 0,
    });
  });

  it("el contador suma los controles de consentimiento sin contexto de todos los vocabularios", () => {
    const nodes = [button("Aceptar"), button("Configurar cookies"), button("Rechazar"), button("Guardar preferencias", { saveCategoryState: "all_off" })];
    expect(analyzePublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 4 });
  });

  it("los textos de aviso y de corroboración sin contexto no cuentan en el recuento", () => {
    const nodes = [button("Cerrar"), button("Entendido"), button("OK")];
    expect(analyzePublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual({ classes: ["ambiguous"], contextlessConsentControls: 0 });
  });

  it("un control sin contexto no impide clasificar otro con contexto", () => {
    const nodes = [button("Rechazar"), inPanel("Aceptar")];
    expect(analyzePublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual({ classes: ["accept"], contextlessConsentControls: 1 });
  });
});

describe("detectPublicAuditV2ConsentControls: orden, visibilidad y forma de la salida", () => {
  it("devuelve una clase por control en orden DOM, aunque se mezclen clases", () => {
    const nodes = [inPanel("Configurar"), text("Texto"), inPanel("Rechazar"), inPanel("Aceptar"), inPanel("Entendido")];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["configure", "reject", "accept", "informational"]);
  });

  it("cuenta un control por cada mecanismo con el mismo nombre", () => {
    const nodes = [inPanel("Aceptar"), inPanel("Aceptar", { mechanismKey: "b" })];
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
  const normalized = (names: ReadonlyArray<string>) => names.map(normalizePublicAuditV2ConsentControlName);
  const allLists = {
    accept: normalized(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES),
    configure: normalized(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES),
    reject: normalized(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES),
    save: normalized(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES),
    ambiguous: normalized(PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES),
    informational: normalized(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES),
    dismiss: normalized(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES),
  };

  it("ningún nombre normalizado aparece en dos vocabularios (las variantes con artículo colapsan en una forma)", () => {
    const seen = new Map<string, string>();
    for (const [listName, names] of Object.entries(allLists)) {
      for (const name of names) {
        if (seen.get(name) === listName) continue; // variantes de una misma lista que colapsan tras normalizar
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
    // Primero el castellano aprobado; detrás, sus traducciones directas (decisión de 2026-12-25).
    expect(allLists.ambiguous.slice(0, 2)).toEqual(["de acuerdo", "ok"]);
    expect(allLists.informational.slice(0, 2)).toEqual(["entendido", "continuar navegando"]);
    expect(allLists.dismiss[0]).toBe("cerrar");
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
    const nodes = [...informativeNotice, inPanel("Rechazar")];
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

describe("vocabulario del dictamen #14 (14.2): sinónimos, normalización y negativos", () => {
  const TABLE: ReadonlyArray<readonly [ConsentControlClass, ReadonlyArray<string>]> = [
    [
      "save_preferences",
      [
        "Guardar preferencias",
        "Guardar configuración",
        "Guardar selección",
        "Save preferences",
        "Save settings",
        "Save choices",
        "Confirmar selección",
        "Confirm choices",
      ],
    ],
    ["accept", ["Aceptar cookies", "Aceptar todas las cookies", "Accept cookies", "Accept all cookies"]],
    ["configure", ["Configurar las cookies", "Configuración de cookies", "Gestionar las cookies", "Configure cookies", "Manage cookies"]],
  ];

  it.each(
    TABLE.flatMap(([kind, names]) => names.map((name) => [kind, name] as const)),
  )("«%2$s» con contexto se clasifica como %1$s", (kind, name) => {
    const measure = kind === "save_preferences" ? { saveCategoryState: "all_on" as const } : {};
    expect(detectPublicAuditV2ConsentControls([inPanel(name, measure)], VIEWPORT)).toEqual([kind]);
  });

  it("las variantes con artículo, mayúsculas, puntuación y espacios cuentan igual que la forma de la tabla", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("¡ACEPTAR  las  COOKIES!")], VIEWPORT)).toEqual(["accept"]);
    expect(detectPublicAuditV2ConsentControls([inPanel("Configuración  de cookies.")], VIEWPORT)).toEqual(["configure"]);
    expect(detectPublicAuditV2ConsentControls([inPanel("Save choices", { saveCategoryState: "some_on" })], VIEWPORT)).toEqual([
      "save_preferences",
    ]);
  });

  it.each([
    "No aceptar cookies",
    "No acepto cookies",
    "Aceptar cookies de terceros",
    "Ajustes de un reproductor",
    "Política de cookies",
    "Aceptar el envío del formulario",
  ])("«%s» no se clasifica como accept ni como configure, con o sin contexto", (name) => {
    for (const node of [button(name), inPanel(name)]) {
      const classes = detectPublicAuditV2ConsentControls([node], VIEWPORT);
      expect(classes).not.toContain("accept");
      expect(classes).not.toContain("configure");
    }
  });

  it("«No aceptar cookies» con contexto no es accept (la negación no se elimina)", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("No aceptar cookies")], VIEWPORT)).toEqual([]);
  });

  it("los sinónimos de guardar que cambian de forma no entran en configure ni en accept", () => {
    for (const name of ["Guardar selección", "Save choices", "Confirmar selección", "Confirm choices"]) {
      expect(detectPublicAuditV2ConsentControls([inPanel(name, { saveCategoryState: "all_off" })], VIEWPORT)).toEqual(["save_preferences"]);
    }
  });
});

describe("un nodo, una clase: texto visible frente a identificador DOM (precedencia documentada en NA2)", () => {
  const REJECT_DOM_ID = "onetrust-reject-all-handler";

  it("«Aceptar» con identificador de rechazo en contexto produce una sola clase: accept", () => {
    const node = inPanel("Aceptar", { domId: REJECT_DOM_ID });
    expect(analyzePublicAuditV2ConsentControls([node], VIEWPORT)).toEqual({ classes: ["accept"], contextlessConsentControls: 0 });
  });

  it("«Aceptar» con identificador de rechazo sin contexto cuenta un solo control sin contexto", () => {
    const node = button("Aceptar", { domId: REJECT_DOM_ID });
    expect(analyzePublicAuditV2ConsentControls([node], VIEWPORT)).toEqual({ classes: [], contextlessConsentControls: 1 });
  });

  it("«Entendido» con identificador de rechazo sigue siendo informational: el texto prevalece también sobre un vocabulario sin clase", () => {
    const node = inPanel("Entendido", { domId: REJECT_DOM_ID });
    expect(analyzePublicAuditV2ConsentControls([node], VIEWPORT)).toEqual({ classes: ["informational"], contextlessConsentControls: 0 });
  });

  it("un texto que no pertenece a ningún vocabulario decide por su identificador de rechazo", () => {
    expect(detectPublicAuditV2ConsentControls([inPanel("Hmm", { domId: REJECT_DOM_ID })], VIEWPORT)).toEqual(["reject"]);
  });

  it("dos nodos distintos, uno con texto de aceptar y otro con identificador de rechazo, cuentan cada uno una vez", () => {
    const nodes = [inPanel("Aceptar", { domId: REJECT_DOM_ID }), inPanel("Hmm", { domId: REJECT_DOM_ID })];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["accept", "reject"]);
  });
});

describe("mecanismos (documenta el comportamiento actual: un control por nodo, sin agrupar por mechanismKey)", () => {
  it("dos mecanismos a y b con un «Rechazar» cada uno, y un tercer «Rechazar» con la clave a, dan tres rechazos", () => {
    const nodes = [
      inPanel("Rechazar", { mechanismKey: "a" }),
      inPanel("Rechazar", { mechanismKey: "b" }),
      inPanel("Rechazar", { mechanismKey: "a" }),
    ];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["reject", "reject", "reject"]);
  });

  it("la clave de mecanismo no cambia la clase: el nodo sin clave se cuenta igual que el de clave a", () => {
    const nodes = [inPanel("Rechazar"), inPanel("Rechazar", { mechanismKey: "a" })];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["reject", "reject"]);
  });
});

describe("nombre accesible «Etiqueta: descripción» (patrón de CMP con aria-describedby)", () => {
  it("clasifica por la etiqueta anterior a «: » y no por coincidencia parcial", () => {
    const base = { role: "button" as const, domId: null, consentContainer: true };
    const classes = detectPublicAuditV2ConsentControls([
      { ...base, text: "Aceptar todas: Aceptar nuestro procesamiento de datos y cerrar" },
      { ...base, text: "Configurar: Configura tus consentimientos" },
      { ...base, text: "Quiero aceptar todas: otra cosa" },
    ]);
    expect(classes).toEqual(["accept", "configure"]);
  });
});

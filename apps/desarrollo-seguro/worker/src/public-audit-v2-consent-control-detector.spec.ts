import { describe, expect, it } from "vitest";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { detectPublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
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

/** Aviso informativo estilo grumphya.com: texto, enlace a la política y «Entendido». Sin controles de consentimiento. */
const informativeNotice: PublicAuditV2ConsentControlNode[] = [
  text("Utilizamos cookies técnicas para que el sitio funcione correctamente."),
  link("Política de cookies"),
  button("Entendido"),
];

describe("detectPublicAuditV2ConsentControls: avisos sin controles de consentimiento", () => {
  it("aviso informativo con «Entendido» no produce controles (fixture grumphya.com)", () => {
    expect(detectPublicAuditV2ConsentControls(informativeNotice, VIEWPORT)).toEqual([]);
  });

  it.each(["Cerrar", "OK", "Continuar navegando", "Entendido", "Close", "Got it", "Continue browsing"])(
    "«%s» no es un control de consentimiento",
    (name) => {
      expect(detectPublicAuditV2ConsentControls([button(name), link(name)], VIEWPORT)).toEqual([]);
    },
  );

  it("una lista sin nodos no produce controles", () => {
    expect(detectPublicAuditV2ConsentControls([])).toEqual([]);
  });

  it("un texto con la palabra aceptar fuera de un control no cuenta", () => {
    expect(detectPublicAuditV2ConsentControls([text("Aceptar"), text("Rechazar")])).toEqual([]);
  });
});

describe("detectPublicAuditV2ConsentControls: tipos por vocabulario cerrado", () => {
  it.each(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES.map((name) => [name]))("«%s» es un control de aceptar", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["accept"]);
  });

  it.each(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES.map((name) => [name]))("«%s» es un control de configurar", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["configure"]);
  });

  it.each(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map((name) => [name]))("«%s» es un control de rechazar", (name) => {
    expect(detectPublicAuditV2ConsentControls([button(name)], VIEWPORT)).toEqual(["reject"]);
  });

  it("ignora mayúsculas y espacios sobrantes del nombre accesible", () => {
    expect(detectPublicAuditV2ConsentControls([button("  ACEPTAR TODAS  ")], VIEWPORT)).toEqual(["accept"]);
  });

  it("el enlace también cuenta como control (rol link)", () => {
    expect(detectPublicAuditV2ConsentControls([link("Configurar cookies")], VIEWPORT)).toEqual(["configure"]);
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

describe("detectPublicAuditV2ConsentControls: orden, visibilidad y forma de la salida", () => {
  it("devuelve un tipo por control en orden DOM, aunque se mezclen tipos", () => {
    const nodes = [button("Configurar"), text("Texto"), button("Rechazar"), link("Aceptar")];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["configure", "reject", "accept"]);
  });

  it("cuenta un control por cada mecanismo con el mismo nombre", () => {
    const nodes = [button("Aceptar", { mechanismKey: "a" }), button("Aceptar", { mechanismKey: "b" })];
    expect(detectPublicAuditV2ConsentControls(nodes, VIEWPORT)).toEqual(["accept", "accept"]);
  });

  it("un control medido como oculto no cuenta", () => {
    const hidden = { ...VISIBLE, visibility: "hidden" };
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { measure: hidden })], VIEWPORT)).toEqual([]);
  });

  it("un control medido como visible sí cuenta", () => {
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { measure: VISIBLE })], VIEWPORT)).toEqual(["accept"]);
  });

  it("sin viewport, un control con medición no cuenta (fail-closed)", () => {
    expect(detectPublicAuditV2ConsentControls([button("Aceptar", { measure: VISIBLE })], null)).toEqual([]);
  });

  it("la salida está congelada", () => {
    expect(Object.isFrozen(detectPublicAuditV2ConsentControls([button("Aceptar")], VIEWPORT))).toBe(true);
  });
});

describe("vocabularios disjuntos y sin palabras de aviso informativo", () => {
  const normalized = (names: ReadonlyArray<string>) => names.map(normalizePublicAuditV2ControlName);

  it("aceptar, rechazar y configurar no comparten nombres normalizados", () => {
    const accept = new Set(normalized(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES));
    const configure = new Set(normalized(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES));
    const reject = new Set(normalized(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES));
    for (const name of accept) expect(configure.has(name) || reject.has(name), name).toBe(false);
    for (const name of configure) expect(reject.has(name), name).toBe(false);
  });

  it("ningún vocabulario contiene las palabras de cierre de aviso ni «Guardar preferencias»", () => {
    const forbidden = ["entendido", "cerrar", "ok", "continuar navegando", "guardar preferencias", "got it", "close"];
    const all = [
      ...normalized(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES),
      ...normalized(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES),
      ...normalized(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES),
    ];
    for (const word of forbidden) expect(all).not.toContain(word);
  });
});

describe("salida consumida por decideConsentStage", () => {
  it("aviso informativo sin controles y sin cookies no exentas da no aplica", () => {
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
});

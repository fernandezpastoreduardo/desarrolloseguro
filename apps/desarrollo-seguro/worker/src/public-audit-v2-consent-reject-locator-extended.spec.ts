import { describe, expect, it } from "vitest";
import { locatePublicAuditV2RejectControl } from "./public-audit-v2-consent-reject-locator.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";

type Node = { role: string; text: string; domId?: string | null };

describe("localizador de rechazo: vía por identificador DOM", () => {
  it.each(PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS)("localiza el botón con el identificador %s sin texto reconocible", (domId) => {
    const nodes: Node[] = [
      { role: "text", text: "Aviso" },
      { role: "button", text: "Opciones", domId },
    ];
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "found", nodeIndex: 1, role: "button" });
  });

  it("acepta un enlace con identificador de lista", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "link", text: "Ajustes", domId: "onetrust-reject-all-handler" }])).toEqual({
      status: "found",
      nodeIndex: 0,
      role: "link",
    });
  });

  it("ignora un identificador desconocido aunque el nombre sea de rechazo parecido", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text: "Opciones", domId: "onetrust-accept-btn-handler" }])).toEqual({
      status: "not_found",
    });
  });

  it("no coincide por mayúsculas distintas del identificador (la comparación es exacta)", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text: "Opciones", domId: "ONETRUST-REJECT-ALL-HANDLER" }])).toEqual({
      status: "not_found",
    });
  });

  it("no cuenta un identificador de lista en un rol no permitido", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "checkbox", text: "Opciones", domId: "onetrust-reject-all-handler" }])).toEqual({
      status: "not_found",
    });
  });

  it("un nodo que casa por nombre y por identificador cuenta una sola vez", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text: "Rechazar todo", domId: "onetrust-reject-all-handler" }])).toEqual({
      status: "found",
      nodeIndex: 0,
      role: "button",
    });
  });

  it("nombre e identificador que casan en nodos distintos son ambiguos (sin prioridad entre vías)", () => {
    const nodes: Node[] = [
      { role: "button", text: "Rechazar todo" },
      { role: "button", text: "Opciones", domId: "onetrust-reject-all-handler" },
    ];
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "ambiguous" });
  });

  it("dos identificadores de lista distintos son ambiguos", () => {
    const nodes: Node[] = [
      { role: "button", text: "Opciones", domId: "onetrust-reject-all-handler" },
      { role: "button", text: "Ajustes", domId: "CybotCookiebotDialogBodyButtonDecline" },
    ];
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "ambiguous" });
  });

  it("domId null o ausente no aporta candidato", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text: "Opciones", domId: null }])).toEqual({ status: "not_found" });
    expect(locatePublicAuditV2RejectControl([{ role: "button", text: "Opciones" }])).toEqual({ status: "not_found" });
  });
});

describe("localizador de rechazo: variantes de nombre por idioma", () => {
  it.each([
    "Refuser tout",
    "Tout refuser",
    "Alle ablehnen",
    "Ablehnen",
    "Rifiuta tutto",
    "Rejeitar tudo",
    "Rejeitar",
    "Denegar",
    "No acepto",
    "Refuse all",
    "Deny all",
    "Uniquement les cookies nécessaires",
    "Nur notwendige",
    "Solo necessari",
    "Apenas necessários",
  ])("localiza el nombre «%s»", (text) => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text }])).toEqual({ status: "found", nodeIndex: 0, role: "button" });
  });

  it("no coincide por subcadena: «Rifiuta tutto e personalizza» no cuenta", () => {
    expect(locatePublicAuditV2RejectControl([{ role: "button", text: "Rifiuta tutto e personalizza" }])).toEqual({ status: "not_found" });
  });

  it("aceptar y configurar no cuentan en ningún idioma", () => {
    const nodes: Node[] = [
      { role: "button", text: "Accept all" },
      { role: "button", text: "Alle akzeptieren" },
      { role: "button", text: "Tout accepter" },
      { role: "button", text: "Personalizza" },
      { role: "button", text: "Gerer les cookies" },
    ];
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "not_found" });
  });

  it("la lista de nombres no contiene entradas que no estén en forma normalizada duplicadas", () => {
    const normalized = PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map(normalizePublicAuditV2ControlName);
    expect(new Set(normalized).size).toBe(normalized.length);
  });
});

describe("normalización de nombres en otros idiomas", () => {
  it.each([
    ["Uniquement les cookies nécessaires", "uniquement les cookies necessaires"],
    ["Apenas necessários.", "apenas necessarios"],
    ["Alle Cookies ablehnen", "alle cookies ablehnen"],
  ])("normaliza %j a %j", (input, expected) => {
    expect(normalizePublicAuditV2ControlName(input)).toBe(expected);
  });
});

/**
 * Medición de Transparencia (spec public-audit-v2-transparency.md): función pura sobre lo leído en la carga previa a
 * elegir. La salida es el contrato cerrado de core: estados, clics y recuentos. La copia de la lista de proveedores que
 * cargó el sitio, los nombres de los socios y la cadena TC entran aquí y no salen (decisión 20). De los textos del sitio
 * solo salen códigos de datos declarados y de quién los recaba.
 *
 * Una ausencia solo se afirma con la carga completa; lo que esta versión no sabe observar queda `not_measured`.
 */
import {
  aggregatePublicAuditTransparencyPartnersV1,
  PUBLIC_AUDIT_TRANSPARENCY_PARTNER_TIERS_V1,
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1,
  PUBLIC_AUDIT_TRANSPARENCY_VERSION_V1,
  type PublicAuditTransparencyDeclarationV1,
  type PublicAuditTransparencyDeclaredPartnerV1,
  type PublicAuditTransparencyMeasurementV1,
  type PublicAuditTransparencySignalCodeV1,
  type PublicAuditTransparencySignalV1,
} from "@desarrolloseguro/core";
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { publicAuditV2NoticeControlsAllClassified } from "./public-audit-v2-notice-probe-options.js";
import { publicAuditV2DeclaredDataOf } from "./public-audit-v2-transparency-declared.js";
import type { PublicAuditV2DeclaredPanel } from "./public-audit-v2-transparency-declared-page.js";
import type { PublicAuditV2PrivacyProbe } from "./public-audit-v2-transparency-privacy.js";
import type { PublicAuditV2TransparencyProbeInput } from "./public-audit-v2-transparency-probes.js";
import { firstLayerOptions, readPublicAuditV2FirstLayerOffer } from "./public-audit-v2-first-layer-offer.js";
import { decodePublicAuditV2TcfString } from "./public-audit-v2-tcf-decode.js";

/**
 * Lista de datos que la web declara recabar si aceptas. Encendida tras la medición de la spec (misma lista en tres pasadas
 * y como mucho 10 s añadidos). Apagada, no se publica `declaredData` ni se hace la carga aparte del panel.
 */
export const PUBLIC_AUDIT_V2_DECLARED_DATA_ENABLED: boolean = true;

export type PublicAuditV2TransparencyPageFacts = {
  observedAt: string;
  pageComplete: boolean;
  /** Enlaces de la portada: a la política, solo a textos legales o ninguno. `null`: no se pudo leer. */
  privacyLink: "link" | "legal_links" | "no_links" | null;
  /** Confirmación de la ausencia del enlace. `null`: no hacía falta o no se pudo hacer. */
  privacyProbe: PublicAuditV2PrivacyProbe | null;
  /** Algún texto visible suena a rechazo, lo reconozca o no el detector de controles. `null`: no se pudo leer. */
  rejectWordingVisible: boolean | null;
  controlNodes: readonly PublicAuditV2ConsentControlNode[] | null;
  tcString: string | null;
  /** Copia de la lista que cargó el sitio, solo en memoria. `null`: no la cargó o no se pudo leer. */
  vendorList: unknown;
  /** Lo que respondió el enlace de privacidad. `null`: no se comprobó. */
  privacyResponse: "ok" | "failed" | null;
  firstLayerToggles: { nonNecessary: number; checked: number } | null;
  /** Aceptar frente a rechazar, en dos cargas por ancho. `null`: no se pudo comparar. */
  rejectLessVisible: boolean | null;
  /** La página expone la API de la CMP del TCF. `null`: no se pudo comprobar. */
  tcfPresent: boolean | null;
  /** Algún texto visible habla de una cifra o de «nuestros» socios o proveedores. `null`: no se pudo leer. */
  partnersMentioned: boolean | null;
  /** Texto del aviso o muro. `null`: no se pudo leer. */
  noticeText: string | null;
  noticeFailure: "time_limit" | "read_error" | null;
  /** Panel de preferencias, abierto en una carga aparte. `null`: no se llegó a intentar. */
  panel: PublicAuditV2DeclaredPanel | null;
};

type Signal = PublicAuditTransparencySignalV1;
type PublicAuditV2TransparencyControls = NonNullable<PublicAuditV2TransparencyProbeInput["controls"]>;

const PARTNER_LIST_CONTROL = /\b(socios|proveedores|partners|vendors|terceros)\b/iu;
const COOKIE_LIST_CONTROL = /(lista|listado|declaración|detalles?) (de )?(las )?cookies|cookie (list|declaration|details)/iu;
const MAX_DISCLOSED_PARTNERS = 10_000;
const MAX_DECLARED_ID = 20;
const DECLARED_FIELDS = [
  ["purposes", "purposes"], ["legIntPurposes", "purposes"], ["specialPurposes", "specialPurposes"],
  ["features", "features"], ["specialFeatures", "specialFeatures"], ["dataDeclaration", "dataCategories"],
] as const;

export function readPublicAuditV2Transparency(facts: PublicAuditV2TransparencyPageFacts): PublicAuditTransparencyMeasurementV1 {
  const declared = declarationOf(facts.tcString, facts.vendorList);
  // Botones, socios declarados y pago para rechazar: la misma lectura que `consentNotice`.
  const offer = readPublicAuditV2FirstLayerOffer(facts.controlNodes ?? []);
  const declaration = withPanelCount(declared.declaration, offer.declaredPartners);
  const { partnersWithoutPurpose } = declared;
  const found: Partial<Record<PublicAuditTransparencySignalCodeV1, Signal>> = {};
  const set = (signal: Signal): void => { found[signal.code] = signal; };
  const probe = facts.privacyProbe;
  const located = facts.privacyLink === "link" || probe?.outcome === "link" || probe?.outcome === "in_legal_text";
  const absent = !located && facts.pageComplete && probe?.outcome === "absent" ? probe : null;
  if (located) set({ code: "TR-A1", state: "not_detected" });
  if (absent !== null) set({ code: "TR-A1", state: "detected", ...(absent.legalTextsRead ? { legalTextsRead: true as const } : {}) });
  const texts = (facts.controlNodes ?? []).filter((node) => node.consentContainer === true).map((node) => node.text ?? "");
  if (texts.some((text) => PARTNER_LIST_CONTROL.test(text))) set({ code: "TR-A3", state: "not_detected" });
  if (texts.some((text) => COOKIE_LIST_CONTROL.test(text))) set({ code: "TR-A4", state: "not_detected" });
  if (absent !== null) set({ code: "TR-A2", state: "not_applicable" });
  if (facts.privacyResponse !== null) {
    set({ code: "TR-A2", state: facts.privacyResponse === "failed" ? "detected" : "not_detected" });
  }
  const rejection = firstLayerRejection(facts);
  if (rejection !== null) set(rejection);
  if (rejection?.state === "detected") set({ code: "TR-B3", state: "not_applicable" });
  if (rejection?.state === "not_detected" && facts.rejectLessVisible !== null) {
    set({ code: "TR-B3", state: facts.rejectLessVisible ? "detected" : "not_detected" });
  }
  const options = firstLayerOptions(offer);
  if (options.includes("pay") && !options.includes("reject")) {
    if (facts.pageComplete) {
      set({ code: "TR-B4", state: "detected" });
      set({ code: "TR-B3", state: "not_applicable" });
    }
  } else if (options.includes("accept") && options.includes("reject")) set({ code: "TR-B4", state: "not_detected" });
  const partners = declaredPartnerCount(declaration);
  if (partners !== null) {
    set(partners > PUBLIC_AUDIT_TRANSPARENCY_PARTNER_TIERS_V1[2].above
      ? { code: "TR-C1", state: "detected", count: partners }
      : { code: "TR-C1", state: "not_detected" });
  }
  if (options.includes("reject")) set({ code: "TR-B5", state: "not_detected" });
  if (options.includes("reject") || options.includes("pay")) set({ code: "TR-B6", state: "not_applicable" });
  if (options.includes("pay") && !options.includes("reject")) set({ code: "TR-B5", state: "not_applicable" });
  // Sin TCF ni mención alguna de socios no puede haber socios declarados ni socios sin finalidad.
  if (cannotDeclarePartners(facts, declaration, texts)) {
    set({ code: "TR-C1", state: "not_applicable" });
    set({ code: "TR-C2", state: "not_applicable" });
  }
  const toggles = facts.firstLayerToggles;
  // Primera capa leída y sin ninguna casilla opcional: en ella no hay nada premarcado.
  if (toggles !== null && toggles.nonNecessary === 0 && facts.pageComplete && options.includes("accept")) {
    set({ code: "TR-B2", state: "not_detected" });
  }
  if (toggles !== null && toggles.nonNecessary > 0) {
    set(toggles.checked > 0
      ? { code: "TR-B2", state: "detected", count: toggles.checked }
      : { code: "TR-B2", state: "not_detected" });
  }
  if (partnersWithoutPurpose !== null) {
    if (partnersWithoutPurpose > 0) set({ code: "TR-C2", state: "detected", count: partnersWithoutPurpose });
    else if (declaration?.list?.withoutInformation === 0) set({ code: "TR-C2", state: "not_detected" });
  }
  return {
    measurementVersion: PUBLIC_AUDIT_TRANSPARENCY_VERSION_V1,
    observedAt: facts.observedAt,
    signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => found[code] ?? { code, state: "not_measured" }),
    declaration,
    ...(PUBLIC_AUDIT_V2_DECLARED_DATA_ENABLED ? { declaredData: publicAuditV2DeclaredDataOf({
      accepts: options.includes("accept"),
      noticeShown: facts.controlNodes === null ? null : facts.controlNodes.some((node) => node.consentContainer === true),
      pageComplete: facts.pageComplete, noticeText: facts.noticeText, noticeFailure: facts.noticeFailure, panel: facts.panel,
    }) } : {}),
  };
}

/** Aceptar y rechazar de la primera capa, para compararlos. `null` si no hay exactamente uno de cada clase. */
export function publicAuditV2TransparencyControls(
  nodes: readonly PublicAuditV2ConsentControlNode[] | null,
): PublicAuditV2TransparencyControls | null {
  if (nodes === null) return null;
  const only = (kind: "accept" | "reject"): PublicAuditV2TransparencyControls["accept"] | null => {
    // El detector no devuelve qué nodo es cada clase: se clasifica cada control por separado.
    // Dos gestores pueden repetir el mismo botón: se compara por nombre, y la medida exige que solo uno sea visible.
    const found = [...new Map(nodes.filter((node) => analyzePublicAuditV2ConsentControls([node], null).classes[0] === kind)
      .map((node) => [`${node.role}|${node.text}`, node])).values()];
    const [node] = found;
    if (found.length !== 1 || !node?.text) return null;
    const { role, text } = node;
    return role === "button" || role === "link" ? { role, text } : null;
  };
  const [accept, reject] = [only("accept"), only("reject")];
  return accept === null || reject === null ? null : { accept, reject };
}

/** Spec: sin mecanismo de consentimiento y sin cookies no necesarias, las familias B y C y A3 y A4 no aplican. */
export function markPublicAuditV2TransparencyWithoutMechanism(
  measurement: PublicAuditTransparencyMeasurementV1,
): PublicAuditTransparencyMeasurementV1 {
  const rest = { ...measurement };
  delete rest.declaredData;
  return {
    ...rest,
    signals: measurement.signals.map((signal) => /^TR-(A3|A4|B|C)/u.test(signal.code)
      ? { code: signal.code, state: "not_applicable" }
      : signal),
    declaration: null,
  };
}

function cannotDeclarePartners(
  facts: PublicAuditV2TransparencyPageFacts,
  declaration: PublicAuditTransparencyDeclarationV1 | null,
  noticeTexts: readonly string[],
): boolean {
  return facts.pageComplete && facts.controlNodes !== null && facts.tcfPresent === false &&
    facts.partnersMentioned === false && facts.tcString === null && facts.vendorList === null && declaration === null &&
    !noticeTexts.some((text) => PARTNER_LIST_CONTROL.test(text));
}

/** Manda la cifra que el aviso enseña a la persona; la de la cadena TC solo cuenta si el aviso no da ninguna. */
function declaredPartnerCount(declaration: PublicAuditTransparencyDeclarationV1 | null): number | null {
  const { panel = null, tcfString = null } = declaration?.partnerCounts ?? {};
  return [panel, tcfString].find((count): count is number => count !== null && count > 0) ?? null;
}

/** La cifra del aviso se publica aunque no haya cadena TC: entonces la declaración por socio no se pudo leer. */
function withPanelCount(
  declaration: PublicAuditTransparencyDeclarationV1 | null,
  panel: number | null,
): PublicAuditTransparencyDeclarationV1 | null {
  if (panel === null) return declaration;
  if (declaration !== null) return { ...declaration, partnerCounts: { ...declaration.partnerCounts, panel } };
  return { partnerCounts: { panel, tcfString: null }, listStatus: "unreadable", list: null };
}

/** `TR-B1` solo por lo que se ve en la primera capa. No pulsa nada, así que no conoce los clics hasta rechazar. */
function firstLayerRejection({ controlNodes, pageComplete, rejectWordingVisible }: PublicAuditV2TransparencyPageFacts): Signal | null {
  if (controlNodes === null || !pageComplete) return null;
  const { classes, contextlessConsentControls } = analyzePublicAuditV2ConsentControls(controlNodes, null);
  if (!classes.includes("accept") || classes.includes("ambiguous")) return null;
  if (classes.includes("reject")) return { code: "TR-B1", state: "not_detected" };
  if (!classes.includes("configure") || classes.includes("save_preferences") || contextlessConsentControls > 0 ||
      rejectWordingVisible !== false) return null;
  // Un control que no sabemos qué hace puede ser el rechazo («Disagree», «No, gracias»): no se afirma que falte.
  const texts = controlNodes.filter((node) => node.consentContainer === true).map((node) => node.text ?? "");
  if (!publicAuditV2NoticeControlsAllClassified(texts.filter((text) => text !== ""))) return null;
  return { code: "TR-B1", state: "detected", clicks: { accept: 1, reject: null, rejectOnFirstLayer: false } };
}

/** Socios que presenta el sitio (segmento disclosedVendors de su cadena TC) y lo que de ellos dice la copia cargada. */
function declarationOf(tcString: string | null, vendorList: unknown): {
  declaration: PublicAuditTransparencyDeclarationV1 | null;
  partnersWithoutPurpose: number | null;
} {
  const decoded = tcString === null ? null : decodePublicAuditV2TcfString(tcString);
  if (decoded === null || decoded.status !== "decoded") return { declaration: null, partnersWithoutPurpose: null };
  const ids = decoded.disclosedVendors.ranges.flatMap(({ start, end }) =>
    Array.from({ length: end - start + 1 }, (_, offset) => start + offset));
  if (ids.length > MAX_DISCLOSED_PARTNERS) return { declaration: null, partnersWithoutPurpose: null };
  const vendors = isRecord(vendorList) && typeof vendorList.vendorListVersion === "number" && isRecord(vendorList.vendors)
    ? vendorList.vendors
    : null;
  const aggregate = vendors === null ? null : aggregatePublicAuditTransparencyPartnersV1(
    ids.map((id) => declaredPartner(id, vendors[String(id)])), { incomplete: false },
  );
  return {
    declaration: {
      partnerCounts: { panel: null, tcfString: ids.length },
      listStatus: aggregate?.list ? "read" : "unreadable",
      list: aggregate?.list ?? null,
    },
    partnersWithoutPurpose: aggregate?.partnersWithoutPurpose ?? null,
  };
}

/** El nombre del socio no se lee: el identificador basta para contar. Una entrada mal formada es «sin información». */
function declaredPartner(tcfId: number, entry: unknown): PublicAuditTransparencyDeclaredPartnerV1 {
  const partner = { tcfId, name: "", removed: false, information: null };
  if (!isRecord(entry)) return partner;
  if (typeof entry.deletedDate === "string") return { ...partner, removed: true };
  const information = {
    dataCategories: [] as number[], features: [] as number[], specialFeatures: [] as number[],
    purposes: [] as number[], specialPurposes: [] as number[],
  };
  for (const [source, target] of DECLARED_FIELDS) {
    const ids = entry[source] === undefined ? [] : entry[source];
    if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(id) && id >= 1 && id <= MAX_DECLARED_ID)) return partner;
    information[target].push(...ids as number[]);
  }
  return { ...partner, information };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

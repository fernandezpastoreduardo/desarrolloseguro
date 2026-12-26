/**
 * Contrato de transporte de la captura previa a elegir para la etapa de consentimiento (T2b, tarea 1; sección 7 de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`).
 *
 * Es el bloque opcional `consentStageCapture` de una observación `observed`: el snapshot del aviso de la carga (acotado) y
 * los nodos de control renderizados. Esta tarea solo define forma, límites y validación. No captura nada en el ejecutor
 * (eso es la tarea 2) y no lo pide la entrada (la bandera llega en la tarea 2).
 *
 * Reglas:
 * - Ausente: la observación es la de hoy; el contrato no cambia.
 * - Solo puede acompañar a una observación `observed`. En `failed` su presencia es un incumplimiento.
 * - Todo está acotado: nodos del snapshot, profundidad, ámbitos, longitudes de texto e identificadores, y número de
 *   nodos de control. Superar un límite es un incumplimiento, nunca un recorte silencioso.
 * - No se aceptan campos fuera de la lista. Los textos solo sirven para clasificar y nunca se publican.
 */
import {
  PUBLISHED_CONSENT_NOTICE_REJECTION_V2,
  PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2,
} from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditV2NoticeSnapshot, PublicAuditV2NoticeNode, PublicAuditV2NoticeScope } from "./public-audit-v2-notice-snapshot.js";
import { PUBLIC_AUDIT_V2_NOTICE_TRUNCATION_REASONS } from "./public-audit-v2-notice-snapshot.js";
import {
  MAX_NOTICE_DEPTH,
  MAX_NOTICE_LABEL_CHARS,
  MAX_NOTICE_SCOPES,
  MAX_NOTICE_TREE_NODES,
} from "./public-audit-v2-notice-snapshot-limits.js";
import { PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES, type PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { isVisualEvidenceCapture, type PublicAuditV2VisualEvidenceCapture } from "./public-audit-v2-visual-evidence-transport.js";
import { PUBLIC_AUDIT_V2_SAVE_CATEGORY_STATES } from "./public-audit-v2-consent-control-vocabulary.js";
import {
  MAX_NOTICE_PROBE_COOKIES,
  MAX_NOTICE_PROBE_MS,
  MAX_NOTICE_PROBE_NAME_CHARS,
  NOTICE_PROBE_OPTIONS,
  type PublicAuditV2NoticeProbe,
} from "./public-audit-v2-notice-probe-types.js";
import {
  MAX_PREFERENCE_KEYS,
  PREFERENCE_CATEGORIES,
  PREFERENCE_GAPS,
  PREFERENCE_PERSISTENCES,
  PREFERENCE_KEY_SOURCES,
  type PreferenceKeyFinding,
} from "./public-audit-v2-preference-key-contract.js";

/** Nodos de control del DOM por carga: mismo tope que la proyección `reject_controls` de la captura de consentimiento. */
export const MAX_CONSENT_CONTROL_NODES = 512;
/** Caracteres del texto visible de un control. Solo para clasificar. */
export const MAX_CONSENT_CONTROL_TEXT_CHARS = 256;
/** Caracteres de un identificador DOM o de una clave de mecanismo. Nunca se publican. */
export const MAX_CONSENT_CONTROL_KEY_CHARS = 128;
/** Clases CSS por nodo del snapshot, y caracteres por clase. */
export const MAX_NOTICE_NODE_CLASSES = 32;
export const MAX_NOTICE_CLASS_CHARS = 64;
/** Caracteres de `id` y de `role` de un nodo del snapshot. */
export const MAX_NOTICE_ID_CHARS = 128;
export const MAX_NOTICE_ROLE_CHARS = 32;
/** Enlaces http(s) de la portada que se recogen para la política de cookies (3b-5a). Más de este número no se recoge. */
export const MAX_POLICY_LINK_CANDIDATES = 256;
export const MAX_POLICY_LINK_HREF_CHARS = 2048;
export const MAX_POLICY_LINK_TEXT_CHARS = 128;
/** Ubicación del enlace en la portada, según el criterio de la etapa de consentimiento. */
export const POLICY_LINK_LOCATIONS = ["notice", "footer", "other"] as const;
export type PublicAuditV2PolicyLinkLocation = (typeof POLICY_LINK_LOCATIONS)[number];
/** Caracteres de la etiqueta HTML de un nodo (`tag`). */
const TAG_PATTERN = /^[a-z][a-z0-9-]{0,31}$/u;

/**
 * Captura previa a elegir de una carga: snapshot acotado y nodos de control, o un fallo de lectura cerrado (T2b, tarea 2).
 * El fallo de lectura no falla la observación: la etapa lo recibe como `observation_read_failed` y el informe sigue.
 */
/**
 * Enlace de la portada para la lectura pasiva de la política de cookies (3b-5a). `href` es absoluto http(s), sin
 * consulta, sin fragmento y sin credenciales: lo elimina el ejecutor. `text` solo sirve para decidir si es candidato.
 */
export type PublicAuditV2PolicyLinkCandidate = {
  href: string;
  text: string;
  location: PublicAuditV2PolicyLinkLocation;
};

/**
 * Captura previa a elegir de una carga: snapshot acotado y nodos de control, o un fallo de lectura cerrado (T2b, tarea 2).
 * `policyLinks` ausente = los enlaces no se leyeron (tarea 3b-5a); un arreglo vacío es una portada sin enlaces.
 * El fallo de lectura no falla la observación: la etapa lo recibe como `observation_read_failed` y el informe sigue.
 */
export type PublicAuditV2ConsentStageCapture =
  | {
      snapshot: PublicAuditV2NoticeSnapshot;
      controlNodes: ReadonlyArray<PublicAuditV2ConsentControlNode>;
      policyLinks?: ReadonlyArray<PublicAuditV2PolicyLinkCandidate>;
      /** Sonda de aviso visible (bandera `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED`). Ausente con la bandera apagada. */
      noticeProbe?: PublicAuditV2NoticeProbe;
      /** Aviso casero superpuesto visto por sus señales combinadas. Ausente = no visto. */
      floatingCookieNotice?: true;
      /** Preferencias valoradas en la carga (CLAVES): nombres, dominios y códigos. Nunca valores. */
      preferenceKeys?: ReadonlyArray<PreferenceKeyFinding>;
      /** Recortes de una carga sin aviso. Solo si el worker los pidió (tiene clave). */
      visualEvidence?: PublicAuditV2VisualEvidenceCapture;
    }
  | { readFailure: "observation_read_failed" };

/** Códigos cerrados de incumplimiento de la captura. Nunca contienen valores observados. */
export const CONSENT_STAGE_CAPTURE_ISSUE_CODES = [
  "observation_consent_stage_capture_unexpected",
  "consent_stage_capture_invalid",
  "consent_stage_capture_limit_exceeded",
] as const;
export type ConsentStageCaptureIssueCode = (typeof CONSENT_STAGE_CAPTURE_ISSUE_CODES)[number];

const CAPTURE_REQUIRED_KEYS = ["snapshot", "controlNodes"] as const;
const CAPTURE_OPTIONAL_KEYS = ["policyLinks", "noticeProbe", "floatingCookieNotice", "preferenceKeys", "visualEvidence"] as const;
const NOTICE_PROBE_KEYS = ["status", "observedMs", "firstVisibleMs", "withoutScrolling", "options", "unclassifiedOverlay", "cookieFirstSeen"] as const;
const NOTICE_PROBE_COOKIE_KEYS = ["name", "domain", "atMs"] as const;
const PREFERENCE_KEY_KEYS = ["source", "name", "domain", "missing", "category", "persistence"] as const;
/** Mismo tope que los nombres de cookies y claves de la observación. */
const MAX_PREFERENCE_NAME_CHARS = 256;
const MAX_PREFERENCE_DOMAIN_CHARS = 253;
const POLICY_LINK_KEYS = ["href", "text", "location"] as const;
const READ_FAILURE_KEYS = ["readFailure"] as const;
const SNAPSHOT_KEYS = ["truncation", "tcfApiPresent", "scopes"] as const;
const NODE_REQUIRED_KEYS = ["tag"] as const;
const NODE_OPTIONAL_KEYS = ["id", "classes", "role", "ariaModal", "labelText", "children", "shadowRoot"] as const;
const CONTROL_REQUIRED_KEYS = ["role", "text"] as const;
const CONTROL_OPTIONAL_KEYS = ["domId", "mechanismKey", "consentContainer", "saveCategoryState", "measure"] as const;
const MEASURE_KEYS = ["box", "opacity", "visibility", "centerCovered"] as const;
const BOX_KEYS = ["x", "y", "width", "height"] as const;

type Issues = Set<ConsentStageCaptureIssueCode>;

/**
 * Devuelve los incumplimientos de una captura (vacío si es válida). No lanza y no corrige: un valor fuera de forma o de
 * límite se rechaza. Ausente (`undefined`) no es un incumplimiento: lo decide el llamador.
 */
export function consentStageCaptureIssues(value: unknown): ConsentStageCaptureIssueCode[] {
  const issues: Issues = new Set();
  if (isRecord(value) && hasExactKeys(value, READ_FAILURE_KEYS)) {
    return value.readFailure === "observation_read_failed" ? [] : ["consent_stage_capture_invalid"];
  }
  if (!isRecord(value) || !hasOnlyKeys(value, CAPTURE_REQUIRED_KEYS, CAPTURE_OPTIONAL_KEYS)) return ["consent_stage_capture_invalid"];
  checkSnapshot(value.snapshot, issues);
  checkControlNodes(value.controlNodes, issues);
  if (value.floatingCookieNotice !== undefined && value.floatingCookieNotice !== true) {
    issues.add("consent_stage_capture_invalid");
  }
  if (value.policyLinks !== undefined) checkPolicyLinks(value.policyLinks, issues);
  if (value.noticeProbe !== undefined) checkNoticeProbe(value.noticeProbe, issues);
  if (value.preferenceKeys !== undefined) checkPreferenceKeys(value.preferenceKeys, issues);
  if (value.visualEvidence !== undefined && !isVisualEvidenceCapture(value.visualEvidence)) issues.add("consent_stage_capture_invalid");
  return [...issues];
}

/** Sonda de aviso visible: forma exacta, instantes y listas acotados, opciones de la lista cerrada. */
function checkNoticeProbe(value: unknown, issues: Issues): void {
  if (!isRecord(value) || !hasOnlyKeys(value, NOTICE_PROBE_KEYS, ["firstLayer"]) ||
      (value.firstLayer !== undefined && !isNoticeFirstLayer(value.firstLayer))) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  const isMs = (v: unknown): boolean => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_NOTICE_PROBE_MS;
  const valid = (value.status === "read" || value.status === "failed") && isMs(value.observedMs) &&
    (value.firstVisibleMs === null || isMs(value.firstVisibleMs)) &&
    (value.withoutScrolling === null || typeof value.withoutScrolling === "boolean") && typeof value.unclassifiedOverlay === "boolean" &&
    Array.isArray(value.options) && value.options.every((o) => (NOTICE_PROBE_OPTIONS as readonly unknown[]).includes(o)) &&
    new Set(value.options).size === value.options.length &&
    (value.firstVisibleMs !== null || (value.withoutScrolling === null && value.options.length === 0));
  if (!valid || !Array.isArray(value.cookieFirstSeen)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.cookieFirstSeen.length > MAX_NOTICE_PROBE_COOKIES) issues.add("consent_stage_capture_limit_exceeded");
  for (const cookie of value.cookieFirstSeen) {
    if (!isRecord(cookie) || !hasExactKeys(cookie, NOTICE_PROBE_COOKIE_KEYS) || !isMs(cookie.atMs) ||
        typeof cookie.name !== "string" || typeof cookie.domain !== "string") {
      issues.add("consent_stage_capture_invalid");
    } else if (cookie.name.length > MAX_NOTICE_PROBE_NAME_CHARS || cookie.domain.length > MAX_NOTICE_PROBE_NAME_CHARS) {
      issues.add("consent_stage_capture_limit_exceeded");
    }
  }
}

function isNoticeFirstLayer(value: unknown): boolean {
  if (!isRecord(value) || !(PUBLISHED_CONSENT_NOTICE_REJECTION_V2 as readonly unknown[]).includes(value.rejection)) return false;
  const names = (PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2 as Record<string, readonly string[] | undefined>)[value.rejection as string];
  const contradicted = Object.hasOwn(value, "onlyNecessaryContradicted");
  return hasExactKeys(value, ["readComplete", "rejection", "acknowledgeOnly", ...(names === undefined ? [] : ["substitute"]),
    ...(contradicted ? ["onlyNecessaryContradicted"] : [])]) &&
    typeof value.readComplete === "boolean" && typeof value.acknowledgeOnly === "boolean" &&
    (names === undefined || names.includes(value.substitute as string)) &&
    (!contradicted || (value.onlyNecessaryContradicted === true && value.rejection === "clear"));
}

function checkPreferenceKeys(value: unknown, issues: Issues): void {
  if (!Array.isArray(value)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.length > MAX_PREFERENCE_KEYS) issues.add("consent_stage_capture_limit_exceeded");
  if (!value.every(isPreferenceKey)) issues.add("consent_stage_capture_invalid");
}

function isPreferenceKey(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, PREFERENCE_KEY_KEYS) &&
    (PREFERENCE_KEY_SOURCES as readonly unknown[]).includes(value.source) &&
    isBoundedText(value.name, MAX_PREFERENCE_NAME_CHARS, true) && isBoundedText(value.domain, MAX_PREFERENCE_DOMAIN_CHARS) &&
    Array.isArray(value.missing) && value.missing.every((gap) => (PREFERENCE_GAPS as readonly unknown[]).includes(gap)) &&
    (value.category === null || (PREFERENCE_CATEGORIES as readonly unknown[]).includes(value.category)) &&
    (PREFERENCE_PERSISTENCES as readonly unknown[]).includes(value.persistence);
}

/** Enlaces de la portada: arreglo acotado de candidatos http(s) absolutos, sin consulta, fragmento ni credenciales. */
function checkPolicyLinks(value: unknown, issues: Issues): void {
  if (!Array.isArray(value)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.length > MAX_POLICY_LINK_CANDIDATES) issues.add("consent_stage_capture_limit_exceeded");
  for (const link of value) checkPolicyLink(link, issues);
}

function checkPolicyLink(value: unknown, issues: Issues): void {
  if (!isRecord(value) || !hasExactKeys(value, POLICY_LINK_KEYS)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  const { href, text, location } = value;
  if (typeof href !== "string" || href.length > MAX_POLICY_LINK_HREF_CHARS) {
    issues.add("consent_stage_capture_limit_exceeded");
  } else if (!isCleanHttpUrl(href)) {
    issues.add("consent_stage_capture_invalid");
  }
  if (typeof text !== "string" || text.length > MAX_POLICY_LINK_TEXT_CHARS) issues.add("consent_stage_capture_limit_exceeded");
  if (!(POLICY_LINK_LOCATIONS as readonly unknown[]).includes(location)) issues.add("consent_stage_capture_invalid");
}

/** http(s) absoluta y sin consulta, fragmento ni credenciales: lo que el ejecutor deja pasar. */
function isCleanHttpUrl(href: string): boolean {
  try {
    const url = new URL(href);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.search === "" && url.hash === "" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

function checkSnapshot(value: unknown, issues: Issues): void {
  if (!isRecord(value) || !hasExactKeys(value, SNAPSHOT_KEYS)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.truncation !== null && !(PUBLIC_AUDIT_V2_NOTICE_TRUNCATION_REASONS as readonly unknown[]).includes(value.truncation)) {
    issues.add("consent_stage_capture_invalid");
  }
  if (typeof value.tcfApiPresent !== "boolean") issues.add("consent_stage_capture_invalid");
  if (!Array.isArray(value.scopes)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.scopes.length > MAX_NOTICE_SCOPES) issues.add("consent_stage_capture_limit_exceeded");
  if (!isSingleDocumentFirst(value.scopes)) issues.add("consent_stage_capture_invalid");
  const counter = { nodes: 0, maxDepth: 0 };
  for (const scope of value.scopes) checkScope(scope, counter, issues);
  if (counter.nodes > MAX_NOTICE_TREE_NODES) issues.add("consent_stage_capture_limit_exceeded");
  if (counter.maxDepth > MAX_NOTICE_DEPTH) issues.add("consent_stage_capture_limit_exceeded");
}

/** Exactamente un ámbito `document`, el primero; el resto son `frame` o `frame_inaccessible`. */
function isSingleDocumentFirst(scopes: readonly unknown[]): boolean {
  const first = scopes[0];
  if (!isRecord(first) || first.kind !== "document") return false;
  return scopes.slice(1).every((scope) => isRecord(scope) && (scope.kind === "frame" || scope.kind === "frame_inaccessible"));
}

function checkScope(value: unknown, counter: { nodes: number; maxDepth: number }, issues: Issues): void {
  if (!isRecord(value)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.kind === "frame_inaccessible") {
    if (!hasExactKeys(value, ["kind"])) issues.add("consent_stage_capture_invalid");
    return;
  }
  if ((value.kind !== "document" && value.kind !== "frame") || !hasExactKeys(value, ["kind", "nodes"]) || !Array.isArray(value.nodes)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  const scope = value as unknown as PublicAuditV2NoticeScope & { nodes: unknown[] };
  for (const node of scope.nodes) checkNode(node, 1, counter, issues);
}

/** Recorre el árbol (hijos y shadow DOM abierto) contando nodos y profundidad; el recuento alimenta el tope. */
function checkNode(value: unknown, depth: number, counter: { nodes: number; maxDepth: number }, issues: Issues): void {
  counter.nodes += 1;
  counter.maxDepth = Math.max(counter.maxDepth, depth);
  if (!isRecord(value) || !hasOnlyKeys(value, NODE_REQUIRED_KEYS, NODE_OPTIONAL_KEYS)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  const node = value as Partial<PublicAuditV2NoticeNode> & Record<string, unknown>;
  if (typeof node.tag !== "string" || !TAG_PATTERN.test(node.tag)) issues.add("consent_stage_capture_invalid");
  if (node.id !== undefined && !isBoundedText(node.id, MAX_NOTICE_ID_CHARS)) issues.add("consent_stage_capture_invalid");
  if (node.role !== undefined && !isBoundedText(node.role, MAX_NOTICE_ROLE_CHARS)) issues.add("consent_stage_capture_invalid");
  if (node.ariaModal !== undefined && typeof node.ariaModal !== "boolean") issues.add("consent_stage_capture_invalid");
  if (node.labelText !== undefined) {
    const label: unknown = node.labelText;
    if (typeof label !== "string" || /\p{Cc}/u.test(label)) issues.add("consent_stage_capture_invalid");
    else if (label.length > MAX_NOTICE_LABEL_CHARS) issues.add("consent_stage_capture_limit_exceeded");
  }
  if (node.classes !== undefined) checkClasses(node.classes, issues);
  for (const key of ["children", "shadowRoot"] as const) {
    const list = node[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      issues.add("consent_stage_capture_invalid");
      continue;
    }
    for (const child of list) checkNode(child, depth + 1, counter, issues);
  }
}

function checkClasses(value: unknown, issues: Issues): void {
  if (!Array.isArray(value)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.length > MAX_NOTICE_NODE_CLASSES) issues.add("consent_stage_capture_limit_exceeded");
  if (!value.every((entry) => isBoundedText(entry, MAX_NOTICE_CLASS_CHARS, true))) issues.add("consent_stage_capture_invalid");
}

function checkControlNodes(value: unknown, issues: Issues): void {
  if (!Array.isArray(value)) {
    issues.add("consent_stage_capture_invalid");
    return;
  }
  if (value.length > MAX_CONSENT_CONTROL_NODES) issues.add("consent_stage_capture_limit_exceeded");
  for (const node of value) {
    if (!isControlNode(node)) issues.add("consent_stage_capture_invalid");
  }
}

function isControlNode(value: unknown): value is PublicAuditV2ConsentControlNode {
  if (!isRecord(value) || !hasOnlyKeys(value, CONTROL_REQUIRED_KEYS, CONTROL_OPTIONAL_KEYS)) return false;
  if (!(PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES as readonly unknown[]).includes(value.role)) return false;
  if (!isBoundedText(value.text, MAX_CONSENT_CONTROL_TEXT_CHARS, true)) return false;
  if (value.domId !== undefined && value.domId !== null && !isBoundedText(value.domId, MAX_CONSENT_CONTROL_KEY_CHARS)) return false;
  if (value.mechanismKey !== undefined && value.mechanismKey !== null && !isBoundedText(value.mechanismKey, MAX_CONSENT_CONTROL_KEY_CHARS)) return false;
  if (value.consentContainer !== undefined && value.consentContainer !== null && typeof value.consentContainer !== "boolean") return false;
  if (value.saveCategoryState !== undefined && value.saveCategoryState !== null &&
      !(PUBLIC_AUDIT_V2_SAVE_CATEGORY_STATES as readonly unknown[]).includes(value.saveCategoryState)) return false;
  if (value.measure !== undefined && !isMeasure(value.measure)) return false;
  return true;
}

function isMeasure(value: unknown): boolean {
  if (!isRecord(value) || !hasExactKeys(value, MEASURE_KEYS)) return false;
  const box = value.box;
  return isRecord(box) && hasExactKeys(box, BOX_KEYS) && BOX_KEYS.every((key) => Number.isFinite(box[key])) &&
    typeof value.opacity === "number" && Number.isFinite(value.opacity) && value.opacity >= 0 && value.opacity <= 1 &&
    isBoundedText(value.visibility, MAX_CONSENT_CONTROL_KEY_CHARS, true) && typeof value.centerCovered === "boolean";
}

/** Texto de longitud acotada sin caracteres de control. `allowEmpty` permite cadena vacía (texto de control sin nombre). */
function isBoundedText(value: unknown, max: number, allowEmpty = false): value is string {
  return typeof value === "string" && value.length <= max && (allowEmpty || value.length > 0) && !/\p{Cc}/u.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function hasOnlyKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[]): boolean {
  return required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
}

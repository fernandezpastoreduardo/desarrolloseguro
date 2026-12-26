import { isPublicAuditAttemptedOnlyFindingV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { TRACKING_BEFORE_CHOICE_BY_NOTICE, KEY_POINT_BY_FINDING_CODE, FALLBACK_TODO, KEY_POINTS_COPY, PERSISTS_AFTER_REJECT, IDENTIFIER_AFTER_REJECT, SECURITY_HEADERS_POINT, SECURITY_HEADER_COPY } from "../../copy/key-points-copy.js";
import type { KeyPointText } from "../../copy/key-points-copy.js";
import { TRANSPARENCY_COPY, TRANSPARENCY_SIGNAL_TEXTS } from "../../copy/transparency-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { quoteRejectButton } from "./after-reject-wording.js";
import { rejectRequiresPayment, selectNoticeState } from "./notice-state.js";
import { securityHeaderFindingDescription } from "./security-header-state.js";
import { getFindingTitle } from "./findings-shared.js";

export type KeyPoint = {
  readonly id: string;
  readonly severity: "critical" | "grave" | "moderate" | "low";
  readonly tag: string;
  readonly title: string;
  readonly happens: string;
  readonly todo: string;
};

export type KeyPointNote = { readonly id: string; readonly title: string; readonly text: string };

export type KeyPointsModel = {
  /** Hechos de Transparencia: informativos, no son hallazgos ni cambian la nota. */
  readonly notes: readonly KeyPointNote[];
  readonly points: readonly KeyPoint[];
  /** Hechos acreditados que no caben en los tres primeros. */
  readonly omitted: number;
  /** Sin hechos acreditados: la frase que lo dice (completo o con partes sin comprobar). */
  readonly nothing: string | null;
};

const MAX_POINTS = 3;
const WEIGHTED_DIMENSIONS = ["privacy", "legal", "performance", "security"] as const;
const RANK = { critical: 0, grave: 1, moderate: 2, low: 3 } as const;

type Finding = PublicAuditReport["findings"][number];

/** Hasta tres puntos, del más grave al menos: los hechos acreditados con su «qué pasa» y «qué hacer» en llano. */
export function selectKeyPoints(report: PublicAuditReport): KeyPointsModel {
  const accredited = report.findings.filter(({ status }) => status === "accredited");
  const headers = accredited.filter(({ findingCode }) => findingCode in SECURITY_HEADER_COPY);
  const others = accredited.filter(({ findingCode }) => !(findingCode in SECURITY_HEADER_COPY));
  const points: KeyPoint[] = [...others.map((finding) => pointOf(finding, report)), ...(headers.length > 0 ? [headersPoint(report, headers)] : [])];
  points.sort((left, right) => RANK[left.severity] - RANK[right.severity]);
  if (points.length === 0) {
    return { points: [], omitted: 0, nothing: nothingSentence(report), notes: transparencyNotes(report) };
  }
  const shown = points.slice(0, MAX_POINTS);
  const omitted = points.slice(MAX_POINTS).reduce((total, point) => total + (point.id === "security-headers" ? headerCount(headers) : 1), 0);
  return { points: shown, omitted, nothing: null, notes: transparencyNotes(report) };
}

/** Desde qué número de socios se sube arriba: el primer tramo del criterio interno de `TR-C1`. */
const MANY_PARTNERS = 251;

function transparencyNotes(report: PublicAuditReport): KeyPointNote[] {
  const notes: KeyPointNote[] = [];
  if (rejectRequiresPayment(report)) {
    notes.push({ id: "paid-reject", title: KEY_POINTS_COPY.paidRejectTitle, text: TRANSPARENCY_SIGNAL_TEXTS["TR-B4"] });
  }
  const partners = shownPartners(report);
  if (partners !== null && partners >= MANY_PARTNERS) {
    notes.push({ id: "partners", title: KEY_POINTS_COPY.partnersTitle, text: TRANSPARENCY_COPY.partnerStatement(partners) });
  }
  return notes;
}

/** Manda la cifra que el aviso enseña a la persona; la cadena TC solo si no enseña ninguna. */
function shownPartners(report: PublicAuditReport): number | null {
  if (report.policyVersion !== "public-audit-published-report-v2") return null;
  const counts = report.transparencyMeasurement?.declaration?.partnerCounts;
  return report.consentNotice?.declaredPartners ?? counts?.panel ?? counts?.tcfString ?? null;
}

/** «Nada que corregir» solo con observación completa y sin partes pendientes (sin nota, provisional o dimensión sin evaluar). */
function nothingSentence(report: PublicAuditReport): string {
  if (report.coverage.essentialObservationStatus !== "complete") return KEY_POINTS_COPY.nothing.incomplete;
  return hasPendingParts(report) ? KEY_POINTS_COPY.nothing.pending : KEY_POINTS_COPY.nothing.complete;
}

function hasPendingParts(report: PublicAuditReport): boolean {
  const score = report.score as { state?: string; provisional?: boolean; dimensions?: Record<string, { status?: string }> };
  if (score.state === "not_evaluable" || score.provisional === true) return true;
  // Solo las dimensiones con peso: Transparencia y Accesibilidad sin evaluar no vuelven incompleto un informe.
  return WEIGHTED_DIMENSIONS.some((key) => score.dimensions?.[key]?.status === "not_evaluated");
}

function headerCount(headers: readonly Finding[]): number {
  return headers.length;
}

function pointOf(finding: Finding, report: PublicAuditReport): KeyPoint {
  const legal = finding.classification === "legal";
  const text = textOf(finding, report);
  return {
    id: finding.findingId,
    severity: finding.severity,
    tag: legal ? KEY_POINTS_COPY.legalTag : KEY_POINTS_COPY.technicalTag,
    title: text?.title ?? getFindingTitle(finding),
    happens: text?.happens ?? getFindingTitle(finding),
    todo: text?.todo ?? (legal ? FALLBACK_TODO.legal : FALLBACK_TODO.technical),
  };
}

function textOf(finding: Finding, report: PublicAuditReport): KeyPointText | undefined {
  if (finding.findingCode === "tracking_storage_before_choice") return TRACKING_BEFORE_CHOICE_BY_NOTICE[selectNoticeState(report)];
  if (finding.findingCode === "tracking_storage_persists_after_reject") {
    const point = PERSISTS_AFTER_REJECT(storageNoun(finding, report));
    return { ...point, happens: quoteRejectButton(point.happens, report) };
  }
  if (finding.findingCode === "tracking_identifier_after_reject") {
    const point = IDENTIFIER_AFTER_REJECT(recipientsOf(finding, report), isPublicAuditAttemptedOnlyFindingV1(finding, report.evidence));
    return { ...point, happens: quoteRejectButton(point.happens, report) };
  }
  return KEY_POINT_BY_FINDING_CODE[finding.findingCode];
}

/** Nombres de los destinatarios tal como el informe ya los publica antes de elegir; sin ellos no se nombra ninguno. */
function recipientsOf(finding: Finding, report: PublicAuditReport): string[] {
  const ids = new Set(report.evidence.flatMap((row) =>
    finding.evidenceRefs.includes(row.evidenceRef) && row.type === "identifier_transmission" ? [row.providerId] : []));
  const loads = "beforeChoiceConnections" in report ? report.beforeChoiceConnections?.loads ?? [] : [];
  const published = loads.flatMap(({ rows, stored }) => [...rows, ...stored]);
  return [...new Set(published.flatMap(({ providerId, provider }) =>
    providerId !== null && provider !== null && ids.has(providerId) ? [provider] : []))];
}

/** «cookies» solo si todas las filas observadas tras rechazar son cookies; si no está probado, «tecnologías». */
function storageNoun(finding: Finding, report: PublicAuditReport): "cookies" | "tecnologías" {
  const rows = report.evidence.filter((row) => finding.evidenceRefs.includes(row.evidenceRef) && row.phase === "rejected");
  return rows.length > 0 && rows.every((row) => row.type === "cookie") ? "cookies" : "tecnologías";
}

function headersPoint(report: PublicAuditReport, headers: readonly Finding[]): KeyPoint {
  const worst = headers.map(({ severity }) => severity).sort((left, right) => RANK[left] - RANK[right])[0]!;
  // H2: una cabecera que existe pero no protege no «falta por enviar»; se explica con el mismo texto que su detalle.
  const absent: string[] = [];
  const insufficient: string[] = [];
  for (const finding of headers) {
    const present = securityHeaderFindingDescription(report, finding, "").trim();
    if (present === "") absent.push(SECURITY_HEADER_COPY[finding.findingCode]!);
    else insufficient.push(present);
  }
  return {
    id: "security-headers",
    severity: worst,
    tag: KEY_POINTS_COPY.technicalTag,
    ...headerWording(absent.length, insufficient.length),
    happens: [...(absent.length > 0 ? [SECURITY_HEADERS_POINT.happens(absent)] : []), ...insufficient].join(" "),
  };
}

/** Título y acción según si las cabeceras faltan, existen sin proteger lo suficiente, o hay de las dos. */
function headerWording(absent: number, insufficient: number): { title: string; todo: string } {
  const copy = SECURITY_HEADERS_POINT;
  if (insufficient === 0) return { title: absent === 1 ? copy.titleOne : copy.titleMany(absent), todo: copy.todo };
  if (absent === 0) {
    return { title: insufficient === 1 ? copy.insufficientTitleOne : copy.insufficientTitleMany(insufficient), todo: copy.insufficientTodo };
  }
  return { title: copy.mixedTitle(absent + insufficient), todo: copy.mixedTodo };
}

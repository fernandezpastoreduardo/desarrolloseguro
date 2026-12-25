import { TRACKING_BEFORE_CHOICE_BY_NOTICE, KEY_POINT_BY_FINDING_CODE, FALLBACK_TODO, KEY_POINTS_COPY, SECURITY_HEADERS_POINT, SECURITY_HEADER_COPY } from "../../copy/key-points-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectNoticeState, type NoticeState } from "./notice-state.js";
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

export type KeyPointsModel = {
  readonly points: readonly KeyPoint[];
  /** Hechos acreditados que no caben en los tres primeros. */
  readonly omitted: number;
  /** Sin hechos acreditados: la frase que lo dice (completo o con partes sin comprobar). */
  readonly nothing: string | null;
};

const MAX_POINTS = 3;
const RANK = { critical: 0, grave: 1, moderate: 2, low: 3 } as const;

type Finding = PublicAuditReport["findings"][number];

/** Hasta tres puntos, del más grave al menos: los hechos acreditados con su «qué pasa» y «qué hacer» en llano. */
export function selectKeyPoints(report: PublicAuditReport): KeyPointsModel {
  const accredited = report.findings.filter(({ status }) => status === "accredited");
  const headers = accredited.filter(({ findingCode }) => findingCode in SECURITY_HEADER_COPY);
  const others = accredited.filter(({ findingCode }) => !(findingCode in SECURITY_HEADER_COPY));
  const points: KeyPoint[] = [...others.map((finding) => pointOf(finding, selectNoticeState(report))), ...(headers.length > 0 ? [headersPoint(report, headers)] : [])];
  points.sort((left, right) => RANK[left.severity] - RANK[right.severity]);
  if (points.length === 0) {
    return { points: [], omitted: 0, nothing: nothingSentence(report) };
  }
  const shown = points.slice(0, MAX_POINTS);
  const omitted = points.slice(MAX_POINTS).reduce((total, point) => total + (point.id === "security-headers" ? headerCount(headers) : 1), 0);
  return { points: shown, omitted, nothing: null };
}

/** «Nada que corregir» solo con observación completa y sin partes pendientes (sin nota, provisional o dimensión sin evaluar). */
function nothingSentence(report: PublicAuditReport): string {
  if (report.coverage.essentialObservationStatus !== "complete") return KEY_POINTS_COPY.nothing.incomplete;
  return hasPendingParts(report) ? KEY_POINTS_COPY.nothing.pending : KEY_POINTS_COPY.nothing.complete;
}

function hasPendingParts(report: PublicAuditReport): boolean {
  const score = report.score as { state?: string; provisional?: boolean; dimensions?: Record<string, { status?: string }> };
  if (score.state === "not_evaluable" || score.provisional === true) return true;
  // Solo las dimensiones que pesan en la nota; transparencia y accesibilidad (peso cero) no hacen incompleto el informe.
  return ["privacy", "legal", "performance", "security"].some((id) => score.dimensions?.[id]?.status === "not_evaluated");
}

function headerCount(headers: readonly Finding[]): number {
  return headers.length;
}

function pointOf(finding: Finding, notice: NoticeState): KeyPoint {
  const legal = finding.classification === "legal";
  const text = finding.findingCode === "tracking_storage_before_choice"
    ? TRACKING_BEFORE_CHOICE_BY_NOTICE[notice]
    : KEY_POINT_BY_FINDING_CODE[finding.findingCode];
  return {
    id: finding.findingId,
    severity: finding.severity,
    tag: legal ? KEY_POINTS_COPY.legalTag : KEY_POINTS_COPY.technicalTag,
    title: text?.title ?? getFindingTitle(finding),
    happens: text?.happens ?? getFindingTitle(finding),
    todo: text?.todo ?? (legal ? FALLBACK_TODO.legal : FALLBACK_TODO.technical),
  };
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
    title: headers.length === 1 ? SECURITY_HEADERS_POINT.titleOne : SECURITY_HEADERS_POINT.titleMany(headers.length),
    happens: [...(absent.length > 0 ? [SECURITY_HEADERS_POINT.happens(absent)] : []), ...insufficient].join(" "),
    todo: SECURITY_HEADERS_POINT.todo,
  };
}

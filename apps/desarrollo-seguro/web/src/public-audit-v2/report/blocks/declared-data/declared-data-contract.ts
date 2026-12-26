import { DECLARED_DATA_COPY } from "../../../copy/declared-data-copy.js";
import type { PublicAuditReport } from "../../report-block.js";

/**
 * Contrato opcional `transparencyMeasurement.declaredData`, acordado con el motor. Hoy no se publica: ausente, o con otra
 * forma, no se pinta nada. Cuando `core` lo declare y lo valide, estos tipos pasan a importarse de allí.
 */
export type DeclaredDataCode = keyof typeof DECLARED_DATA_COPY.items;
export type DeclaredDataSource = "notice" | "panel";

export type DeclaredData = {
  readonly status: "declared" | "none_recognized" | "unreadable" | "not_applicable";
  readonly reason: null | "no_notice" | "no_accept_option" | "notice_unread" | "time_limit" | "read_error";
  readonly sourcesRead: readonly DeclaredDataSource[];
  readonly sourcesNotRead: readonly { readonly source: DeclaredDataSource; readonly reason: "time_limit" | "read_error" | "not_offered" }[];
  readonly items: readonly {
    readonly code: DeclaredDataCode;
    readonly recipients: readonly ("partners" | "providers" | "third_parties" | "collaborators")[];
    readonly sources: readonly DeclaredDataSource[];
  }[];
};

const STATUSES: readonly string[] = ["declared", "none_recognized", "unreadable", "not_applicable"];

export function readDeclaredData(report: PublicAuditReport): DeclaredData | null {
  const measurement = "transparencyMeasurement" in report ? report.transparencyMeasurement : undefined;
  const value = (measurement as { declaredData?: Partial<DeclaredData> } | undefined)?.declaredData;
  if (value === undefined || value === null || !STATUSES.includes(value.status ?? "")) return null;
  return Array.isArray(value.items) && Array.isArray(value.sourcesNotRead) ? value as DeclaredData : null;
}

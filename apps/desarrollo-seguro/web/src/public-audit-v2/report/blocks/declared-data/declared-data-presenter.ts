import { DECLARED_DATA_COPY as COPY } from "../../../copy/declared-data-copy.js";
import type { PublicAuditReport } from "../../report-block.js";
import { readDeclaredData, type DeclaredDataCode } from "./declared-data-contract.js";

/** Cuántos datos se leen sin abrir «Ver todo». */
export const DECLARED_DATA_SHORT_LIST = 4;

/** Orden de pintado: ubicación, navegación e identificadores primero. */
const ORDER: readonly DeclaredDataCode[] = [
  "precise_location", "location", "browsing_data", "ip_address", "cookie_identifiers", "unique_identifiers",
  "device_identifiers", "device_characteristics", "devices_used", "interactions", "profile_data", "email", "phone",
  "name", "registration_data", "personal_data",
];

/**
 * Solo nombres de datos, sin citas ni destinatarios. Es un hecho de Transparencia: no es un hallazgo jurídico y no
 * cuenta para el tope de «Lo que debes saber».
 */
export type DeclaredDataModel = {
  readonly short: readonly string[];
  readonly rest: readonly string[];
  readonly total: number;
  /** Aviso de que puede faltar algo; `null` si se leyó todo lo ofrecido. */
  readonly incomplete: string | null;
};

export function selectDeclaredData(report: PublicAuditReport): DeclaredDataModel | null {
  const data = readDeclaredData(report);
  if (data?.status !== "declared") return null;
  const codes = new Set(data.items.map(({ code }) => code));
  const names = ORDER.filter((code) => codes.has(code)).map((code) => COPY.items[code]);
  if (names.length === 0) return null;
  const partial = data.sourcesNotRead.some(({ reason }) => reason === "time_limit" || reason === "read_error");
  return {
    short: names.slice(0, DECLARED_DATA_SHORT_LIST),
    rest: names.slice(DECLARED_DATA_SHORT_LIST),
    total: names.length,
    incomplete: partial ? COPY.incomplete : null,
  };
}

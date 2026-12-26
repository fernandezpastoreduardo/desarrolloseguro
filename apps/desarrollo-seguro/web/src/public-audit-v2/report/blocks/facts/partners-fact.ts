import { KEY_POINTS_COPY } from "../../../copy/key-points-copy.js";
import { TRANSPARENCY_COPY } from "../../../copy/transparency-copy.js";
import type { PublicAuditReport } from "../../report-block.js";
import type { KeyFact } from "./key-fact.js";

/** Desde qué número de socios se sube arriba: el primer tramo del criterio interno de `TR-C1`. */
const MANY_PARTNERS = 251;

/** (d) Muchos socios declarados. Manda la cifra que el aviso enseña a la persona; la cadena TC solo si no enseña ninguna. */
export function selectPartnersFact(report: PublicAuditReport): KeyFact | null {
  if (report.policyVersion !== "public-audit-published-report-v2") return null;
  const counts = report.transparencyMeasurement?.declaration?.partnerCounts;
  const partners = report.consentNotice?.declaredPartners ?? counts?.panel ?? counts?.tcfString ?? null;
  if (partners === null || partners < MANY_PARTNERS) return null;
  return {
    id: "partners", pictogram: "globe", tag: null,
    title: KEY_POINTS_COPY.partnersTitle, sentences: [TRANSPARENCY_COPY.partnerStatement(partners)],
  };
}

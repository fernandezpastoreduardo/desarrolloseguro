import { KEY_POINTS_COPY, SECURITY_HEADER_CODES, SECURITY_HEADERS_POINT } from "../../../copy/key-points-copy.js";
import type { PublicAuditReport } from "../../report-block.js";
import { selectPlainFindingText } from "../finding-plain-text.js";
import { getFindingTitle } from "../findings-shared.js";
import { securityHeaderFindingDescription } from "../security-header-state.js";
import type { KeyFact } from "./key-fact.js";

type Finding = PublicAuditReport["findings"][number];

/** `findings`: cuántos hallazgos resume la tarjeta (las cabeceras van juntas en una). */
export type TechnicalFact = KeyFact & { readonly findings: number };

const RANK = { critical: 0, grave: 1, moderate: 2, low: 3 } as const;

/** (e) Hallazgos técnicos acreditados, del más grave al menos, solo con su título: el detalle, con siglas, va abajo. */
export function selectTechnicalFacts(report: PublicAuditReport): TechnicalFact[] {
  const accredited = report.findings.filter(({ status, classification }) => status === "accredited" && classification !== "legal");
  const headers = accredited.filter(({ findingCode }) => SECURITY_HEADER_CODES.includes(findingCode));
  const points = accredited.filter((finding) => !headers.includes(finding)).map((finding) => ({
    rank: RANK[finding.severity],
    fact: fact(finding.findingId, selectPlainFindingText(finding, report)?.title ?? getFindingTitle(finding), 1),
  }));
  if (headers.length > 0) {
    points.push({
      rank: Math.min(...headers.map(({ severity }) => RANK[severity])) as 0 | 1 | 2 | 3,
      fact: fact("security-headers", headersTitle(report, headers), headers.length),
    });
  }
  return points.sort((left, right) => left.rank - right.rank).map(({ fact: point }) => point);
}

function fact(id: string, title: string, findings: number): TechnicalFact {
  return { id, pictogram: "shield", tag: KEY_POINTS_COPY.technicalTag, title, sentences: [], findings };
}

/** H2: una cabecera que existe pero no protege no «falta». */
function headersTitle(report: PublicAuditReport, headers: readonly Finding[]): string {
  const insufficient = headers.filter((finding) => securityHeaderFindingDescription(report, finding, "").trim() !== "").length;
  const absent = headers.length - insufficient;
  const copy = SECURITY_HEADERS_POINT;
  if (insufficient === 0) return absent === 1 ? copy.titleOne : copy.titleMany(absent);
  if (absent === 0) return insufficient === 1 ? copy.insufficientTitleOne : copy.insufficientTitleMany(insufficient);
  return copy.mixedTitle(headers.length);
}

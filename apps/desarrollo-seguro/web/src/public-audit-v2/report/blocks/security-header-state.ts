import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { PublicAuditReport } from "../report-block.js";
import { SECURITY_HEADER_STATE_COPY as COPY } from "../../copy/security-header-state-copy.js";
import type { ReportFinding } from "./findings-shared.js";

export type SecurityHeaderStateV1 = keyof typeof COPY.states;

type HeadersRow = Extract<PublicAuditPublishedReportV2["evidence"][number], { type: "headers" }>;

/** `applicable` si cumple; si no, `absent` o `present_not_effective` según la presencia medida (`unknown_presence` sin dato). */
export function securityHeaderState(applicable: boolean, present: boolean | undefined): SecurityHeaderStateV1 {
  if (applicable) return "applicable";
  if (present === undefined) return "unknown_presence";
  return present ? "present_not_effective" : "absent";
}

export type SecurityHeaderFindingText = { title: string | null; extra: string | null };

/**
 * Ajuste de título y descripción de un hallazgo de cabecera cuando la cabecera sí existe. `null` si el hallazgo no es de
 * cabecera, si no hay presencia medida o si la cabecera no existe (valen los textos del catálogo).
 */
export function securityHeaderFindingText(report: PublicAuditReport, finding: ReportFinding): SecurityHeaderFindingText | null {
  const kind = FINDING_KIND[finding.findingCode];
  if (kind === undefined) return null;
  const rows = ("evidence" in report ? report.evidence : [])
    .filter((row): row is HeadersRow => row.type === "headers" && finding.evidenceRefs.includes(row.evidenceRef));
  const row = rows.find((candidate) => kind === "csp" ? candidate.cspPresent === true
    : kind === "hsts" ? candidate.hstsPresent === true : candidate.referrerPolicyPresent === true);
  if (row === undefined) return null;
  if (kind === "csp") return { title: null, extra: describeCspPolicy(row) };
  return { title: COPY[kind].title, extra: null };
}

export function securityHeaderFindingDescription(report: PublicAuditReport, finding: ReportFinding, catalogDescription: string): string {
  const adjusted = securityHeaderFindingText(report, finding);
  if (adjusted === null) return catalogDescription;
  const kind = FINDING_KIND[finding.findingCode];
  return kind === "csp" ? `${catalogDescription} ${adjusted.extra}` : COPY[kind as "hsts" | "referrerPolicy"].description;
}

const FINDING_KIND: Record<string, "hsts" | "referrerPolicy" | "csp" | undefined> = {
  security_header_hsts_absent: "hsts",
  security_header_referrer_policy_absent: "referrerPolicy",
  security_header_csp_absent: "csp",
};

function describeCspPolicy(row: HeadersRow): string {
  const names = (row.cspDirectives ?? "").split(",").filter((name) => name !== "");
  if (names.length === 0) return `${COPY.csp.existsPrefix} ${COPY.csp.noDirectives}`;
  if (names.length === 1 && names[0] === "frame-ancestors") return `${COPY.csp.existsPrefix} ${COPY.csp.onlyFraming}`;
  return `${COPY.csp.existsPrefix} ${names.join(", ")}; ${COPY.csp.notStrict}`;
}

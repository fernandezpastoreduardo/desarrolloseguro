import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityMeasurementV1,
  PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_REFERENCES_V1 } from "@desarrolloseguro/core/public-audit-accessibility-limits-v1";
import {
  ACCESSIBILITY_APPROVED_COPY,
  ACCESSIBILITY_D18_APPROVED_COPY,
  ACCESSIBILITY_LAMINA_COPY,
  ACCESSIBILITY_TECHNICAL_COPY,
} from "../../copy/accessibility-copy.js";
import type { ReportStateId } from "../../copy/report-state-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { formatObservedAt, issueText, issueTiles, type AccessibilityTile } from "./accessibility-text.js";

/** Posición del bloque en la lectura (spec §6.2). */
export const ACCESSIBILITY_BLOCK_ORDER = 110;

const PROFILE_ORDER: readonly PublicAuditAccessibilityProfileV1[] = ["mobile", "desktop"];

export type AccessibilityFact =
  | {
      kind: "issue";
      code: PublicAuditAccessibilityCheckCodeV1;
      title: string;
      text: string;
      /** Nota literal de la comprobación (solo enlaces y botones). */
      note: string | null;
      tiles: AccessibilityTile[];
      reference: string;
    }
  | { kind: "not-evaluated"; code: PublicAuditAccessibilityCheckCodeV1; name: string; criterion: string; noticeCovering: boolean };

export type AccessibilityProfile = {
  profile: PublicAuditAccessibilityProfileV1;
  name: string;
  /** Q5: «No medido» por perfil. */
  state: Extract<ReportStateId, "measured" | "not-measured">;
  /** A9: solo en perfiles medidos; un intento fallido no se publica como una medición realizada. */
  observedAt: string | null;
  observedAtText: string | null;
  /** Solo incidencias confirmadas y comprobaciones «No evaluada» (Q1), en el orden de la lista cerrada. */
  facts: AccessibilityFact[];
  /** A4 cuando el perfil tiene al menos una comprobación evaluada y ninguna incidencia; si no, `null` (A3, A5 y A6). */
  note: string | null;
};

export type AccessibilityTechnicalCheck = {
  /** Identificador de fila (no se publica). */
  code: string;
  check: string;
  state: string;
  variant: string;
  counts: string;
  reference: string;
};

export type AccessibilityTechnicalProfile = {
  profile: PublicAuditAccessibilityProfileV1;
  fields: { label: string; value: string }[];
  checks: AccessibilityTechnicalCheck[];
};

export type AccessibilityModel = {
  /** Medido (ambos perfiles), Incompleto (uno) o No medido (ninguno). */
  state: Extract<ReportStateId, "measured" | "incomplete" | "not-measured">;
  /** Texto global aprobado «sin incidencias»; `null` si alguno de los perfiles no lo permite. */
  globalNoIssues: string | null;
  profiles: AccessibilityProfile[];
  technical: AccessibilityTechnicalProfile[];
};

function isV2WithAccessibility(report: PublicAuditReport): report is PublicAuditReport & { accessibilityMeasurements: PublicAuditAccessibilityMeasurementV1[] } {
  return "accessibilityMeasurements" in report && Array.isArray(report.accessibilityMeasurements);
}

function buildFact(check: PublicAuditAccessibilityMeasurementV1["checks"][number]): AccessibilityFact | null {
  if (check.state === "no_issue_published") return null;
  if (check.state === "not_evaluated") {
    return {
      kind: "not-evaluated",
      code: check.code,
      name: ACCESSIBILITY_D18_APPROVED_COPY.checkNames[check.code],
      criterion: ACCESSIBILITY_D18_APPROVED_COPY.checkCriteria[check.code],
      noticeCovering: check.cause === "notice_covering_page",
    };
  }
  const approved = ACCESSIBILITY_APPROVED_COPY.checks[check.code];
  return {
    kind: "issue",
    code: check.code,
    title: approved.title,
    text: issueText(check),
    note: "note" in approved ? approved.note : null,
    tiles: issueTiles(check),
    reference: approved.reference,
  };
}

/**
 * Texto por perfil (A4, dictamen n.º 18): solo con un perfil medido, sin incidencias confirmadas y con al menos una
 * comprobación evaluada. Los candidatos no confirmados no se distinguen en el contrato (`no_issue_published` los incluye):
 * no se publica nada sobre pendientes (A5, hueco del motor) y no se infiere de `noIssuesPublished`.
 */
function profileNote(row: PublicAuditAccessibilityMeasurementV1, facts: AccessibilityFact[]): string | null {
  if (row.status !== "measured" || facts.some((fact) => fact.kind === "issue")) return null;
  return row.checks.some((check) => check.state === "no_issue_published") ? ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents : null;
}

const T = ACCESSIBILITY_TECHNICAL_COPY;

function countsText(counts: Record<string, number> | null): string {
  if (counts === null) return T.noData;
  return Object.entries(counts).map(([key, value]) => `${T.countKeys[key] ?? key}: ${value}`).join(" · ");
}

function buildTechnical(row: PublicAuditAccessibilityMeasurementV1): AccessibilityTechnicalProfile {
  const fields = [
    { label: T.fields.measurementVersion, value: row.measurementVersion },
    { label: T.fields.referenceVersion, value: row.referenceVersion },
    { label: T.fields.status, value: T.statuses[row.status] },
    // A9: la fecha de un intento fallido no se muestra como una medición realizada.
    ...(row.status === "measured" ? [{ label: T.fields.observedAt, value: row.observedAt }] : []),
    { label: T.fields.noIssuesPublished, value: row.noIssuesPublished ? T.yes : T.no },
  ];
  return {
    profile: row.profile,
    fields,
    checks: row.checks.map((check) => ({
      code: check.code,
      check: ACCESSIBILITY_D18_APPROVED_COPY.checkNames[check.code],
      state: T.states[check.state],
      variant: check.variant === null ? T.noData : T.variants[check.variant],
      counts: countsText(check.counts),
      reference: PUBLIC_AUDIT_ACCESSIBILITY_CHECK_REFERENCES_V1[check.code]
        .map(({ criterion, level }) => `${criterion} ${level}`)
        .join(" · "),
    })),
  };
}

function blockState(rows: PublicAuditAccessibilityMeasurementV1[]): AccessibilityModel["state"] {
  const measured = rows.filter((row) => row.status === "measured").length;
  if (measured === rows.length) return "measured";
  return measured === 0 ? "not-measured" : "incomplete";
}

/** Presentador puro del bloque. Sin `accessibilityMeasurements` (o lista vacía) devuelve `null`: el bloque no se pinta. */
export function selectAccessibility(report: PublicAuditReport): AccessibilityModel | null {
  if (!isV2WithAccessibility(report) || report.accessibilityMeasurements.length === 0) return null;
  const rows = PROFILE_ORDER.flatMap((profile) => report.accessibilityMeasurements.filter((row) => row.profile === profile));
  if (rows.length === 0) return null;
  const globalShown = rows.every((row) => row.status === "measured" && row.noIssuesPublished);
  return {
    state: blockState(rows),
    globalNoIssues: globalShown ? ACCESSIBILITY_APPROVED_COPY.noIssues : null,
    profiles: rows.map((row) => {
      const facts = row.status === "measured" ? row.checks.flatMap((check) => buildFact(check) ?? []) : [];
      return {
        profile: row.profile,
        name: ACCESSIBILITY_LAMINA_COPY.profiles[row.profile],
        state: row.status === "measured" ? "measured" : "not-measured",
        observedAt: row.status === "measured" ? row.observedAt : null,
        observedAtText: row.status === "measured" ? formatObservedAt(row.observedAt) : null,
        facts,
        note: profileNote(row, facts),
      };
    }),
    technical: rows.map(buildTechnical),
  };
}

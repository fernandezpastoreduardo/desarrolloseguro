import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityMeasurementV1,
  PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_REFERENCES_V1 } from "@desarrolloseguro/core/public-audit-accessibility-limits-v1";
import {
  ACCESSIBILITY_APPROVED_COPY,
  ACCESSIBILITY_LAMINA_COPY,
  ACCESSIBILITY_PROVISIONAL_COPY,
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
  | { kind: "not-evaluated"; code: PublicAuditAccessibilityCheckCodeV1; name: string };

export type AccessibilityProfile = {
  profile: PublicAuditAccessibilityProfileV1;
  name: string;
  /** Q5: «No medido» por perfil. */
  state: Extract<ReportStateId, "measured" | "not-measured">;
  observedAt: string;
  observedAtText: string;
  /** Solo incidencias confirmadas y comprobaciones «No evaluada» (Q1), en el orden de la lista cerrada. */
  facts: AccessibilityFact[];
  /** A3, A4 o A5 según el caso; `null` cuando no corresponde ningún texto por perfil (A6). */
  note: string | null;
};

export type AccessibilityTechnicalCheck = {
  code: string;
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
    return { kind: "not-evaluated", code: check.code, name: ACCESSIBILITY_PROVISIONAL_COPY.checkNames[check.code] };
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
 * Texto por perfil. A6: con el texto global ya publicado no hay texto por perfil. Un perfil medido sin hechos y con
 * `noIssuesPublished` falso solo puede deberse a un candidato no confirmado (A5): el contrato no lo publica como incidencia.
 */
function profileNote(row: PublicAuditAccessibilityMeasurementV1, facts: AccessibilityFact[], globalShown: boolean): string | null {
  if (row.status !== "measured" || globalShown) return null;
  if (facts.length > 0) {
    return facts.length < row.checks.length ? ACCESSIBILITY_PROVISIONAL_COPY.restWithoutIncidents : null;
  }
  return row.noIssuesPublished ? ACCESSIBILITY_PROVISIONAL_COPY.profileWithoutIncidents : ACCESSIBILITY_PROVISIONAL_COPY.unconfirmedCandidate;
}

function buildTechnical(row: PublicAuditAccessibilityMeasurementV1): AccessibilityTechnicalProfile {
  return {
    profile: row.profile,
    fields: [
      { label: "measurementVersion", value: row.measurementVersion },
      { label: "referenceVersion", value: row.referenceVersion },
      { label: "status", value: row.status },
      { label: "observedAt", value: row.observedAt },
      { label: "noIssuesPublished", value: String(row.noIssuesPublished) },
    ],
    checks: row.checks.map((check) => ({
      code: check.code,
      state: check.state,
      variant: check.variant ?? "null",
      counts: check.counts === null ? "null" : JSON.stringify(check.counts),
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
        observedAt: row.observedAt,
        observedAtText: formatObservedAt(row.observedAt),
        facts,
        note: profileNote(row, facts, globalShown),
      };
    }),
    technical: rows.map(buildTechnical),
  };
}

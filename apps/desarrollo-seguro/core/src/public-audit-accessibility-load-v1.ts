/**
 * Contrato interno de una carga de comprobación de accesibilidad: resultado y evidencia mínima (spec «Evidencia interna
 * y minimización»). Nunca se publica tal cual: el informe público solo muestra el estado combinado. Solo tipos.
 * La validación vive en `public-audit-accessibility-load-parser-v1.ts`.
 */
import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityLoadStateV1,
  PublicAuditAccessibilityProfileV1,
} from "./public-audit-accessibility-measurement-v1.js";
import type { PublicAuditAccessibilityReasonCodeV1 } from "./public-audit-accessibility-limits-v1.js";

/** Elemento que justifica un candidato: solo identificación técnica, sin valores de atributos. */
export type PublicAuditAccessibilityCandidateElementV1 = {
  tag: string;
  position: number;
  attributeNames: string[];
};

export type PublicAuditAccessibilityCandidateV1 = {
  element: PublicAuditAccessibilityCandidateElementV1;
  /** Fragmento mínimo del DOM o del árbol de accesibilidad, acotado. */
  fragment: string;
};

/** Captura recortada opcional, solo si es útil para la revisión humana. Caduca a los 30 días. */
export type PublicAuditAccessibilityScreenshotV1 = {
  ref: string;
  retainUntil: string;
} | null;

/** Evidencia de una comprobación en una carga concreta (perfil y número de carga). */
export type PublicAuditAccessibilityEvidenceV1 = {
  ruleCode: PublicAuditAccessibilityCheckCodeV1;
  engineVersion: string;
  requestedUrl: string;
  finalUrl: string;
  measuredAt: string;
  browser: { name: string; version: string };
  profile: PublicAuditAccessibilityProfileV1;
  viewport: { width: number; height: number };
  loadNumber: 1 | 2 | 3;
  /** Estado del consentimiento observado sin interacción, como código cerrado técnico. */
  consentState: string;
  candidates: PublicAuditAccessibilityCandidateV1[];
  screenshot: PublicAuditAccessibilityScreenshotV1;
};

/** Resultado de una comprobación en una carga. `candidates` solo tiene elementos en `evaluated_issue`. */
export type PublicAuditAccessibilityLoadResultV1 = {
  state: PublicAuditAccessibilityLoadStateV1;
  reasonCode: PublicAuditAccessibilityReasonCodeV1 | null;
  evidence: PublicAuditAccessibilityEvidenceV1;
};

import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 } from "./public-audit-tracker-storage-legal-basis-v1.js";
import { isPurposeUndeterminedStorageNameV1 } from "./public-audit-tracker-storage-purpose-undetermined-v1.js";

/**
 * Regla A (`tracker_storage_before_choice_v1`): una cookie o clave de almacenamiento reconocida por el catálogo
 * curado con finalidad no necesaria (analytics, advertising, heatmap, social), medida antes de cualquier elección.
 * Un hallazgo legal acreditado por proveedor. Las filas `seed` y las no reconocidas no generan hallazgo.
 */
export const PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1 = "tracker_storage_before_choice_v1" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1 = "tracking_storage_before_choice" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_NON_NECESSARY_CATEGORIES_V1 = [
  "analytics", "advertising", "heatmap", "social",
] as const;

/**
 * Proveedores curados que NO generan hallazgo acreditado aunque su categoría sea no necesaria (decisión del
 * desarrollador, 2026-12-17: ante la duda de exención, sin infracción hasta la revisión jurídica):
 * - `google-tag-manager`: contenedor de etiquetas; su presencia no prueba la finalidad de lo que carga.
 * - `matomo-cloud`: medición de audiencia que puede configurarse de forma anónima y exenta del consentimiento.
 * Sus filas siguen publicándose como hechos medidos; solo se excluye el hallazgo legal.
 */
export const PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 = [
  "google-tag-manager", "matomo-cloud",
] as const;

type MeasuredEvidenceV1 = PublicAuditRunV2["deterministicMeasurements"]["evidence"][number];

export type PublicAuditTrackerStorageProviderV1 = {
  providerId: string;
  /** Filas cookie/web_storage del proveedor en todas las ramas donde aparecen antes de elegir. */
  evidenceRefs: string[];
};

/**
 * Returns the curated provider a measured row attributes to a non-necessary tracking purpose before any choice,
 * or null. Only `cookie` and `web_storage` rows of `before_consent`/`initial` can qualify.
 */
export function trackerStorageProviderIdV1(evidence: MeasuredEvidenceV1): string | null {
  if (evidence.phase !== "before_consent" || evidence.checkpoint !== "initial") return null;
  return recognizedNonNecessaryTrackerProviderIdV1(evidence);
}

/**
 * Criterio de reconocimiento compartido por las reglas posteriores al rechazo: reconocimiento curado de una categoría
 * no necesaria, sin proveedor exento. No mira tipo de fila, fase ni rama; cada regla fija su propio filtro.
 */
export function recognizedNonNecessaryProviderIdForRecognitionV1(
  recognition: { origin: string; providerId: string | null; category: string } | null,
): string | null {
  if (recognition === null || recognition.origin !== "curated" || recognition.providerId === null) return null;
  if ((PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 as readonly string[]).includes(recognition.providerId)) return null;
  return (PUBLIC_AUDIT_TRACKER_STORAGE_NON_NECESSARY_CATEGORIES_V1 as readonly string[]).includes(recognition.category)
    ? recognition.providerId
    : null;
}

/**
 * Criterio de reconocimiento de una fila `cookie` o `web_storage`. Lo usan la regla A y la regla de almacenamiento
 * tras rechazar; no mira fase ni rama. Excluye los nombres de finalidad no determinada del proveedor
 * (`PUBLIC_AUDIT_TRACKER_STORAGE_PURPOSE_UNDETERMINED_NAMES_V1`): la fila sigue medida, pero no genera hallazgo.
 */
export function recognizedNonNecessaryTrackerProviderIdV1(evidence: MeasuredEvidenceV1): string | null {
  if (evidence.kind !== "cookie" && evidence.kind !== "web_storage") return null;
  const providerId = recognizedNonNecessaryProviderIdForRecognitionV1(evidence.recognition);
  if (providerId === null) return null;
  const name = evidence.kind === "cookie" ? evidence.name : evidence.keyName;
  return isPurposeUndeterminedStorageNameV1(providerId, name) ? null : providerId;
}

/** Groups qualifying rows by provider, in provider order. A provider with rows in one branch alone still qualifies. */
export function collectPublicAuditTrackerStorageProvidersV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
): PublicAuditTrackerStorageProviderV1[] {
  const byProvider = new Map<string, string[]>();
  for (const evidence of run.deterministicMeasurements.evidence) {
    const providerId = trackerStorageProviderIdV1(evidence);
    if (providerId === null) continue;
    const refs = byProvider.get(providerId) ?? [];
    if (!refs.includes(evidence.evidenceRef)) refs.push(evidence.evidenceRef);
    byProvider.set(providerId, refs);
  }
  return [...byProvider.keys()].sort(compareText).map((providerId) => ({
    providerId,
    evidenceRefs: [...byProvider.get(providerId)!],
  }));
}

/** Builds the accredited legal finding for one provider's measured rows. Rule B is not implemented here. */
export function buildPublicAuditTrackerStorageFindingV1(
  findingId: string,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1,
    classification: "legal",
    phase: "before_consent",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
    legalBasisRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
  };
}

/** Produces one accredited legal finding per provider that qualifies; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  findingIdFor: (providerId: string) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerStorageProvidersV1(run).map(({ providerId, evidenceRefs }) =>
    buildPublicAuditTrackerStorageFindingV1(findingIdFor(providerId), evidenceRefs));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

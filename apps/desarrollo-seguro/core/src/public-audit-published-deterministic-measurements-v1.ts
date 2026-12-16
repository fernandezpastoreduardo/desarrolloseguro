import type {
  PublicAuditDeterministicEvidenceV1,
  PublicAuditDeterministicMeasurementsV1,
} from "./public-audit-deterministic-measurements-v1.js";
import type { PublicAuditBrowserBeforeChoiceEvidenceV1 } from "./public-audit-browser-before-choice-measurements-v1.js";
import type { PublicAuditPublishedTrackerRecognitionV1, PublicAuditTrackerRecognitionV2 } from "./public-audit-tracker-recognition-v2.js";
import { publishStorageKeyNamesInMeasurementsV1 } from "./public-audit-unrecognized-storage-key-labels-v1.js";

/**
 * Forma publicada de la medición determinista (informe V2). Dos diferencias respecto de la interna:
 * - el reconocimiento de rastreador pierde `catalogVersion`, que queda solo en la medición interna del run;
 * - las claves de almacenamiento no reconocidas aparecen como etiqueta (ver `public-audit-unrecognized-storage-key-labels-v1`).
 * La validación causal interna sigue usando la medición completa del run.
 */

type BrowserKindV1 = PublicAuditBrowserBeforeChoiceEvidenceV1["kind"];

type PublishedBrowserEvidenceV1<T> = T extends { kind: BrowserKindV1 }
  ? Omit<T, "recognition"> & { recognition: PublicAuditPublishedTrackerRecognitionV1 | null }
  : T;

export type PublicAuditPublishedDeterministicEvidenceV1 = PublishedBrowserEvidenceV1<PublicAuditDeterministicEvidenceV1>;

export type PublicAuditPublishedDeterministicMeasurementsV1 = Omit<PublicAuditDeterministicMeasurementsV1, "evidence"> & {
  evidence: PublicAuditPublishedDeterministicEvidenceV1[];
};

const BROWSER_KINDS: ReadonlySet<string> = new Set<BrowserKindV1>(["cookie", "web_storage", "third_party_request"]);

/** Copia publicable de la medición: sin `catalogVersion` y con las claves no reconocidas etiquetadas. */
export function publishDeterministicMeasurementsV1(
  measurements: PublicAuditDeterministicMeasurementsV1,
): PublicAuditPublishedDeterministicMeasurementsV1 {
  const labeled = publishStorageKeyNamesInMeasurementsV1(measurements);
  return {
    ...labeled,
    evidence: labeled.evidence.map(publishEvidenceRow),
  };
}

function publishEvidenceRow(row: PublicAuditDeterministicEvidenceV1): PublicAuditPublishedDeterministicEvidenceV1 {
  if (!BROWSER_KINDS.has(row.kind)) return row as PublicAuditPublishedDeterministicEvidenceV1;
  const browser = row as Extract<PublicAuditDeterministicEvidenceV1, { kind: BrowserKindV1 }>;
  return { ...browser, recognition: publishedRecognition(browser.recognition) } as PublicAuditPublishedDeterministicEvidenceV1;
}

/** Drops `catalogVersion`; the coherence rules were already enforced when the internal recognition was parsed. */
function publishedRecognition(recognition: PublicAuditTrackerRecognitionV2 | null): PublicAuditPublishedTrackerRecognitionV1 | null {
  if (recognition === null) return null;
  return { origin: recognition.origin, providerId: recognition.providerId, category: recognition.category };
}

/**
 * Evidencia visual de la primera capa (spec `public-audit-v2-visual-evidence.md`). Módulo puro: dice cuándo la ausencia de
 * mecanismo está acreditada en las dos cargas y valida lo único que el informe publica de las imágenes: sus hashes.
 */

export const PUBLIC_AUDIT_VISUAL_EVIDENCE_VERSION_V1 = "public-audit-visual-evidence-v1" as const;
export const PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1 = ["bottom", "center"] as const;
export type PublicAuditVisualEvidenceRegionV1 = (typeof PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1)[number];
export type PublicAuditVisualEvidenceLoadNumberV1 = 1 | 2;

/** Lo que el cálculo de la nota necesita saber de cada carga. */
export type PublicAuditVisualAbsenceEvidenceV1 = {
  readonly loads: readonly {
    readonly load: PublicAuditVisualEvidenceLoadNumberV1;
    /** Se vio una capa que podría hacer de aviso (dictamen 44 §3). */
    readonly equivalentLayer: boolean;
    /** Imágenes que se van a conservar cifradas. */
    readonly images: readonly { readonly region: PublicAuditVisualEvidenceRegionV1; readonly sha256: string }[];
  }[];
};

export type PublicAuditPublishedVisualEvidenceV1 = {
  readonly version: typeof PUBLIC_AUDIT_VISUAL_EVIDENCE_VERSION_V1;
  readonly images: readonly {
    readonly load: PublicAuditVisualEvidenceLoadNumberV1;
    readonly region: PublicAuditVisualEvidenceRegionV1;
    readonly sha256: string;
  }[];
};

const SHA256 = /^[0-9a-f]{64}$/u;
const INVALID = "public_audit_visual_evidence_invalid";

/** Acreditada solo con las cargas 1 y 2, cada una sin capa equivalente y con sus dos recortes. */
export function accreditsVisualAbsenceV1(evidence: PublicAuditVisualAbsenceEvidenceV1 | undefined): boolean {
  if (evidence === undefined || evidence.loads.length !== 2) return false;
  return ([1, 2] as const).every((number) => evidence.loads.some((load) => load.load === number && !load.equivalentLayer &&
    load.images.length === PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1.length &&
    PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1.every((region) =>
      load.images.some((image) => image.region === region && SHA256.test(image.sha256)))));
}

/** Solo los hashes; el llamador comprueba antes que la evidencia acredita. */
export function publishVisualEvidenceV1(evidence: PublicAuditVisualAbsenceEvidenceV1): PublicAuditPublishedVisualEvidenceV1 {
  return parsePublicAuditPublishedVisualEvidenceV1({
    version: PUBLIC_AUDIT_VISUAL_EVIDENCE_VERSION_V1,
    images: [...evidence.loads].sort((left, right) => left.load - right.load).flatMap((load) =>
      PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1.map((region) =>
        ({ load: load.load, region, sha256: load.images.find((image) => image.region === region)?.sha256 }))),
  });
}

/** Forma exacta: las dos cargas y las dos zonas, en orden, sin nada más. */
export function parsePublicAuditPublishedVisualEvidenceV1(input: unknown): PublicAuditPublishedVisualEvidenceV1 {
  if (!isRecord(input) || Object.keys(input).length !== 2 || input.version !== PUBLIC_AUDIT_VISUAL_EVIDENCE_VERSION_V1 ||
      !Array.isArray(input.images) || input.images.length !== 4) throw new Error(INVALID);
  const expected = ([1, 2] as const).flatMap((load) => PUBLIC_AUDIT_VISUAL_EVIDENCE_REGIONS_V1.map((region) => ({ load, region })));
  const images = input.images.map((image: unknown, index) => {
    const slot = expected[index]!;
    if (!isRecord(image) || Object.keys(image).length !== 3 || image.load !== slot.load || image.region !== slot.region ||
        typeof image.sha256 !== "string" || !SHA256.test(image.sha256)) throw new Error(INVALID);
    return { load: slot.load, region: slot.region, sha256: image.sha256 };
  });
  return { version: PUBLIC_AUDIT_VISUAL_EVIDENCE_VERSION_V1, images };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

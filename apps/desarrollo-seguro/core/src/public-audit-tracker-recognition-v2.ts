import { hasExactKeys, isOneOf } from "./public-audit-strict-guards-v2.js";

/**
 * Reconocimiento de rastreador que el worker anota en cada hecho de navegador (E4-1c). Core no importa el catálogo
 * (vive en el worker): aquí solo se valida la forma y la coherencia. `null` significa «no reconocido».
 */

export const PUBLIC_AUDIT_TRACKER_ORIGINS_V2 = ["curated", "seed"] as const;
export const PUBLIC_AUDIT_TRACKER_CATEGORIES_V2 = [
  "analytics", "advertising", "heatmap", "social", "unclassified_tracker",
] as const;

export type PublicAuditTrackerOriginV2 = (typeof PUBLIC_AUDIT_TRACKER_ORIGINS_V2)[number];
export type PublicAuditTrackerCategoryV2 = (typeof PUBLIC_AUDIT_TRACKER_CATEGORIES_V2)[number];

export type PublicAuditTrackerRecognitionV2 = {
  catalogVersion: string;
  origin: PublicAuditTrackerOriginV2;
  providerId: string | null;
  category: PublicAuditTrackerCategoryV2;
};

/** Forma publicada: sin `catalogVersion`, que queda en la medición interna. */
export type PublicAuditPublishedTrackerRecognitionV1 = {
  origin: PublicAuditTrackerOriginV2;
  providerId: string | null;
  category: PublicAuditTrackerCategoryV2;
};

export const PUBLIC_AUDIT_TRACKER_RECOGNITION_KEYS_V2 = ["catalogVersion", "origin", "providerId", "category"] as const;
export const PUBLIC_AUDIT_TRACKER_PUBLISHED_RECOGNITION_KEYS_V1 = ["origin", "providerId", "category"] as const;

const CATALOG_VERSION = /^[a-z0-9.-]{1,64}$/u;
const PROVIDER_ID = /^[a-z0-9-]{1,64}$/u;

/** Parses an internal recognition (or null). Any incoherent origin/provider/category combination invalidates it. */
export function parsePublicAuditTrackerRecognitionV2(input: unknown): PublicAuditTrackerRecognitionV2 | null {
  if (input === null) return null;
  if (!hasExactKeys(input, PUBLIC_AUDIT_TRACKER_RECOGNITION_KEYS_V2) || typeof input.catalogVersion !== "string" ||
      !CATALOG_VERSION.test(input.catalogVersion) || !isOneOf(PUBLIC_AUDIT_TRACKER_ORIGINS_V2, input.origin) ||
      !isOneOf(PUBLIC_AUDIT_TRACKER_CATEGORIES_V2, input.category) ||
      !isCoherent(input.origin, input.providerId, input.category)) invalid();
  return {
    catalogVersion: input.catalogVersion,
    origin: input.origin,
    providerId: input.providerId as string | null,
    category: input.category,
  };
}

/** Parses a published recognition (or null). Same coherence rules, without the catalog version. */
export function parsePublicAuditPublishedTrackerRecognitionV1(input: unknown): PublicAuditPublishedTrackerRecognitionV1 | null {
  if (input === null) return null;
  if (!hasExactKeys(input, PUBLIC_AUDIT_TRACKER_PUBLISHED_RECOGNITION_KEYS_V1) ||
      !isOneOf(PUBLIC_AUDIT_TRACKER_ORIGINS_V2, input.origin) || !isOneOf(PUBLIC_AUDIT_TRACKER_CATEGORIES_V2, input.category) ||
      !isCoherent(input.origin, input.providerId, input.category)) invalid();
  return {
    origin: input.origin,
    providerId: input.providerId as string | null,
    category: input.category,
  };
}

/** Curated entries name a provider and are never unclassified; seed entries have no provider and are unclassified. */
function isCoherent(origin: unknown, providerId: unknown, category: unknown): boolean {
  if (origin === "curated") {
    return typeof providerId === "string" && PROVIDER_ID.test(providerId) && category !== "unclassified_tracker";
  }
  return origin === "seed" && providerId === null && category === "unclassified_tracker";
}

function invalid(): never {
  throw new Error("public_audit_tracker_recognition_invalid");
}

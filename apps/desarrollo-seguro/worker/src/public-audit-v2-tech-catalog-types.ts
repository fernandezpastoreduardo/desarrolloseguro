/**
 * Tipos del catálogo de tecnologías y finalidades (pieza B de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md).
 *
 * El catálogo describe tecnologías concretas (cookie o clave de almacenamiento, endpoint) y su finalidad documentada.
 * No describe empresas y no sustituye al reconocimiento de proveedores de `privacy-tracker-curated-v1.ts`.
 * Solo tipos: la validación vive en `public-audit-v2-tech-catalog-entry-validator.ts` y `public-audit-v2-tech-catalog.ts`.
 */

export const TECH_CATALOG_STORAGE_TYPES = ["cookie", "local_storage", "session_storage"] as const;
export type TechCatalogStorageType = (typeof TECH_CATALOG_STORAGE_TYPES)[number];

export const TECH_CATALOG_SCOPES = ["first_party", "third_party"] as const;
export type TechCatalogScope = (typeof TECH_CATALOG_SCOPES)[number];

/**
 * Finalidades de una entrada. `technical_check` agrupa cookies o claves de comprobación (no individualizadas);
 * solo `individualized_tracking` puede formar parte de una correspondencia de nivel 3 (spec, «Catálogo»).
 */
export const TECH_CATALOG_PURPOSES = ["individualized_tracking", "audience_measurement", "technical_check"] as const;
export type TechCatalogPurpose = (typeof TECH_CATALOG_PURPOSES)[number];

/** Finalidad que devuelve la búsqueda cuando no hay una entrada única. Nunca es un candidato. */
export const TECH_CATALOG_NOT_EVALUATED = "not_evaluated" as const;

export const TECH_CATALOG_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;
export type TechCatalogConfidence = (typeof TECH_CATALOG_CONFIDENCE_LEVELS)[number];

/**
 * Cookies o claves de almacenamiento de la tecnología. Cada nombre es exacto (`_ga`) o un patrón de prefijo
 * terminado en `*` (`_ga_*`). Los patrones se validan para no ser genéricos.
 */
export type TechCatalogStorageMatcher = {
  type: TechCatalogStorageType;
  names: readonly string[];
};

/**
 * Prueba de contexto para cookies o claves: una petición observada en el mismo contexto que confirme la tecnología
 * (por ejemplo, Google Analytics o Google Tag). Host o subdominio; ruta opcional por segmentos. Es independiente de
 * los endpoints de la entrada: la cookie y la petición son comprobaciones separadas.
 */
export const TECH_CATALOG_CONTEXT_ROLES = ["direct", "auxiliary"] as const;
export type TechCatalogContextRole = (typeof TECH_CATALOG_CONTEXT_ROLES)[number];

/**
 * Dictamen 35, punto 3. `direct`: confirma el contexto por sí sola (p. ej. google-analytics.com). `auxiliary`: solo
 * corrobora junto a una cookie observada de la entrada (p. ej. gtag/js); por sí sola no confirma.
 */
export type TechCatalogContextEvidence = {
  hostname: string;
  pathPrefix?: string;
  role: TechCatalogContextRole;
};

/** Endpoint específico: host (o subdominio del host) más prefijo de ruta por segmentos. */
export type TechCatalogEndpoint = {
  hostname: string;
  pathPrefix: string;
};

/** Identificadores TCF asociados. `vendorId` null significa «no verificado en la lista de proveedores». */
export type TechCatalogTcf = {
  vendorId: number | null;
  purposeIds: readonly number[];
};

/** Entrada del catálogo, tal como se almacena tras validarla. */
export type TechCatalogEntry = {
  /** Identificador estable de la tecnología o del proveedor (minúsculas, guiones). */
  providerId: string;
  /** Producto concreto dentro del proveedor. */
  product: string;
  storage: TechCatalogStorageMatcher;
  scope: TechCatalogScope;
  /** Dominios que pertenecen a la tecnología (host exacto o subdominio). Los endpoints deben caer dentro. */
  hostnames: readonly string[];
  endpoints: readonly TechCatalogEndpoint[];
  /**
   * Opcional. Si existe, la entrada solo cuenta en un contexto que tenga al menos una petición que coincida con una de
   * estas pruebas (dictamen 34, B2). Si no existe, la entrada no exige contexto.
   */
  contextEvidence?: readonly TechCatalogContextEvidence[];
  purpose: TechCatalogPurpose;
  /** Finalidad documentada en la fuente, en texto breve. */
  purposeDescription: string;
  tcf: TechCatalogTcf;
  /** URL https de la fuente técnica primaria. */
  primarySourceUrl: string;
  /** Fundamento jurídico declarado en la fuente, o la indicación explícita de que la fuente no lo declara. */
  legalBasis: string;
  exceptions: readonly string[];
  /** Fecha de la última comprobación de la fuente (YYYY-MM-DD). */
  reviewedAt: string;
  /** Versión de la regla de esta entrada, por ejemplo `tech-catalog-rule-v1`. */
  ruleVersion: string;
  confidence: TechCatalogConfidence;
};

/** Exclusión documentada: tecnología que el catálogo no evalúa, con su motivo. */
export type TechCatalogExclusion = {
  product: string;
  reason: string;
};

/** Consulta determinista. Por almacenamiento (cookie o clave) o por endpoint (host más ruta). */
export type TechCatalogQuery =
  | { kind: "storage"; type: TechCatalogStorageType; name: string }
  | { kind: "endpoint"; hostname: string; pathname: string };

export type TechCatalogLookupResult =
  | { status: "catalogued"; purpose: TechCatalogPurpose; entry: TechCatalogEntry; catalogVersion: string }
  | { status: "not_catalogued"; purpose: typeof TECH_CATALOG_NOT_EVALUATED }
  | { status: "ambiguous"; purpose: typeof TECH_CATALOG_NOT_EVALUATED; matchCount: number };

/** Error de validación. Nunca incluye el valor rechazado, para no copiar datos ajenos a los logs. */
export type TechCatalogValidationError = {
  path: string;
  code: "missing_field" | "invalid_type" | "invalid_value" | "unknown_field" | "duplicate" | "too_many_items";
};

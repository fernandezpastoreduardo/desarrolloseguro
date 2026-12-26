/**
 * Conexiones anteriores a la elección (spec `public-audit-v2-before-choice-connections.md`): forma cerrada de una fila y
 * clasificación exhaustiva por contenido. Solo categorías; nunca rutas, nombres de parámetro ni valores.
 */
export const PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1 = ["user", "session", "device", "click", "stored_value", "hostname"] as const;
/** Filas por carga; si se supera, `truncated` y nada se concluye por ausencia. */
export const PUBLIC_AUDIT_MAX_BEFORE_CHOICE_ROWS_V1 = 200;

export type PublicAuditConnectionIdentifierV1 = (typeof PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1)[number];
export const PUBLIC_AUDIT_CONNECTION_DATA_V1 = ["page_url", "page_title", "browser_device"] as const;
export type PublicAuditConnectionDataV1 = (typeof PUBLIC_AUDIT_CONNECTION_DATA_V1)[number];
const PARTIES = ["own", "third"] as const;
const OUTCOMES = ["completed", "failed", "blocked", "pending"] as const;
const CONTENT_STATUSES = ["none", "decoded", "not_decoded"] as const;

export type PublicAuditBeforeChoiceConnectionRowV1 = {
  readonly hostname: string;
  readonly party: (typeof PARTIES)[number];
  readonly method: string;
  readonly resourceType: string;
  readonly outcome: (typeof OUTCOMES)[number];
  readonly identifiers: readonly PublicAuditConnectionIdentifierV1[];
  readonly data: readonly PublicAuditConnectionDataV1[];
  readonly contentStatus: (typeof CONTENT_STATUSES)[number];
  /** Peticiones iguales agrupadas en la fila. */
  readonly requests: number;
  /** Viaja el valor de una cookie de medición documentada por nombre en el catálogo (medición acreditada). */
  readonly measurement?: "analytics" | "advertising" | "anonymous";
  /** Petición de reCAPTCHA: se valora entera en su regla por vista (P7) y no vuelve a contar como envío (P6). */
  readonly service?: "recaptcha";
  /** Proveedor de la cookie de medición cuyo valor viaja: el mismo hecho no vuelve a restar por tenerla guardada. */
  readonly measurementProvider?: string;
  /** Los demás proveedores cuyas cookies de medición viajan en la misma petición. */
  readonly otherMeasurementProviders?: readonly string[];
  /** Ningún valor identificador cambia entre las dos cargas limpias: no se puede afirmar que identifique al visitante. */
  readonly unvarying?: true;
  /** Comprobado: ni cookies del proveedor en el navegador ni cabecera `Cookie` en la petición. Ausente: no se afirma. */
  readonly cookieless?: true;
  /** Comprobado: el identificador de visitante enviado no estaba en las cookies ni en el almacenamiento leídos. */
  readonly notPersisted?: true;
  /** Solo entre la observación y el informe: se quita antes de publicar y va al registro cifrado. */
  readonly trace?: PublicAuditConnectionTraceV1;
};

/** Nombres de campo (nunca valores), momento de la petición y huellas para comparar las dos cargas limpias. */
export type PublicAuditConnectionTraceV1 = {
  readonly fields: readonly string[];
  readonly requestedAt: string;
  readonly elapsedMs: number;
  readonly values: readonly (readonly [PublicAuditConnectionIdentifierV1, string])[];
};

/** Finalidad no necesaria demostrada por una fuente oficial atribuible al dominio; `null`: sin demostrar. */
export type PublicAuditConnectionPurposeV1 = "analytics" | "advertising" | "tracking" | null;

export type PublicAuditConnectionClassV1 =
  | { readonly kind: "finding_a" }
  | {
    readonly kind: "observed_fact";
    readonly reason: | "purpose_undetermined" | "own_host_identifier" | "content_not_decoded" | "antifraud_service" | "data_without_identifier"
      | "unvarying_identifier";
  }
  | { readonly kind: "resource_without_added_data" };

export function classifyBeforeChoiceConnectionV1(
  row: PublicAuditBeforeChoiceConnectionRowV1,
  purpose: PublicAuditConnectionPurposeV1,
): PublicAuditConnectionClassV1 {
  if (row.service === "recaptcha" && row.identifiers.length > 0) return { kind: "observed_fact", reason: "antifraud_service" };
  if (row.identifiers.length > 0) {
    // En el propio host la finalidad del dominio no dice nada: solo cuenta la medición acreditada en la petición.
    if (row.measurement !== undefined && row.measurement !== "anonymous" || (row.party === "third" && purpose !== null)) {
      return row.unvarying === true ? { kind: "observed_fact", reason: "unvarying_identifier" } : { kind: "finding_a" };
    }
    return { kind: "observed_fact", reason: row.party === "own" ? "own_host_identifier" : "purpose_undetermined" };
  }
  if (row.contentStatus === "not_decoded") return { kind: "observed_fact", reason: "content_not_decoded" };
  return row.contentStatus === "decoded"
    ? { kind: "observed_fact", reason: "data_without_identifier" }
    : { kind: "resource_without_added_data" };
}

/** Las conexiones de una carga. `truncated`: no caben todas y nada se concluye por ausencia. */
export type PublicAuditBeforeChoiceConnectionsV1 = {
  readonly version: 1;
  readonly rows: readonly PublicAuditBeforeChoiceConnectionRowV1[];
  readonly truncated?: true;
};

export function isPublicAuditBeforeChoiceConnectionsV1(value: unknown): value is PublicAuditBeforeChoiceConnectionsV1 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { version, rows, truncated, ...rest } = value as Record<string, unknown>;
  return version === 1 && Object.keys(rest).length === 0 && (truncated === undefined || truncated === true) &&
    Array.isArray(rows) && rows.length <= PUBLIC_AUDIT_MAX_BEFORE_CHOICE_ROWS_V1 && rows.every(isPublicAuditBeforeChoiceConnectionRowV1);
}

const ROW_KEYS =["hostname", "party", "method", "resourceType", "outcome", "identifiers", "data", "contentStatus", "requests"];

export function isPublicAuditBeforeChoiceConnectionRowV1(value: unknown): value is PublicAuditBeforeChoiceConnectionRowV1 {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const measured = Object.hasOwn(row, "measurement");
  const served = Object.hasOwn(row, "service");
  const provided = Object.hasOwn(row, "measurementProvider");
  const traced = Object.hasOwn(row, "trace");
  const others = Object.hasOwn(row, "otherMeasurementProviders");
  const unvarying = Object.hasOwn(row, "unvarying");
  const cookieless = Object.hasOwn(row, "cookieless");
  const unpersisted = Object.hasOwn(row, "notPersisted");
  return (!cookieless || row.cookieless === true) && (!unpersisted || row.notPersisted === true) &&
    Object.keys(row).length === ROW_KEYS.length + (cookieless ? 1 : 0) + (unpersisted ? 1 : 0) + (measured ? 1 : 0) + (served ? 1 : 0) + (provided ? 1 : 0) + (traced ? 1 : 0) +
      (others ? 1 : 0) + (unvarying ? 1 : 0) && ROW_KEYS.every((key) => Object.hasOwn(row, key)) &&
    (!served || row.service === "recaptcha") &&
    (!provided || isProviderId(row.measurementProvider)) &&
    (!others || provided && Array.isArray(row.otherMeasurementProviders) && row.otherMeasurementProviders.length > 0 &&
      row.otherMeasurementProviders.length <= 8 && row.otherMeasurementProviders.every(isProviderId)) &&
    (!unvarying || row.unvarying === true) &&
    (!traced || isTrace(row.trace)) &&
    (!measured || oneOf(["analytics", "advertising", "anonymous"], row.measurement)) &&
    typeof row.hostname === "string" && /^[a-z0-9._-]{1,253}$/u.test(row.hostname) &&
    oneOf(PARTIES, row.party) && oneOf(OUTCOMES, row.outcome) && oneOf(CONTENT_STATUSES, row.contentStatus) &&
    typeof row.method === "string" && /^[A-Z]{1,16}$/u.test(row.method) &&
    typeof row.resourceType === "string" && /^[a-z]{1,32}$/u.test(row.resourceType) &&
    subset(PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1, row.identifiers) && subset(PUBLIC_AUDIT_CONNECTION_DATA_V1, row.data) &&
    Number.isSafeInteger(row.requests) && (row.requests as number) > 0;
}

function isProviderId(value: unknown): boolean {
  return typeof value === "string" && /^[a-z0-9-]{1,64}$/u.test(value);
}

function oneOf(allowed: readonly string[], value: unknown): boolean {
  return typeof value === "string" && allowed.includes(value);
}

function subset(allowed: readonly string[], value: unknown): boolean {
  return Array.isArray(value) && new Set(value).size === value.length && value.every((item) => oneOf(allowed, item));
}

function isTrace(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { fields, requestedAt, elapsedMs, values, ...rest } = value as Record<string, unknown>;
  return Object.keys(rest).length === 0 && Array.isArray(fields) && fields.length <= 20 &&
    fields.every((name) => typeof name === "string" && name.length <= 40) &&
    typeof requestedAt === "string" && !Number.isNaN(Date.parse(requestedAt)) &&
    Number.isSafeInteger(elapsedMs) && (elapsedMs as number) >= 0 && Array.isArray(values) && values.length <= 40 &&
    values.every((pair) => Array.isArray(pair) && pair.length === 2 && oneOf(PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1, pair[0]) &&
      typeof pair[1] === "string" && /^[0-9a-f]{16}$/u.test(pair[1]));
}

const HSTS_HEADER_NAME = "strict-transport-security";

/**
 * Estado de la política HSTS en V2 (dictamen n.º 22 §1.3). Lectura nueva: no cambia el booleano `hsts` de V1
 * (`assessSecurityHeaders`), que sigue con su propio criterio.
 */
export type PublicAuditHstsPolicyV2 =
  | { state: "active"; maxAgeSeconds: number; includeSubDomains: boolean }
  | { state: "not_observed" }
  | { state: "not_evaluated" };

/** Literales aprobados del dictamen n.º 22 §1.3, sin cambios de palabra; `max_age_zero` y la nota de método, dictamen n.º 23 (B1, B2). */
export const PUBLIC_AUDIT_HSTS_LITERALS_V2 = Object.freeze({
  active: "Durante el análisis se identificó una política HSTS activa. Los navegadores compatibles que ya conocen esta política utilizarán HTTPS para las conexiones comprendidas en su ámbito de aplicación.",
  not_observed: "No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.",
  not_evaluated: "No se ha podido determinar la existencia de una política HSTS activa.",
  max_age_zero: "La respuesta HTTPS observada indicaba `max-age=0`, valor que desactiva la política HSTS para ese host.",
  multiple_headers: "Cuando se observaron varias cabeceras HSTS, se evaluó la primera conforme al RFC 6797 §8.1.",
});

/** Motivo interno de una evaluación HSTS. Solo `max_age_zero` cambia el literal publicado de «no observada». */
export type PublicAuditHstsReasonV2 =
  | "active" | "http_only" | "invalid_header" | "max_age_zero" | "absent" | "not_evaluated";

export type PublicAuditHstsEvaluationV2 = {
  policy: PublicAuditHstsPolicyV2;
  reason: PublicAuditHstsReasonV2;
  /** Cabeceras `Strict-Transport-Security` recibidas. Todas se conservan; solo la primera se evalúa. */
  observedHeaderCount: number;
  /** Nota de método cuando se recibió más de una cabecera por HTTPS; `null` en el resto de casos. */
  methodNote: string | null;
};

/**
 * Evalúa la política HSTS de la respuesta final sin hacer peticiones. Solo cuenta como `active` la primera cabecera
 * recibida por HTTPS si es válida y tiene `max-age` mayor que cero (RFC 6797 §8.1). Cabeceras inválidas, con
 * `max-age=0` o recibidas solo por HTTP dan `not_observed`. Sin esquema final o con cabeceras no legibles, `not_evaluated`.
 */
export function evaluatePublicAuditHstsPolicyV2(input: {
  finalScheme: unknown;
  headers: unknown;
}): PublicAuditHstsPolicyV2 {
  return evaluatePublicAuditHstsDetailV2(input).policy;
}

/** Misma evaluación que `evaluatePublicAuditHstsPolicyV2`, con el motivo interno y la nota de método. */
export function evaluatePublicAuditHstsDetailV2(input: {
  finalScheme: unknown;
  headers: unknown;
}): PublicAuditHstsEvaluationV2 {
  const notEvaluated = { policy: { state: "not_evaluated" as const }, reason: "not_evaluated" as const, observedHeaderCount: 0, methodNote: null };
  if (input.finalScheme !== "https" && input.finalScheme !== "http") return notEvaluated;
  if (typeof input.headers !== "object" || input.headers === null || Array.isArray(input.headers)) return notEvaluated;
  const values = headerValues(input.headers as Record<string, unknown>);
  if (values === null) return notEvaluated;
  const observedHeaderCount = values.length;
  if (input.finalScheme === "http") {
    return { policy: { state: "not_observed" }, reason: "http_only", observedHeaderCount, methodNote: null };
  }
  const methodNote = observedHeaderCount > 1 ? PUBLIC_AUDIT_HSTS_LITERALS_V2.multiple_headers : null;
  if (observedHeaderCount === 0) {
    return { policy: { state: "not_observed" }, reason: "absent", observedHeaderCount, methodNote };
  }
  const parsed = parseHstsHeader(values[0]!);
  if (parsed === null) {
    return { policy: { state: "not_observed" }, reason: "invalid_header", observedHeaderCount, methodNote };
  }
  if (parsed.maxAgeSeconds === 0) {
    return { policy: { state: "not_observed" }, reason: "max_age_zero", observedHeaderCount, methodNote };
  }
  return {
    policy: { state: "active", maxAgeSeconds: parsed.maxAgeSeconds, includeSubDomains: parsed.includeSubDomains },
    reason: "active",
    observedHeaderCount,
    methodNote,
  };
}

/** Valores de la cabecera HSTS, sin distinguir mayúsculas. Un valor que no sea texto hace la lectura no evaluable. */
function headerValues(headers: Record<string, unknown>): string[] | null {
  const values: string[] = [];
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== HSTS_HEADER_NAME) continue;
    const candidates = Array.isArray(value) ? value : [value];
    if (!candidates.every((candidate) => typeof candidate === "string")) return null;
    values.push(...(candidates as string[]));
  }
  return values;
}

/**
 * Parsea `max-age`, `includeSubDomains` y `preload` (RFC 6797 §6.1). Las directivas desconocidas se ignoran. Devuelve
 * `null` si la cabecera es inválida: `max-age` ausente, repetido o no numérico, o `includeSubDomains` con valor o repetido.
 */
function parseHstsHeader(value: string): { maxAgeSeconds: number; includeSubDomains: boolean } | null {
  let maxAgeSeconds: number | null = null;
  let maxAgeCount = 0;
  let includeSubDomainsCount = 0;
  for (const directive of value.split(";").map((item) => item.trim()).filter(Boolean)) {
    const separator = directive.indexOf("=");
    const name = (separator < 0 ? directive : directive.slice(0, separator)).trim().toLowerCase();
    const rawValue = separator < 0 ? null : directive.slice(separator + 1).trim();
    if (name === "max-age") {
      maxAgeCount += 1;
      if (rawValue === null || !/^\d+$/u.test(rawValue)) return null;
      maxAgeSeconds = Number(rawValue);
      if (!Number.isSafeInteger(maxAgeSeconds)) return null;
    } else if (name === "includesubdomains") {
      includeSubDomainsCount += 1;
      if (rawValue !== null) return null;
    } else if (name === "preload") {
      if (rawValue !== null) return null;
    }
  }
  if (maxAgeCount !== 1 || maxAgeSeconds === null || includeSubDomainsCount > 1) return null;
  return { maxAgeSeconds, includeSubDomains: includeSubDomainsCount === 1 };
}

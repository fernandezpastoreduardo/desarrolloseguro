const HSTS_HEADER_NAME = "strict-transport-security";

/**
 * Estado de la política HSTS en V2 (dictamen n.º 22 §1.3). Lectura nueva: no cambia el booleano `hsts` de V1
 * (`assessSecurityHeaders`), que sigue con su propio criterio.
 */
export type PublicAuditHstsPolicyV2 =
  | { state: "active"; maxAgeSeconds: number; includeSubDomains: boolean }
  | { state: "not_observed" }
  | { state: "not_evaluated" };

/**
 * Literales aprobados por el abogado. Dictamen n.º 24 §2 y, donde chocan, dictamen n.º 25 §2 (decidido por el abogado,
 * sustituye la decisión previa del desarrollador): ausencia y solo HTTP tienen literal propio; `preload` observado es
 * una nota de método separada y el literal de política activa no cambia.
 */
export const PUBLIC_AUDIT_HSTS_LITERALS_V2 = Object.freeze({
  active: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
  absent: "No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.",
  http_only: "Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.",
  invalid_header: "No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.",
  not_evaluated: "No se ha podido determinar la existencia de una política HSTS activa.",
  max_age_zero: "La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.",
  multiple_headers: "Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.",
  preload_directive: "Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.",
});

/** Motivo interno de una evaluación HSTS. Cada motivo tiene su literal publicable. */
export type PublicAuditHstsReasonV2 =
  | "active" | "http_only" | "invalid_header" | "max_age_zero" | "absent" | "not_evaluated";

export type PublicAuditHstsEvaluationV2 = {
  policy: PublicAuditHstsPolicyV2;
  reason: PublicAuditHstsReasonV2;
  /** Cabeceras `Strict-Transport-Security` recibidas. Todas se conservan; solo la primera se evalúa. */
  observedHeaderCount: number;
  /**
   * Notas de método, en orden: varias cabeceras por HTTPS y `preload` observado en la primera cabecera (sintaxis válida).
   * Lista vacía en el resto de casos.
   */
  methodNotes: readonly string[];
  /** La primera cabecera evaluada, con sintaxis válida, contenía una directiva `preload` (con o sin valor). */
  preloadObserved: boolean;
  /** Literal publicable del estado de la política, sin la nota de método. */
  literal: string;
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

/** Misma evaluación que `evaluatePublicAuditHstsPolicyV2`, con el motivo interno, las notas y el literal publicable. */
export function evaluatePublicAuditHstsDetailV2(input: {
  finalScheme: unknown;
  headers: unknown;
}): PublicAuditHstsEvaluationV2 {
  const notEvaluated = { state: "not_evaluated" as const };
  if (input.finalScheme !== "https" && input.finalScheme !== "http") {
    return result(notEvaluated, "not_evaluated", 0, [], false, PUBLIC_AUDIT_HSTS_LITERALS_V2.not_evaluated);
  }
  if (typeof input.headers !== "object" || input.headers === null || Array.isArray(input.headers)) {
    return result(notEvaluated, "not_evaluated", 0, [], false, PUBLIC_AUDIT_HSTS_LITERALS_V2.not_evaluated);
  }
  const values = headerValues(input.headers as Record<string, unknown>);
  if (values === null) {
    return result(notEvaluated, "not_evaluated", 0, [], false, PUBLIC_AUDIT_HSTS_LITERALS_V2.not_evaluated);
  }
  const observedHeaderCount = values.length;
  const notObserved = { state: "not_observed" as const };
  if (input.finalScheme === "http") {
    return result(notObserved, "http_only", observedHeaderCount, [], false, PUBLIC_AUDIT_HSTS_LITERALS_V2.http_only);
  }
  const methodNotes: string[] = observedHeaderCount > 1 ? [PUBLIC_AUDIT_HSTS_LITERALS_V2.multiple_headers] : [];
  if (observedHeaderCount === 0) {
    return result(notObserved, "absent", observedHeaderCount, methodNotes, false, PUBLIC_AUDIT_HSTS_LITERALS_V2.absent);
  }
  const parsed = parseHstsHeader(values[0]!);
  if (parsed === null) {
    return result(notObserved, "invalid_header", observedHeaderCount, methodNotes, false, PUBLIC_AUDIT_HSTS_LITERALS_V2.invalid_header);
  }
  const notesWithPreload = parsed.preloadObserved
    ? [...methodNotes, PUBLIC_AUDIT_HSTS_LITERALS_V2.preload_directive]
    : methodNotes;
  if (parsed.maxAgeSeconds === 0) {
    return result(notObserved, "max_age_zero", observedHeaderCount, notesWithPreload, parsed.preloadObserved, PUBLIC_AUDIT_HSTS_LITERALS_V2.max_age_zero);
  }
  const active = { state: "active" as const, maxAgeSeconds: parsed.maxAgeSeconds, includeSubDomains: parsed.includeSubDomains };
  return result(active, "active", observedHeaderCount, notesWithPreload, parsed.preloadObserved, PUBLIC_AUDIT_HSTS_LITERALS_V2.active);
}

function result(
  policy: PublicAuditHstsPolicyV2,
  reason: PublicAuditHstsReasonV2,
  observedHeaderCount: number,
  methodNotes: readonly string[],
  preloadObserved: boolean,
  literal: string,
): PublicAuditHstsEvaluationV2 {
  return { policy, reason, observedHeaderCount, methodNotes, preloadObserved, literal };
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
 * `null` si la cabecera es inválida (dictamen 24 §2 y dictamen 25 §2): `max-age` ausente, repetido o no numérico;
 * `includeSubDomains` con valor o repetido; `preload` repetido; y cualquier espacio alrededor de `=` dentro de una
 * directiva (dictamen 25 §2: ya no se tolera). Los espacios alrededor de `;` y el OWS entre directivas son válidos.
 * Un `preload` con valor no invalida la cabecera: se registra como observado y el `max-age` válido sigue activo.
 */
function parseHstsHeader(value: string): { maxAgeSeconds: number; includeSubDomains: boolean; preloadObserved: boolean } | null {
  let maxAgeSeconds: number | null = null;
  let maxAgeCount = 0;
  let includeSubDomainsCount = 0;
  let preloadCount = 0;
  let preloadObserved = false;
  for (const directive of value.split(";").map((item) => item.trim()).filter(Boolean)) {
    const separator = directive.indexOf("=");
    const name = (separator < 0 ? directive : directive.slice(0, separator)).toLowerCase();
    const rawValue = separator < 0 ? null : directive.slice(separator + 1);
    if (rawValue !== null && (/\s/u.test(name) || /^\s/u.test(rawValue) || /\s/u.test(rawValue))) return null;
    if (name === "max-age") {
      maxAgeCount += 1;
      if (rawValue === null || !/^\d+$/u.test(rawValue)) return null;
      maxAgeSeconds = Number(rawValue);
      if (!Number.isSafeInteger(maxAgeSeconds)) return null;
    } else if (name === "includesubdomains") {
      includeSubDomainsCount += 1;
      if (rawValue !== null) return null;
    } else if (name === "preload") {
      preloadCount += 1;
      preloadObserved = true;
    }
  }
  if (maxAgeCount !== 1 || maxAgeSeconds === null || includeSubDomainsCount > 1 || preloadCount > 1) return null;
  return { maxAgeSeconds, includeSubDomains: includeSubDomainsCount === 1, preloadObserved };
}

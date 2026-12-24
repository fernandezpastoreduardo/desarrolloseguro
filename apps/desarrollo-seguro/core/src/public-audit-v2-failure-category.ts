/**
 * Vocabulario cerrado de las categorías de fallo de un trabajo de análisis V2 (dictamen 26-27-28, 2026-12-24).
 * Es la única fuente de las categorías: worker, persistencia, API y web lo importan de aquí. La categoría es un campo
 * propio (`failureCategory`), separado del `errorCode` de siete valores.
 */
export const PUBLIC_AUDIT_V2_FAILURE_CATEGORIES = [
  "network_error",
  "timeout_page",
  "timeout_probe",
  "timeout_global",
  "timeout_model",
  "restricted_access",
  "reproducible_block",
  "unprocessable_format",
  "internal_failure",
  "own_egress_failure",
  "undetermined_cause",
] as const;

export type PublicAuditV2FailureCategory = (typeof PUBLIC_AUDIT_V2_FAILURE_CATEGORIES)[number];

/** «Sin causa» (dictamen 37, punto 4): el fallo no tiene causa determinada y la comprobación no se ha podido evaluar. */
const PUBLIC_AUDIT_V2_FAILURE_UNDETERMINED_CAUSE_TEXT =
  "No se pudo determinar la causa del fallo de la observación. Esta comprobación no se ha podido evaluar.";

/** Texto visible por categoría. `null` = sin literal aprobado: la pantalla usa el texto genérico. */
export const PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS: Readonly<Record<PublicAuditV2FailureCategory, string | null>> = {
  network_error: "No se pudo establecer la conexión con el servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
  timeout_page: "La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.",
  timeout_probe: "No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
  timeout_global: "No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.",
  timeout_model: "No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
  restricted_access: "Se observó una respuesta que impidió completar el acceso durante la observación. No se ha podido determinar si la causa procede del sitio, de su infraestructura o de la red utilizada.",
  reproducible_block: "El acceso fue rechazado de forma reproducible durante la observación. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
  unprocessable_format: "La respuesta del sitio tenía un formato que no se pudo procesar en esta observación. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.",
  internal_failure: "La observación no pudo completarse por un problema técnico de DesarrolloSeguro. Esta comprobación no se ha podido evaluar.",
  own_egress_failure: "No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.",
  undetermined_cause: PUBLIC_AUDIT_V2_FAILURE_UNDETERMINED_CAUSE_TEXT,
};

/** Texto genérico para categorías sin literal y para trabajos fallidos anteriores sin categoría (`null`). */
export const PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT = PUBLIC_AUDIT_V2_FAILURE_UNDETERMINED_CAUSE_TEXT;

/** Frase común (dictamen 26.2.b y 29.A): solo se muestra cuando la categoría impide concluir sobre el sitio. */
export const PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE = "El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.";

/** Literales que ya incluyen la frase común (dictamen 29.A): la pantalla no la repite. */
export const PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE: ReadonlySet<PublicAuditV2FailureCategory> = new Set<PublicAuditV2FailureCategory>([
  "network_error",
  "timeout_probe",
  "timeout_model",
  "unprocessable_format",
  "reproducible_block",
]);

/** Categorías que no permiten concluir sobre el sitio: llevan la frase común (dictamen 26.2.b). */
export const PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES: ReadonlySet<PublicAuditV2FailureCategory> = new Set(
  PUBLIC_AUDIT_V2_FAILURE_CATEGORIES.filter((category) => category !== "internal_failure" && category !== "own_egress_failure"),
);

export function isPublicAuditV2FailureCategory(input: unknown): input is PublicAuditV2FailureCategory {
  return typeof input === "string" && (PUBLIC_AUDIT_V2_FAILURE_CATEGORIES as readonly string[]).includes(input);
}

/** Texto visible de una categoría; `null` o sin literal, el texto genérico. */
export function publicAuditV2FailureCategoryText(category: PublicAuditV2FailureCategory | null): string {
  if (category === null) return PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT;
  return PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS[category] ?? PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT;
}

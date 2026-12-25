/**
 * Presencia de cabeceras de seguridad, aparte de si cumplen el listón (`hsts`, `referrerPolicy`, `csp`).
 * Con ella un informe distingue «no existe» (presencia falsa), «existe pero no protege» (presencia verdadera y
 * booleano falso) y «aplicable» (booleano verdadero). Son campos opcionales: los informes anteriores no los llevan.
 * `cspDirectives` solo admite nombres de directivas CSP conocidos, nunca valores de la política.
 */
export const PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1 = ["hstsPresent", "referrerPolicyPresent", "cspPresent", "cspDirectives"] as const;

export const PUBLIC_AUDIT_CSP_DIRECTIVE_NAMES_V1 = [
  "default-src", "script-src", "script-src-elem", "script-src-attr", "style-src", "style-src-elem", "style-src-attr",
  "img-src", "font-src", "connect-src", "media-src", "object-src", "frame-src", "child-src", "worker-src",
  "manifest-src", "prefetch-src", "base-uri", "form-action", "frame-ancestors", "sandbox", "report-uri", "report-to",
  "upgrade-insecure-requests", "block-all-mixed-content", "require-trusted-types-for", "trusted-types", "navigate-to",
] as const;

export type PublicAuditHeaderPresenceV1 = {
  hstsPresent: boolean;
  referrerPolicyPresent: boolean;
  cspPresent: boolean;
  /** Nombres de directivas separados por comas, en orden de aparición y sin repetir. Vacío si no hay CSP. */
  cspDirectives: string;
};

const KNOWN = new Set<string>(PUBLIC_AUDIT_CSP_DIRECTIVE_NAMES_V1);

/** Valida el bloque completo: los cuatro campos juntos y con la forma esperada. */
export function isPublicAuditHeaderPresenceV1(value: Record<string, unknown>): boolean {
  if (typeof value.hstsPresent !== "boolean" || typeof value.referrerPolicyPresent !== "boolean" ||
      typeof value.cspPresent !== "boolean" || typeof value.cspDirectives !== "string") return false;
  const names = value.cspDirectives === "" ? [] : value.cspDirectives.split(",");
  return new Set(names).size === names.length && names.every((name) => KNOWN.has(name)) &&
    (value.cspPresent || names.length === 0);
}

/** Copia los cuatro campos si el bloque está completo y es válido; `{}` si falta o no es válido. */
export function pickPublicAuditHeaderPresenceV1(value: Record<string, unknown>): Partial<PublicAuditHeaderPresenceV1> {
  if (!isPublicAuditHeaderPresenceV1(value)) return {};
  const { hstsPresent, referrerPolicyPresent, cspPresent, cspDirectives } = value as PublicAuditHeaderPresenceV1;
  return { hstsPresent, referrerPolicyPresent, cspPresent, cspDirectives };
}

/** Extrae la presencia de las cabeceras de una respuesta HTTPS. `null` si las cabeceras no son legibles. */
export function assessPublicAuditHeaderPresenceV1(headers: unknown): PublicAuditHeaderPresenceV1 | null {
  if (typeof headers !== "object" || headers === null || Array.isArray(headers)) return null;
  const valuesOf = (name: string): string[] => Object.entries(headers as Record<string, unknown>)
    .filter(([key]) => key.toLowerCase() === name)
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter((value): value is string => typeof value === "string" && value.trim() !== "");
  const directives: string[] = [];
  for (const policy of valuesOf("content-security-policy")) {
    for (const item of policy.split(";")) {
      const name = item.trim().split(/\s+/u)[0]?.toLowerCase();
      if (name && KNOWN.has(name) && !directives.includes(name)) directives.push(name);
    }
  }
  return {
    hstsPresent: valuesOf("strict-transport-security").length > 0,
    referrerPolicyPresent: valuesOf("referrer-policy").length > 0,
    cspPresent: valuesOf("content-security-policy").length > 0,
    cspDirectives: directives.join(","),
  };
}

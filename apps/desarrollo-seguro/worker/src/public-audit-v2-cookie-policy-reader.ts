/**
 * Lector puro de declaraciones de la política de cookies (CP1 de la spec public-audit-v2-cookie-policy-evidence).
 *
 * Recibe el HTML o texto de una página ya obtenida y devuelve solo nombres exactos declarados con su categoría
 * cerrada, el recuento de nombres distintos y el hash SHA-256 del texto normalizado. No hace red, no interactúa
 * con la página y no conserva el texto de la política. La obtención (CP2) y los motivos de no lectura asociados
 * a red (no encontrada, inaccesible) no pertenecen a este módulo.
 */
import { policyStatesButtonExcludesAll } from "./public-audit-v2-consent-equivalent-option.js";
import { collectPolicyDeclarations } from "./public-audit-v2-cookie-policy-declarations.js";
import type { CookiePolicyDeclaration, StatedPurposeDeclaration } from "./public-audit-v2-cookie-policy-declaration.js";
import { statedPurposeOfLabel } from "./public-audit-v2-cookie-policy-categories.js";
import { readPolicyDocument, PolicyNestingError } from "./public-audit-v2-cookie-policy-document.js";
import { sha256OfPolicyText } from "./public-audit-v2-cookie-policy-hash.js";

/** Límite de tamaño de la página adicional (Q7): 1 MiB en UTF-8. */
export const MAX_COOKIE_POLICY_BYTES = 1024 * 1024;

export type CookiePolicyNotReadReason = "too_large" | "not_interpretable";

export type CookiePolicyReading =
  | {
      readonly status: "read";
      readonly declarations: readonly CookiePolicyDeclaration[];
      /** Número de nombres distintos declarados. */
      readonly declaredCount: number;
      readonly textSha256: string;
      /** Solo si se dio un rótulo: la política dice que ese botón excluye todo lo no necesario. */
      readonly statesButtonExcludesAll?: boolean;
      /** Finalidades técnicas o de preferencias que el sitio declara por nombre. No se verifican ni eximen. */
      readonly statedPurposes?: readonly StatedPurposeDeclaration[];
    }
  | { readonly status: "not_read"; readonly reason: CookiePolicyNotReadReason };

export function readCookiePolicy(markup: string, buttonLabel?: string): CookiePolicyReading {
  if (Buffer.byteLength(markup, "utf8") > MAX_COOKIE_POLICY_BYTES) {
    return { status: "not_read", reason: "too_large" };
  }

  let document;
  try {
    document = readPolicyDocument(markup);
  } catch (error) {
    if (error instanceof PolicyNestingError) {
      return { status: "not_read", reason: "not_interpretable" };
    }
    throw error;
  }

  if (document.normalizedText === "") {
    return { status: "not_read", reason: "not_interpretable" };
  }

  const declarations = collectPolicyDeclarations(document.blocks);
  const statedPurposes = collectPolicyDeclarations(document.blocks, statedPurposeOfLabel)
    .map(({ name, category }) => ({ name, purpose: category }));
  return {
    status: "read",
    declarations,
    declaredCount: new Set(declarations.map((declaration) => declaration.name)).size,
    textSha256: sha256OfPolicyText(document.normalizedText),
    ...(buttonLabel === undefined
      ? {} : { statesButtonExcludesAll: policyStatesButtonExcludesAll(document.normalizedText, buttonLabel) }),
    ...(statedPurposes.length === 0 ? {} : { statedPurposes }),
  };
}

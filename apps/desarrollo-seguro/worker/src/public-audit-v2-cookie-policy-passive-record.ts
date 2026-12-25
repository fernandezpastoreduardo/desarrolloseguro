/**
 * Registro mínimo de la lectura pasiva de la política de cookies (CP3, R9 y Q11 de la spec
 * public-audit-v2-cookie-policy-evidence).
 *
 * Contiene solo lo que R9 permite: nombres declarados con su categoría cerrada, recuento, hash SHA-256 del texto
 * normalizado y la prioridad y CMP usados para localizar la página. No contiene el texto de la política, ni la URL
 * de la página, ni citas. Es el único tipo que sale del módulo de lectura pasiva.
 */
import type { CookiePolicyDeclaration, StatedPurposeDeclaration } from "./public-audit-v2-cookie-policy-declaration.js";
import type { PolicyLinkPriority, PolicyLinkSelection } from "./public-audit-v2-cookie-policy-link-selector.js";
import { RECOGNIZED_COOKIE_POLICY_CMPS } from "./public-audit-v2-cookie-policy-cmp-registry.js";
import type { CookiePolicyNotReadReason } from "./public-audit-v2-cookie-policy-page-port.js";

/** Origen del enlace de política: prioridad de Q9, CMP usado y anotaciones de desempate. */
export type PassiveCookiePolicySource = {
  readonly priority: PolicyLinkPriority;
  /** Id del CMP reconocido cuyo dominio oficial aloja el enlace (prioridad 1); `null` en los demás casos. */
  readonly cmpId: string | null;
  /** True si había más de un candidato con la prioridad elegida (desempate por orden del documento). */
  readonly tieBreak: boolean;
  /** Número de candidatos distintos del elegido. */
  readonly otherCandidatesCount: number;
};

export type PassiveCookiePolicyRecord =
  | {
      readonly status: "read";
      readonly source: PassiveCookiePolicySource;
      readonly declarations: readonly CookiePolicyDeclaration[];
      /** Solo si se dio un rótulo de botón (REJ2): un sí o no derivado, sin texto. */
      readonly statesButtonExcludesAll?: boolean;
      /** Número de nombres distintos declarados. */
      readonly declaredCount: number;
      /** SHA-256 hexadecimal del texto normalizado (Q11). */
      readonly textSha256: string;
      /** Nombres con finalidad técnica o de preferencias según el sitio (CLAVES). */
      readonly statedPurposes?: readonly StatedPurposeDeclaration[];
    }
  | { readonly status: "not_read"; readonly reason: CookiePolicyNotReadReason };

/** `disabled` indica que la opción está apagada y no se ha intentado ninguna lectura. */
export type PassiveCookiePolicyResult = { readonly status: "disabled" } | PassiveCookiePolicyRecord;

/** Construye el origen a partir de la selección de CP2. Solo se usa el nombre de host, que no se conserva. */
export function passiveSourceOf(
  selection: Extract<PolicyLinkSelection, { status: "selected" }>,
): PassiveCookiePolicySource {
  return {
    priority: selection.priority,
    cmpId: selection.priority === 1 ? recognizedCmpIdOf(selection.url) : null,
    tieBreak: selection.tieBreak,
    otherCandidatesCount: selection.otherCandidatesCount,
  };
}

/** Un enlace de prioridad 1 pertenece por construcción a un CMP reconocido; si no, es un estado imposible y falla. */
function recognizedCmpIdOf(url: string): string {
  const hostname = new URL(url).hostname;
  const cmp = RECOGNIZED_COOKIE_POLICY_CMPS.find((entry) => entry.hostname === hostname);
  if (cmp === undefined) {
    throw new Error("El enlace de prioridad 1 no pertenece a un CMP reconocido");
  }
  return cmp.id;
}

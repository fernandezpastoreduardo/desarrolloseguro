/**
 * Lista versionada de CMP reconocidos para la política de cookies (CP2, R5 de la spec public-audit-v2-cookie-policy-evidence).
 *
 * Lista cerrada por decisión del desarrollador (2026-12-21). Solo dos entradas. Cada entrada indica el dominio oficial
 * que se permite leer y la fuente de la decisión. Ampliarla requiere una fuente oficial verificada y una nueva fecha.
 * No contiene patrones de detección de scripts no verificados.
 */

export type RecognizedCmp = {
  readonly id: string;
  /** Nombre de host oficial, en minúsculas. Es el único dominio de CMP que se sigue. */
  readonly hostname: string;
  /** Fuente de la entrada, para revisión. */
  readonly source: string;
  /** Fecha ISO (AAAA-MM-DD) en la que se aprobó la entrada. */
  readonly verifiedOn: string;
};

const APPROVAL_SOURCE = "Lista aprobada por el desarrollador (spec public-audit-v2-cookie-policy-evidence, sección 8, punto 1)";
const APPROVAL_DATE = "2026-12-21";

export const RECOGNIZED_COOKIE_POLICY_CMPS: readonly RecognizedCmp[] = [
  {
    id: "cookiebot",
    hostname: "consent.cookiebot.com",
    source: APPROVAL_SOURCE,
    verifiedOn: APPROVAL_DATE,
  },
  {
    id: "iubenda",
    hostname: "www.iubenda.com",
    source: APPROVAL_SOURCE,
    verifiedOn: APPROVAL_DATE,
  },
];

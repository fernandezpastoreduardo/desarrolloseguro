/**
 * Tipos cerrados de la sonda de aviso de consentimiento visible (spec `public-audit-v2-consent-notice-visibility.md`).
 * La sonda es pasiva: lee el DOM renderizado y las cookies durante la carga, sin interactuar. Lo que sale del ejecutor son
 * solo instantes, un booleano, opciones cerradas y la primera vez que se vio cada cookie (nombre y dominio, que la
 * observación ya publica al worker). Nunca salen textos de controles ni de la página.
 */

export const NOTICE_PROBE_OPTIONS = ["accept", "reject", "configure", "pay"] as const;
export type NoticeProbeOption = (typeof NOTICE_PROBE_OPTIONS)[number];

/** Primera vez que se vio una cookie, en ms desde el inicio de la navegación. */
export type NoticeProbeCookieSeen = {
  readonly name: string;
  readonly domain: string;
  readonly atMs: number;
};

/**
 * `read`: la sonda leyó el documento principal. `failed`: no se pudo leer (la medición es `undetermined`).
 * `firstVisibleMs` es `null` si en la ventana observada no se vio ningún aviso.
 */
export type NoticeProbeFirstLayer = {
  readonly readComplete: boolean;
  readonly rejection: "clear" | "functional_only" | "technical_only" | "necessary_only" | "unclear" | "none";
  readonly acknowledgeOnly: boolean;
  /** Nombre de la lista cerrada de sustitutos (no el texto de la página). */
  readonly substitute?: string; readonly onlyNecessaryContradicted?: true;
};

export type PublicAuditV2NoticeProbe = {
  /** Lectura de la primera capa; ausente sin aviso. */
  readonly firstLayer?: NoticeProbeFirstLayer;
  readonly status: "read" | "failed";
  readonly observedMs: number;
  readonly firstVisibleMs: number | null;
  readonly withoutScrolling: boolean | null;
  readonly options: readonly NoticeProbeOption[];
  /**
   * Había un elemento fijo o superpuesto con texto de cookies o privacidad y un control que la sonda no supo clasificar como
   * aviso. Sin aviso visible, el resultado es «no se pudo determinar»: nunca «no vimos ningún aviso».
   */
  readonly unclassifiedOverlay: boolean;
  readonly cookieFirstSeen: readonly NoticeProbeCookieSeen[];
};

export const MAX_NOTICE_PROBE_COOKIES = 400;
export const MAX_NOTICE_PROBE_NAME_CHARS = 256;
/** Tope de ms (una hora) de cualquier instante de la sonda. */
export const MAX_NOTICE_PROBE_MS = 3_600_000;

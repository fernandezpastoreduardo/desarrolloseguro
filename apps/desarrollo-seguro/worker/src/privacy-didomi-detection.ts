// Detección de Didomi por dos tipos de señal concordantes (especificación:
// agentic-guidelines/desarrollo-seguro/didomi-procedure-custom-domains-v1.md, sección 1).

export const DIDOMI_SIGNAL_KINDS = [
  "sdk_global",
  "sdk_event",
  "config_object",
  "cookie_created_after_init",
] as const;

export type DidomiSignalKind = (typeof DIDOMI_SIGNAL_KINDS)[number];

// Nombres de cookie del catálogo (privacy-knowledge-catalog, proveedor didomi), coincidencia exacta.
export const DIDOMI_SIGNAL_COOKIE_NAMES = ["didomi_token", "didomi_dcs", "euconsent-v2"] as const;

export interface DidomiSignalObservation {
  readonly kind: DidomiSignalKind;
  // Solo para cookies: true si se creó después de inicializar el SDK.
  readonly afterSdkInit?: boolean;
  // Solo para cookies: nombre exacto de la cookie observada.
  readonly cookieName?: string;
  // Sesión de navegación de la observación. Todas las señales deben venir de una misma sesión limpia.
  readonly sessionId?: string;
}

export type DidomiDetectionStatus = "detected" | "indeterminate" | "not_detected";

export interface DidomiDetectionResult {
  readonly status: DidomiDetectionStatus;
  readonly distinctSignalKinds: readonly DidomiSignalKind[];
  // Presente solo cuando las señales proceden de más de una sesión: se considera indeterminada.
  readonly reason?: "mixed_sessions";
}

function isCatalogCookieName(name: string | undefined): boolean {
  return name !== undefined && (DIDOMI_SIGNAL_COOKIE_NAMES as readonly string[]).includes(name);
}

// Una cookie previa a la inicialización del SDK, sin marca de orden o con nombre fuera del catálogo no cuenta.
function countsAsSignal(observation: DidomiSignalObservation): boolean {
  if (observation.kind === "cookie_created_after_init") {
    return observation.afterSdkInit === true && isCatalogCookieName(observation.cookieName);
  }
  return true;
}

function distinctSessionCount(observations: readonly DidomiSignalObservation[]): number {
  return new Set(observations.map((observation) => observation.sessionId ?? "")).size;
}

export function detectDidomi(observations: readonly DidomiSignalObservation[]): DidomiDetectionResult {
  if (distinctSessionCount(observations) > 1) {
    return { status: "indeterminate", distinctSignalKinds: [], reason: "mixed_sessions" };
  }

  const distinctSignalKinds = DIDOMI_SIGNAL_KINDS.filter((kind) =>
    observations.some((observation) => observation.kind === kind && countsAsSignal(observation)),
  );

  if (distinctSignalKinds.length >= 2) {
    return { status: "detected", distinctSignalKinds };
  }
  if (distinctSignalKinds.length === 1) {
    return { status: "indeterminate", distinctSignalKinds };
  }
  return { status: "not_detected", distinctSignalKinds };
}

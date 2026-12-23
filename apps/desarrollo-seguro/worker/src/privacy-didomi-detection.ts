// Detección de Didomi por dos tipos de señal concordantes (especificación:
// agentic-guidelines/desarrollo-seguro/didomi-procedure-custom-domains-v1.md, sección 1).

export const DIDOMI_SIGNAL_KINDS = [
  "sdk_global",
  "sdk_event",
  "config_object",
  "cookie_created_after_init",
] as const;

export type DidomiSignalKind = (typeof DIDOMI_SIGNAL_KINDS)[number];

export interface DidomiSignalObservation {
  readonly kind: DidomiSignalKind;
  // Solo para cookies: true si se creó después de inicializar el SDK.
  readonly afterSdkInit?: boolean;
}

export type DidomiDetectionStatus = "detected" | "indeterminate" | "not_detected";

export interface DidomiDetectionResult {
  readonly status: DidomiDetectionStatus;
  readonly distinctSignalKinds: readonly DidomiSignalKind[];
}

// Una cookie previa a la inicialización del SDK, o sin marca de orden, no cuenta.
function countsAsSignal(observation: DidomiSignalObservation): boolean {
  if (observation.kind === "cookie_created_after_init") {
    return observation.afterSdkInit === true;
  }
  return true;
}

export function detectDidomi(observations: readonly DidomiSignalObservation[]): DidomiDetectionResult {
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

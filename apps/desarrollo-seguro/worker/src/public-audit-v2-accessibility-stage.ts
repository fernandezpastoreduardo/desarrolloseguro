import type { PublicAuditAccessibilityMeasurementV1 } from "@desarrolloseguro/core";
import {
  measureAccessibilityProfileV1,
  type AccessibilityLoadRunnerV1,
} from "./public-audit-v2-accessibility-profile-measurement.js";

/**
 * Etapa de accesibilidad del productor (tarea 8 de la spec, sección «Productor»). Mide móvil y escritorio, en serie, y
 * devuelve `accessibilityMeasurements` en ese orden, listo para el informe V2.
 *
 * Un fallo del colector de un perfil queda en su fila (`not_measured_failed`) y no altera el otro perfil ni lanza.
 * Sin cableado: no toca el coordinador, el compositor del informe ni ninguna bandera.
 */
export type PublicAuditV2AccessibilityStageOptions = {
  /** URL de la página de inicio, para la evidencia interna. */
  readonly targetUrl: string;
  /** Instante de observación en UTC canónico, pedido una vez por perfil después de su medición. */
  readonly observedAt: () => string;
  /** Ejecuta una carga de un perfil. Puede lanzar; la etapa no propaga ese error. */
  readonly runLoad: AccessibilityLoadRunnerV1;
};

export type PublicAuditV2AccessibilityStageResult = {
  readonly accessibilityMeasurements: readonly PublicAuditAccessibilityMeasurementV1[];
};

export async function runPublicAuditV2AccessibilityStage(
  options: PublicAuditV2AccessibilityStageOptions,
): Promise<PublicAuditV2AccessibilityStageResult> {
  const mobile = await measureAccessibilityProfileV1({
    profile: "mobile",
    targetUrl: options.targetUrl,
    observedAt: options.observedAt(),
    runLoad: options.runLoad,
  });
  const desktop = await measureAccessibilityProfileV1({
    profile: "desktop",
    targetUrl: options.targetUrl,
    observedAt: options.observedAt(),
    runLoad: options.runLoad,
  });
  return { accessibilityMeasurements: [mobile.row, desktop.row] };
}

/**
 * Mide un perfil de accesibilidad (tarea 8 de la spec, sección «Productor»): dos cargas de confirmación, una tercera solo
 * si `planAccessibilityThirdLoadChecksV1` la pide, y la combinación del módulo de confirmación.
 *
 * Un fallo al cargar o al leer una carga nunca sale de aquí: esa carga pasa a seis resultados `error` (causa
 * `internal_error`) y el perfil queda `not_measured_failed`. Los errores de entrada del llamador sí se propagan.
 */
import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityLoadResultV1,
  type PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";
import { writeSafeStageError } from "./public-audit-safe-error.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import { indexAccessibilityLoadV1 } from "./public-audit-v2-accessibility-confirmation-loads.js";
import { planAccessibilityThirdLoadChecksV1 } from "./public-audit-v2-accessibility-confirmation-third-load.js";
import { combineAccessibilityProfileConfirmationV1 } from "./public-audit-v2-accessibility-confirmation-profile.js";
import type {
  AccessibilityConfirmationLoadNumberV1,
  AccessibilityProfileConfirmationV1,
} from "./public-audit-v2-accessibility-confirmation-types.js";

/**
 * Ejecuta una carga y devuelve un resultado por cada comprobación pedida. Puede lanzar: el productor lo convierte en
 * resultados `error`.
 */
export type AccessibilityLoadRunnerV1 = (
  profile: PublicAuditAccessibilityProfileV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  codes: readonly PublicAuditAccessibilityCheckCodeV1[],
) => Promise<readonly PublicAuditAccessibilityLoadResultV1[]>;

export type MeasureAccessibilityProfileOptionsV1 = {
  profile: PublicAuditAccessibilityProfileV1;
  /** URL pedida, para la evidencia de las cargas que fallan. */
  targetUrl: string;
  /** Instante canónico UTC de observación de la fila publicada. */
  observedAt: string;
  runLoad: AccessibilityLoadRunnerV1;
};

const ALL_CODES = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;

export async function measureAccessibilityProfileV1(
  options: MeasureAccessibilityProfileOptionsV1,
): Promise<AccessibilityProfileConfirmationV1> {
  const { profile, observedAt } = options;
  const first = await runValidatedLoad(options, 1, ALL_CODES);
  const second = await runValidatedLoad(options, 2, ALL_CODES);
  const planned = planAccessibilityThirdLoadChecksV1(
    indexAccessibilityLoadV1(profile, 1, first, ALL_CODES),
    indexAccessibilityLoadV1(profile, 2, second, ALL_CODES),
  );
  const third = planned.length === 0 ? null : await runValidatedLoad(options, 3, planned);
  return combineAccessibilityProfileConfirmationV1({
    profile,
    observedAt,
    loads: { first, second, third },
  });
}

/** Carga validada: si el colector falla o devuelve algo que no cubre las comprobaciones pedidas, la carga queda en error. */
async function runValidatedLoad(
  options: MeasureAccessibilityProfileOptionsV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  codes: readonly PublicAuditAccessibilityCheckCodeV1[],
): Promise<readonly PublicAuditAccessibilityLoadResultV1[]> {
  try {
    const results = await options.runLoad(options.profile, loadNumber, codes);
    indexAccessibilityLoadV1(options.profile, loadNumber, results, codes);
    return results;
  } catch (error) {
    // El informe solo dice «No evaluada»: la causa cerrada queda en el diagnóstico.
    writeSafeStageError("accessibility", error);
    return errorLoadResults(options, loadNumber, codes);
  }
}

/**
 * Resultados `error` de una carga que no se pudo medir. No copian el mensaje del error: la evidencia de error se limita
 * a la causa cerrada. El navegador se marca como no disponible, sin inventar versión.
 */
function errorLoadResults(
  options: MeasureAccessibilityProfileOptionsV1,
  loadNumber: AccessibilityConfirmationLoadNumberV1,
  codes: readonly PublicAuditAccessibilityCheckCodeV1[],
): PublicAuditAccessibilityLoadResultV1[] {
  return codes.map((code) => ({
    state: "error",
    reasonCode: "internal_error",
    evidence: {
      ruleCode: code,
      engineVersion: PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1,
      requestedUrl: options.targetUrl,
      finalUrl: options.targetUrl,
      measuredAt: options.observedAt,
      browser: { name: "Chromium", version: "unavailable" },
      profile: options.profile,
      viewport: { ...PERFORMANCE_COLLECTOR_PROFILES[options.profile].viewport },
      loadNumber,
      consentState: "not_interacted",
      candidates: [],
      screenshot: null,
    },
  }));
}

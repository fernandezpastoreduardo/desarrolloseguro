import type {
  PublicAuditV2AfterReject,
  PublicAuditV2BrowserObservation,
  PublicAuditV2CookielessIdentifier,
} from "./public-audit-v2-browser-observation-types.js";
import { publicAuditV2TransparencyWithoutAbsences } from "./public-audit-v2-transparency-causes.js";

/**
 * Observación sin las estadísticas del proxy de egreso, o con conexiones que el proxy rechazó (`rejected`): no consta
 * que la carga llegara entera. Lo que el navegador vio se conserva; todo lo que solo vale con la carga completa deja de valer: la carga
 * pasa a `incomplete` (ausencias, rechazo sin control, etapa de consentimiento) y una medición sin cookies que no vio
 * ningún proveedor queda sin medir.
 */
export function withUnverifiedEgress(
  observation: PublicAuditV2BrowserObservation, rejected = false,
): PublicAuditV2BrowserObservation {
  if (observation.status !== "observed") return observation;
  return {
    ...observation,
    pageLoad: "incomplete",
    egressUnverified: true,
    ...(rejected ? { egressRejected: true as const } : {}),
    ...(observation.transparency === undefined
      ? {} : publicAuditV2TransparencyWithoutAbsences(observation.transparency, observation.transparencyUnmeasured ?? [])),
    ...(observation.afterReject === undefined ? {} : { afterReject: unverifiedAfterReject(observation.afterReject) }),
    ...(observation.cookielessIdentifier === undefined
      ? {} : { cookielessIdentifier: unverifiedCookieless(observation.cookielessIdentifier) }),
  };
}

function unverifiedAfterReject(afterReject: PublicAuditV2AfterReject): PublicAuditV2AfterReject {
  if (afterReject.status !== "applied") return afterReject;
  return {
    ...afterReject,
    pageLoad: "incomplete",
    ...(afterReject.cookielessIdentifier === undefined
      ? {} : { cookielessIdentifier: unverifiedCookieless(afterReject.cookielessIdentifier) }),
  };
}

/**
 * Con proveedores vistos la medición no cambia: son evidencia positiva y cada uno exige su prueba completada. Sin ninguno,
 * «medido» o una prueba completada afirmarían una ausencia: queda sin medir y sin pruebas completadas.
 */
function unverifiedCookieless(measurement: PublicAuditV2CookielessIdentifier): PublicAuditV2CookielessIdentifier {
  if (measurement.providers.length > 0 || measurement.status === "not_measured_disabled") return measurement;
  return {
    status: measurement.status === "measured" ? "not_measured_failed" : measurement.status,
    completedProofs: [],
    providers: [],
  };
}

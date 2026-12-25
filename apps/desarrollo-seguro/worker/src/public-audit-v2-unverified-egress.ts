import type {
  PublicAuditV2AfterReject,
  PublicAuditV2BrowserObservation,
  PublicAuditV2CookielessIdentifier,
} from "./public-audit-v2-browser-observation-types.js";

/**
 * Observación sin las estadísticas del proxy de egreso: no consta que el proxy no cortara la carga al agotar el
 * presupuesto. Lo que el navegador vio se conserva; todo lo que solo vale con la carga completa deja de valer: la carga
 * pasa a `incomplete` (ausencias, rechazo sin control, etapa de consentimiento) y una medición sin cookies `measured`
 * deja de serlo (sus proveedores, evidencia positiva, se quedan).
 */
export function withUnverifiedEgress(observation: PublicAuditV2BrowserObservation): PublicAuditV2BrowserObservation {
  if (observation.status !== "observed") return observation;
  return {
    ...observation,
    pageLoad: "incomplete",
    egressUnverified: true,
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

function unverifiedCookieless(measurement: PublicAuditV2CookielessIdentifier): PublicAuditV2CookielessIdentifier {
  return measurement.status === "measured" ? { ...measurement, status: "not_measured_failed" } : measurement;
}

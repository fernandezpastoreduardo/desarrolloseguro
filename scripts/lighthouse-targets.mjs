import { LIGHTHOUSE_HOSTNAME, LIGHTHOUSE_JOB_ID, LIGHTHOUSE_REPORT_ID } from "./lighthouse-api-fixtures.mjs";

// Lista de objetivos del laboratorio Lighthouse y política de puerta de cada uno.
// "blocking": los umbrales y la puerta de red fallan el push.
// "informational": se mide e informa; solo la puerta de red (solicitudes externas) falla.

export const GATE_BLOCKING = "blocking";
export const GATE_INFORMATIONAL = "informational";
export const STATIC_SITE_GATE_ENV = "LIGHTHOUSE_STATIC_GATE";

// Interruptor de D10. Desde T10 el valor por defecto es bloqueante; "informational" solo se
// usa de forma explícita para diagnosticar sin bloquear.
export function resolveStaticSiteGate(env = process.env) {
  const value = env[STATIC_SITE_GATE_ENV];
  if (value === undefined || value === GATE_BLOCKING) return GATE_BLOCKING;
  if (value === GATE_INFORMATIONAL) return GATE_INFORMATIONAL;
  throw new Error(`lighthouse_static_gate_invalid:${value}`);
}

export function lighthouseTargets({ staticSiteGate = resolveStaticSiteGate() } = {}) {
  return [
    { label: "portal", path: "/app/", gate: GATE_BLOCKING },
    { label: "v2", path: "/app/v2/", gate: GATE_BLOCKING },
    // Excepción temporal por decisión del desarrollador (2026-12-19): el informe V2 actual mide
    // 79/100/100 en móvil y 93/100/100 en escritorio. Es informativo hasta que termine el rediseño
    // (UI-17); allí pasa a GATE_BLOCKING con >= 96. La puerta de red sigue bloqueando.
    { label: "v2-report", path: `/app/v2/?audit-report=${LIGHTHOUSE_REPORT_ID}&audit-host=${LIGHTHOUSE_HOSTNAME}`, gate: GATE_INFORMATIONAL },
    // Hasta que la vista de progreso tenga URL propia (UI-9a) esta ruta pinta la vista de entrada.
    { label: "v2-progress", path: `/app/v2/?audit-job=${LIGHTHOUSE_JOB_ID}&audit-host=${LIGHTHOUSE_HOSTNAME}`, gate: GATE_BLOCKING },
    { label: "home", path: "/desarrollo-seguro/", gate: staticSiteGate },
    // Una página por plantilla de vista interior (T9): contenido con foto, texto legal con
    // índice, listado, artículo largo y verificación del sello.
    { label: "content", path: "/desarrollo-seguro/para-personas.html", gate: staticSiteGate },
    { label: "legal", path: "/desarrollo-seguro/politica-de-privacidad.html", gate: staticSiteGate },
    { label: "news", path: "/desarrollo-seguro/actualidad.html", gate: staticSiteGate },
    { label: "article", path: "/desarrollo-seguro/actualidad/brechas-2026.html", gate: staticSiteGate },
    { label: "verify", path: "/desarrollo-seguro/verificar.html", gate: staticSiteGate },
  ];
}

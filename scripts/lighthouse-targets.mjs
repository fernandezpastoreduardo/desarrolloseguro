// Lista de objetivos del laboratorio Lighthouse y política de puerta de cada uno.
// "blocking": los umbrales y la puerta de red fallan el push.
// "informational": se mide e informa; solo la puerta de red (solicitudes externas) falla.

export const GATE_BLOCKING = "blocking";
export const GATE_INFORMATIONAL = "informational";
export const STATIC_SITE_GATE_ENV = "LIGHTHOUSE_STATIC_GATE";

// Interruptor de D10. Valor por defecto: informativo. T10 lo activará a "blocking".
export function resolveStaticSiteGate(env = process.env) {
  const value = env[STATIC_SITE_GATE_ENV];
  if (value === undefined || value === GATE_INFORMATIONAL) return GATE_INFORMATIONAL;
  if (value === GATE_BLOCKING) return GATE_BLOCKING;
  throw new Error(`lighthouse_static_gate_invalid:${value}`);
}

export function lighthouseTargets({ staticSiteGate = resolveStaticSiteGate() } = {}) {
  return [
    { label: "portal", path: "/app/", gate: GATE_BLOCKING },
    { label: "v2", path: "/app/v2/", gate: GATE_BLOCKING },
    { label: "home", path: "/desarrollo-seguro/", gate: staticSiteGate },
  ];
}

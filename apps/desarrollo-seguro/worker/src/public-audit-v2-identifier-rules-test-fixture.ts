/**
 * SOLO PRUEBAS. Regla sintética de finalidad no exenta para ejercitar la mecánica del pipeline (medición, repetición,
 * «almacenado» tras rechazar, presupuestos, candidatos). La tabla de producción `IDENTIFIER_PURPOSE_RULES` está vacía
 * (dictamen 32, 2026-12-24) y ningún proveedor real la usa. Los specs que la necesitan la inyectan con `vi.mock` sobre
 * `public-audit-v2-identifier-purpose-rules-table.js`. Nunca importar este módulo desde código de producción.
 */
import type { IdentifierPurposeRule } from "./public-audit-v2-identifier-purpose-rules-table.js";

export const TEST_IDENTIFIER_PURPOSE_RULES: readonly IdentifierPurposeRule[] = [
  {
    providerId: "google-analytics",
    hostnames: ["google-analytics.com", "analytics.google.com"],
    pathPrefix: "/g/collect",
    paramNames: ["cid"],
    purpose: "tracking",
  },
];

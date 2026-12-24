import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Criterio de producción (public-audit-v2-transport-findings.md, sección B): la bandera de hechos de transporte
 * queda encendida en el servicio worker de compose.production.yaml. Sin esa línea la fila `transport_http_homepage`
 * no se produce y la nota de portada http sin redirección nunca aparece en producción.
 */
const COMPOSE_PRODUCTION = fileURLToPath(new URL("../../../../compose.production.yaml", import.meta.url));

function workerServiceBlock(compose: string): string {
  const start = compose.indexOf("\n  development-security-worker:\n");
  if (start === -1) throw new Error("worker_service_missing");
  const rest = compose.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n/u);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("bandera de hechos de transporte en compose de producción", () => {
  it("enciende DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED en el servicio worker", () => {
    const block = workerServiceBlock(readFileSync(COMPOSE_PRODUCTION, "utf8"));
    expect(block).toMatch(/^ {6}DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true"$/mu);
  });
});

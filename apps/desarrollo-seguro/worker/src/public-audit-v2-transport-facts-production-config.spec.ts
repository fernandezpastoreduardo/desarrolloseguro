import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Criterio de despliegue: la bandera de hechos de transporte queda APAGADA por defecto en el servicio worker de
 * compose.production.yaml (`${DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED:-false}`). Se enciende solo por configuración
 * explícita, nunca fijada a "true" en el fichero.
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
  it("deja DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED apagada por defecto en el servicio worker", () => {
    const block = workerServiceBlock(readFileSync(COMPOSE_PRODUCTION, "utf8"));
    expect(block).toMatch(/^ {6}DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: \$\{DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED:-false\}$/mu);
    expect(block).not.toMatch(/DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED: "true"/u);
  });
});

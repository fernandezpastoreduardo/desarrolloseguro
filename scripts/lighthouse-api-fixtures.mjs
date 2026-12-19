// Respuestas de API fijas para el laboratorio Lighthouse. El laboratorio corre con `--network none`
// y sin API real: estas dos rutas permiten medir el informe V2 y la vista de progreso con datos
// válidos. Cualquier otra ruta `/api/` sigue en 404.
import { readFileSync } from "node:fs";

export const LIGHTHOUSE_REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
export const LIGHTHOUSE_JOB_ID = "123e4567-e89b-42d3-a456-426614174299";
export const LIGHTHOUSE_HOSTNAME = "example.org";

const API_ROOT = "/api/desarrollo-seguro/v1/public-audit-v2";

export function lighthouseApiFixtures(fixturesDirectory = new URL("./fixtures/", import.meta.url)) {
  const read = (name) => readFileSync(new URL(name, fixturesDirectory));
  return [
    { path: `${API_ROOT}/reports/${LIGHTHOUSE_REPORT_ID}`, body: read("public-audit-v2-report.json") },
    { path: `${API_ROOT}/domains/${LIGHTHOUSE_HOSTNAME}/jobs/${LIGHTHOUSE_JOB_ID}`, body: read("public-audit-v2-job-running.json") },
  ];
}

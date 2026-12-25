import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";

export const PUBLIC_AUDIT_V2_ROUTE = "/app/v2/";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export function isPublicAuditV2Uuid(value: string): boolean {
  return UUID.test(value);
}

/** Marca de la URL: el resultado mostrado es un informe ya existente (límite de 10 minutos por dominio). */
const REUSED_PARAM = "audit-reused";

export function buildReportHref(reportId: string, hostname: string, reused = false): string {
  const params = new URLSearchParams({ "audit-report": reportId, "audit-host": hostname });
  if (reused) params.set(REUSED_PARAM, "1");
  return `${PUBLIC_AUDIT_V2_ROUTE}?${params.toString()}`;
}

export function buildJobHref(jobId: string, hostname: string, reused = false): string {
  const params = new URLSearchParams({ "audit-job": jobId, "audit-host": hostname });
  if (reused) params.set(REUSED_PARAM, "1");
  return `${PUBLIC_AUDIT_V2_ROUTE}?${params.toString()}`;
}

export function buildHistoryHref(hostname: string): string {
  return hostname.length > 0
    ? `${PUBLIC_AUDIT_V2_ROUTE}?${new URLSearchParams({ "audit-host": hostname }).toString()}`
    : PUBLIC_AUDIT_V2_ROUTE;
}

/** Vista de historial sin dominio (`?view=history`); cualquier otro valor se ignora. */
export function buildHistoryEntryHref(): string {
  return `${PUBLIC_AUDIT_V2_ROUTE}?${new URLSearchParams({ view: "history" }).toString()}`;
}

export type PublicAuditV2Route = {
  reportId: string | null;
  jobId: string | null;
  hostname: string | null;
  view: "history" | null;
  reused: boolean;
};

export function readPublicAuditV2Route(search: string): PublicAuditV2Route {
  const params = new URLSearchParams(search);
  return {
    reportId: params.get("audit-report"),
    jobId: params.get("audit-job"),
    hostname: params.get("audit-host"),
    view: params.get("view") === "history" ? "history" : null,
    reused: params.get(REUSED_PARAM) === "1",
  };
}

export type PublicAuditV2JobTarget = { jobId: string; hostname: string };

/** Valida el identificador y el dominio de la URL antes de consultar la API; devuelve null si no son válidos. */
export function parsePublicAuditV2JobTarget(route: Pick<PublicAuditV2Route, "jobId" | "hostname">): PublicAuditV2JobTarget | null {
  if (route.jobId === null || route.hostname === null || !UUID.test(route.jobId)) return null;
  try {
    return { jobId: route.jobId.toLowerCase(), hostname: normalizePublicAuditHostname(route.hostname) };
  } catch {
    return null;
  }
}

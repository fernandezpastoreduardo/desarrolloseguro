export const PUBLIC_AUDIT_V2_ROUTE = "/app/v2/";

export function buildReportHref(reportId: string, hostname: string): string {
  const params = new URLSearchParams({ "audit-report": reportId, "audit-host": hostname });
  return `${PUBLIC_AUDIT_V2_ROUTE}?${params.toString()}`;
}

export function buildHistoryHref(hostname: string): string {
  return hostname.length > 0
    ? `${PUBLIC_AUDIT_V2_ROUTE}?${new URLSearchParams({ "audit-host": hostname }).toString()}`
    : PUBLIC_AUDIT_V2_ROUTE;
}

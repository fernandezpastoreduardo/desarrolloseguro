import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { formatAuditDate, getPhaseLabel } from "../public-audit-report-copy.js";
import type { PublicAuditReport } from "../report-block.js";

export type NavigationEventRow = {
  key: string;
  label: string;
  status: string;
  context: string;
  observedAt: string | null;
  observedAtLabel: string | null;
};

const CHECKPOINT_LABEL = {
  initial: "carga inicial",
  after_action: "después de la acción",
  after_reload: "después de recargar",
} as const;

type Contextual = { branch: "reject" | "accept_withdraw"; phase: Parameters<typeof getPhaseLabel>[0] | "after_withdrawal"; checkpoint: keyof typeof CHECKPOINT_LABEL };

function contextOf(event: Contextual): string {
  const branch = event.branch === "reject" ? "rama de rechazo" : "rama de aceptación y retirada";
  const phase = getPhaseLabel(event.phase === "after_withdrawal" ? "withdrawn" : event.phase);
  return `${branch} · ${phase} · ${CHECKPOINT_LABEL[event.checkpoint]}`;
}

function httpOrNone(code: number | null, none: string): string {
  return code === null ? none : `HTTP ${code}`;
}

function isV2(report: PublicAuditReport): report is PublicAuditPublishedReportV2 {
  return report.policyVersion === "public-audit-published-report-v2";
}

/** Navegaciones públicas de un informe V2, ordenadas por instante. Devuelve `null` si el informe no las trae (V1). */
export function selectNavigationEvents(report: PublicAuditReport): NavigationEventRow[] | null {
  if (!isV2(report)) return null;
  const { requestedNavigations, redirectChain, documentNavigations } = report.navigationEvents;
  const rows = [
    ...requestedNavigations.map((event) => ({
      key: `requested:${event.navigationId}`,
      at: event.requestedDocumentObservedAt,
      label: `Documento solicitado: ${event.requestedDocumentHostname} (${event.requestedDocumentScheme.toUpperCase()})`,
      status: httpOrNone(event.requestedDocumentStatusCode, "Respuesta no observada"),
      context: contextOf(event),
    })),
    ...redirectChain.map((event) => ({
      key: `redirect:${event.navigationId}:${event.sequence}`,
      at: event.observedAt,
      label: `${event.fromHostname} (${event.fromScheme.toUpperCase()}) → ${event.toHostname} (${event.toScheme.toUpperCase()})`,
      status: `HTTP ${event.statusCode}; destino ${httpOrNone(event.destinationStatusCode, "sin respuesta observada")}`,
      context: contextOf(event),
    })),
    ...documentNavigations.map((event) => ({
      key: `document:${event.navigationId}:${event.sequence}`,
      at: event.observedAt,
      label: `${event.fromHostname} (${event.fromScheme.toUpperCase()}) → ${event.toHostname} (${event.toScheme.toUpperCase()})`,
      status: httpOrNone(event.responseStatusCode, "Respuesta no observada"),
      context: contextOf(event),
    })),
  ].sort((left, right) => (left.at ?? "").localeCompare(right.at ?? ""));
  return rows.map(({ at, ...row }) => ({ ...row, observedAt: at ?? null, observedAtLabel: at ? `${formatAuditDate(at)} UTC` : null }));
}

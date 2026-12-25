import { evidenceContentKey } from "./evidence-content-key.js";
import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { REPORT_NOTES_COPY } from "../../copy/report-notes-copy.js";
import type { ReportStateId } from "../../copy/report-state-copy.js";
import {
  getCertaintyLabel,
  getDataCategoryLabel,
  getEvidenceSubjectLabel,
  getEvidenceTypeLabel,
  getPhaseLabel,
  getRecipientObservationLabel,
} from "../public-audit-report-copy.js";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;
type Flow = Report["dataFlows"][number];
type Attribution = NonNullable<Flow["recipient"]["service"]>;

export type DataFlowAttribution = {
  readonly kind: "service" | "organization" | "jurisdiction";
  readonly name: string;
  readonly sourceTitles: readonly string[];
  readonly evidenceCount: number;
};

export type DataFlowRow = {
  readonly id: string;
  readonly hostname: string;
  readonly category: string;
  readonly phase: string;
  readonly certainty: string;
  readonly state: ReportStateId;
  readonly attributions: readonly DataFlowAttribution[];
  readonly evidenceCount: number;
};

export type DataFlowsModel = {
  readonly observationLabel: string;
  readonly state: ReportStateId;
  readonly flows: readonly DataFlowRow[];
  /** Red medida sin flujos publicados: servidores de terceros observados (vacío: ninguno). `null` en el resto. */
  readonly thirdPartyConnections: readonly { readonly id: string; readonly hostname: string; readonly phase: string }[] | null;
  /** Destinos con al menos una atribución verificada con fuente pública, sobre el total de destinos. */
  readonly attribution: { readonly identified: number; readonly total: number; readonly state: ReportStateId };
  readonly evidence: readonly { readonly id: string; readonly type: string; readonly phase: string; readonly subject: string }[];
};

const ATTRIBUTION_KINDS = ["service", "organization", "jurisdiction"] as const;

function blockState(status: Report["recipientObservationStatus"]): ReportStateId {
  // «none_observed» es una medición completa dentro de la cobertura declarada; «unknown» no permite evaluar.
  return status === "unknown" ? "not-evaluable" : "measured";
}

function attributionState(identified: number, total: number): ReportStateId {
  if (identified === total) return "measured";
  return identified === 0 ? "not-evaluable" : "incomplete";
}

function describeAttributions(flow: Flow, report: Report): DataFlowAttribution[] {
  return ATTRIBUTION_KINDS.flatMap((kind) => {
    const attribution: Attribution | undefined = flow.recipient[kind];
    if (attribution === undefined) return [];
    const sourceTitles = attribution.sourceRefs.flatMap((ref) => report.sources.find((source) => source.sourceRef === ref)?.title ?? []);
    return [{ kind, name: attribution.name, sourceTitles, evidenceCount: attribution.evidenceRefs.length }];
  });
}

/**
 * Sin flujos publicados (`unknown`), la red consta como medida si hay peticiones a terceros o la captura quedó completa.
 * Devuelve `null` si no se midió o si el informe ya publica flujos.
 */
function selectThirdPartyConnections(report: Report): DataFlowsModel["thirdPartyConnections"] {
  if (report.recipientObservationStatus !== "unknown" || report.dataFlows.length > 0) return null;
  const rows = report.evidence.flatMap((item) => item.type === "third_party_request"
    ? [{ id: `${item.phase}:${item.hostname}`, hostname: item.hostname, phase: getPhaseLabel(item.phase) }]
    : []);
  const captured = report.timeline.some((stage) => stage.stage === "capture" && stage.state === "complete");
  if (rows.length === 0 && !captured) return null;
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

/** La misma evidencia de una fase se publica por rama de consentimiento; solo cambia la referencia y el instante. */
function isBranchDuplicate(item: Report["evidence"][number], index: number, all: Report["evidence"]): boolean {
  const own = evidenceContentKey(item);
  return all.slice(0, index).some((previous) => evidenceContentKey(previous) === own);
}

/** Modelo del bloque «Datos y destinatarios». Solo usa lo que trae el informe; nunca valores de payload. */
export function buildDataFlowsModel(report: Report): DataFlowsModel {
  const flows = report.dataFlows.map((flow, index): DataFlowRow => ({
    id: `${flow.phase}:${flow.destinationHostname}:${index}`,
    hostname: flow.destinationHostname,
    category: getDataCategoryLabel(flow.dataCategory),
    phase: getPhaseLabel(flow.phase),
    certainty: getCertaintyLabel(flow.certainty),
    state: flow.certainty === "confirmed" ? "measured" : "incomplete",
    attributions: describeAttributions(flow, report),
    evidenceCount: flow.evidenceRefs.length,
  }));
  const identified = flows.filter((flow) => flow.attributions.length > 0).length;
  const thirdPartyConnections = selectThirdPartyConnections(report);
  return {
    observationLabel: thirdPartyConnections === null
      ? getRecipientObservationLabel(report.recipientObservationStatus)
      : thirdPartyConnections.length === 0 ? REPORT_NOTES_COPY.noThirdPartyConnections : "",
    state: thirdPartyConnections === null ? blockState(report.recipientObservationStatus) : "measured",
    thirdPartyConnections,
    flows,
    attribution: { identified, total: flows.length, state: attributionState(identified, flows.length) },
    evidence: report.evidence.filter((item, index, all) => !isBranchDuplicate(item, index, all)).map((item) => ({
      id: item.evidenceRef,
      type: getEvidenceTypeLabel(item.type),
      phase: getPhaseLabel(item.phase),
      subject: getEvidenceSubjectLabel(item),
    })),
  };
}

import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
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
  return {
    observationLabel: getRecipientObservationLabel(report.recipientObservationStatus),
    state: blockState(report.recipientObservationStatus),
    flows,
    attribution: { identified, total: flows.length, state: attributionState(identified, flows.length) },
    evidence: report.evidence.map((item) => ({
      id: item.evidenceRef,
      type: getEvidenceTypeLabel(item.type),
      phase: getPhaseLabel(item.phase),
      subject: getEvidenceSubjectLabel(item),
    })),
  };
}

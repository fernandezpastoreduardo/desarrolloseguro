import { createElement } from "react";
import type { ReactElement } from "react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { BoundReportBlock, PublicAuditReport, ReportBlockDefinition } from "./report-block.js";
import { PublicAuditReportBrowserStateSection } from "./public-audit-report-browser-state-section.js";
import { PublicAuditReportConsentSection } from "./public-audit-report-consent-section.js";
import { PublicAuditReportCoverageSection } from "./public-audit-report-coverage-section.js";
import { PublicAuditReportDataSection } from "./public-audit-report-data-section.js";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { PublicAuditReportMeasurementsSection } from "./public-audit-report-measurements-section.js";
import { PublicAuditReportSourcesSection } from "./public-audit-report-sources-section.js";
import { PublicAuditReportTimeline } from "./public-audit-report-timeline.js";
import { isBrowserStateEvidence } from "./public-audit-report-browser-state-presenter.js";
import { LegitimateInterestBlock } from "./blocks/legitimate-interest-block.js";
import { selectLegitimateInterestOptions, type LegitimateInterestModel } from "./blocks/legitimate-interest-presenter.js";

/** Liga una definición con su modelo: el tipo `M` queda encapsulado. */
export function bindReportBlock<M>(definition: ReportBlockDefinition<M>): BoundReportBlock {
  return {
    id: definition.id,
    order: definition.order,
    render(report) {
      const model = definition.select(report);
      return model === null ? null : createElement(definition.Component, { key: definition.id, model });
    },
  };
}

function isV2(report: PublicAuditReport): report is PublicAuditPublishedReportV2 {
  return report.policyVersion === "public-audit-published-report-v2";
}

type EvidenceModel = { evidence: PublicAuditPublishedReportV2["evidence"] };
function selectBrowserEvidence(report: PublicAuditReport): EvidenceModel | null {
  return isV2(report) && report.evidence.some(isBrowserStateEvidence) ? { evidence: report.evidence } : null;
}

/** Orden actual de lectura del informe. Añadir un bloque es añadir una definición aquí. */
export const REPORT_BLOCKS: readonly BoundReportBlock[] = [
  bindReportBlock<PublicAuditReport>({
    id: "timeline", order: 150, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportTimeline report={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "consent", order: 50, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportConsentSection report={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "data", order: 70, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportDataSection report={model} />,
  }),
  bindReportBlock<LegitimateInterestModel>({
    id: "legitimate-interest", order: 80, select: selectLegitimateInterestOptions,
    Component: ({ model }) => <LegitimateInterestBlock model={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "findings", order: 20, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportFindingsSection report={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "sources", order: 160, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportSourcesSection report={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "coverage", order: 140, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportCoverageSection report={model} />,
  }),
  bindReportBlock<PublicAuditPublishedReportV2>({
    id: "measurements", order: 130, select: (report) => (isV2(report) ? report : null),
    Component: ({ model }) => <PublicAuditReportMeasurementsSection report={model} />,
  }),
  bindReportBlock<EvidenceModel>({
    id: "browser-state", order: 60, select: selectBrowserEvidence,
    Component: ({ model }) => <PublicAuditReportBrowserStateSection evidence={model.evidence} />,
  }),
  bindReportBlock<EvidenceModel>({
    id: "browser-state-rejected", order: 61, select: selectBrowserEvidence,
    Component: ({ model }) => <PublicAuditReportBrowserStateSection evidence={model.evidence} phase="rejected" />,
  }),
];

/** Pinta los bloques en orden estable; los que no tienen dato (`select` → `null`) se omiten. */
export function renderReportBlocks(
  report: PublicAuditReport,
  blocks: readonly BoundReportBlock[] = REPORT_BLOCKS,
): ReactElement[] {
  return [...blocks]
    .sort((left, right) => left.order - right.order)
    .flatMap((block) => block.render(report) ?? []);
}

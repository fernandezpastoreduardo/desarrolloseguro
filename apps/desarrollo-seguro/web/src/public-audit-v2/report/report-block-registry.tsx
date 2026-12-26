import { createElement } from "react";
import type { ReactElement } from "react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { BoundReportBlock, PublicAuditReport, ReportBlockDefinition } from "./report-block.js";
import { BeforeChoiceConnectionsBlock, selectBeforeChoiceConnections, type BeforeChoiceConnectionsModel } from "./blocks/before-choice-connections-block.js";
import { ClarityBeforeChoiceBlock, clarityControlOf, selectClarityBeforeChoice, type ClarityBeforeChoiceModel } from "./blocks/clarity-before-choice-block.js";
import { PublicAuditReportBrowserStateSection } from "./public-audit-report-browser-state-section.js";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { PublicAuditReportLegalLead } from "./public-audit-report-legal-lead.js";
import { selectLegalProcedure } from "./blocks/legal-procedure-presenter.js";
import { withoutInconclusiveBeforeChoice } from "./blocks/inconclusive-before-choice.js";
import { isBrowserStateEvidence } from "./blocks/browser-state-presenter.js";
import { ConnectionSecurityBlock } from "./blocks/connection-security-block.js";
import { ConsentJourneyBlock } from "./blocks/consent-journey-block.js";
import { CoverageBlock } from "./blocks/coverage-block.js";
import { selectCoverage } from "./blocks/coverage-model.js";
import { AccessibilityBlock } from "./blocks/accessibility-block.js";
import { ACCESSIBILITY_BLOCK_ORDER, selectAccessibility, type AccessibilityModel } from "./blocks/accessibility-presenter.js";
import { ACCESSIBILITY_BLOCK_ID } from "../copy/accessibility-copy.js";
import { TransparencyBlock } from "./blocks/transparency-block.js";
import { TRANSPARENCY_BLOCK_ORDER, selectTransparency, type TransparencyModel } from "./blocks/transparency-presenter.js";
import { TRANSPARENCY_BLOCK_ID } from "../copy/transparency-copy.js";
import { DataFlowsBlock } from "./blocks/data-flows-block.js";
import { MethodBlock } from "./blocks/method-block.js";
import { selectMethod } from "./blocks/method-model.js";
import { SourcesBlock } from "./blocks/sources-block.js";
import { selectSources } from "./blocks/sources-model.js";
import { PerformanceBlock } from "./blocks/performance-block.js";
import { PERFORMANCE_BLOCK_ORDER, selectPerformance, type PerformanceModel } from "./blocks/performance-presenter.js";
import { selectNoticeState, type NoticeState } from "./blocks/notice-state.js";
import { LegitimateInterestBlock } from "./blocks/legitimate-interest-block.js";
import { selectLegitimateInterestOptions, type LegitimateInterestModel } from "./blocks/legitimate-interest-presenter.js";
import { buildBrowserStateModel, type BrowserStatePhase } from "./blocks/browser-state-presenter.js";
import { PendingFindingsBlock } from "./blocks/pending-findings-block.js";
import { selectTopicPendingFindings } from "./findings-topics.js";
import type { PendingFindingsModel } from "./blocks/pending-findings-presenter.js";
import { ReportViewList } from "./views/report-view-list.js";
import { REPORT_TOPIC_VIEWS, type ReportTopicView, type ReportViewId } from "./views/report-views.js";
import { cookieStepLabel } from "./views/cookie-journey-steps.js";
import { VisitorAdviceBlock } from "./blocks/visitor-advice-block.js";
import { selectVisitorAdvice, type VisitorAdviceModel } from "./blocks/visitor-advice-presenter.js";

/** Liga una definición con su modelo: el tipo `M` queda encapsulado. */
export function bindReportBlock<M>(definition: ReportBlockDefinition<M>): BoundReportBlock {
  return {
    id: definition.id,
    order: definition.order,
    view: definition.view ?? "summary",
    render(report) {
      const model = definition.select(report);
      return model === null ? null : createElement(definition.Component, { key: definition.id, model });
    },
  };
}

function isV2(report: PublicAuditReport): report is PublicAuditPublishedReportV2 {
  return report.policyVersion === "public-audit-published-report-v2";
}

type EvidenceModel = { evidence: PublicAuditPublishedReportV2["evidence"]; notice: NoticeState; clarityReserve: boolean };
function selectBrowserEvidence(report: PublicAuditReport): EvidenceModel | null {
  if (!isV2(report) || !report.evidence.some(isBrowserStateEvidence)) return null;
  // Con control P5 el texto de Clarity sale en su propio bloque; la sección no lo repite.
  return { evidence: report.evidence, notice: selectNoticeState(report), clarityReserve: clarityControlOf(report) === undefined };
}

/** Orden actual de lectura del informe. Añadir un bloque es añadir una definición aquí. */
export const REPORT_BLOCKS: readonly BoundReportBlock[] = [
  bindReportBlock<BeforeChoiceConnectionsModel>({
    id: "before-choice-connections", order: 31, select: selectBeforeChoiceConnections,
    Component: ({ model }) => <BeforeChoiceConnectionsBlock model={model} />,
  }),
  bindReportBlock<ClarityBeforeChoiceModel>({
    id: "clarity-before-choice", order: 30, select: selectClarityBeforeChoice,
    Component: ({ model }) => <ClarityBeforeChoiceBlock model={model} />,
  }),
  bindReportBlock<VisitorAdviceModel>({
    id: "visitor-advice", order: 10, select: selectVisitorAdvice,
    Component: ({ model }) => <VisitorAdviceBlock model={model} />,
  }),
  bindReportBlock<readonly ReportTopicView[]>({
    id: "view-list", order: 15, select: (report) => nonEmpty(availableReportViews(report)),
    Component: ({ model }) => <ReportViewList views={model} />,
  }),
  bindReportBlock<PendingFindingsModel>({
    id: "pending-cookies", order: 90, view: "cookies", select: (report) => selectTopicPendingFindings(report, "cookies"),
    Component: ({ model }) => <PendingFindingsBlock model={model} />,
  }),
  bindReportBlock<PendingFindingsModel>({
    id: "pending-connections", order: 91, view: "conexiones", select: (report) => selectTopicPendingFindings(report, "conexiones"),
    Component: ({ model }) => <PendingFindingsBlock model={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "timeline", order: 150, select: (report) => report,
    Component: ({ model }) => <MethodBlock model={selectMethod(model)} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "consent", order: 50, view: "cookies", select: (report) => report,
    Component: ({ model }) => <ConsentJourneyBlock report={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "data", order: 70, view: "conexiones", select: (report) => report,
    Component: ({ model }) => <DataFlowsBlock report={model} />,
  }),
  bindReportBlock<LegitimateInterestModel>({
    id: "legitimate-interest", order: 80, view: "cookies", select: selectLegitimateInterestOptions,
    Component: ({ model }) => <LegitimateInterestBlock model={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "findings", order: 20, select: (report) => report,
    Component: ({ model }) => <PublicAuditReportFindingsSection report={model} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "sources", order: 160, select: (report) => (report.sources.length === 0 ? null : report),
    Component: ({ model }) => <SourcesBlock model={selectSources(model)} />,
  }),
  bindReportBlock<PublicAuditReport>({
    id: "coverage", order: 140, select: (report) => report,
    Component: ({ model }) => <CoverageBlock model={selectCoverage(model)} />,
  }),
  bindReportBlock<PublicAuditPublishedReportV2>({
    id: "measurements", order: 130, select: (report) => (isV2(report) ? report : null),
    Component: ({ model }) => <ConnectionSecurityBlock report={model} />,
  }),
  bindReportBlock<PerformanceModel>({
    id: "performance", order: PERFORMANCE_BLOCK_ORDER, select: selectPerformance,
    Component: ({ model }) => <PerformanceBlock model={model} />,
  }),
  bindReportBlock<AccessibilityModel>({
    id: ACCESSIBILITY_BLOCK_ID, order: ACCESSIBILITY_BLOCK_ORDER, select: selectAccessibility,
    Component: ({ model }) => <AccessibilityBlock model={model} />,
  }),
  bindReportBlock<TransparencyModel>({
    id: TRANSPARENCY_BLOCK_ID, order: TRANSPARENCY_BLOCK_ORDER, select: selectTransparency,
    Component: ({ model }) => <TransparencyBlock model={model} />,
  }),
  bindReportBlock<EvidenceModel>({
    id: "browser-state", order: 40, view: "cookies", select: (report) => selectPhaseEvidence(report, "before_consent"),
    Component: ({ model }) => <PublicAuditReportBrowserStateSection evidence={model.evidence} notice={model.notice} clarityReserve={model.clarityReserve} />,
  }),
  bindReportBlock<EvidenceModel>({
    id: "browser-state-rejected", order: 61, view: "cookies", select: (report) => selectPhaseEvidence(report, "rejected"),
    Component: ({ model }) => <PublicAuditReportBrowserStateSection evidence={model.evidence} notice={model.notice} phase="rejected" />,
  }),
];

/** Sin filas de la fase no hay bloque ni paso: así el recorrido no numera un paso vacío. */
function selectPhaseEvidence(report: PublicAuditReport, phase: BrowserStatePhase): EvidenceModel | null {
  const model = selectBrowserEvidence(report);
  return model && buildBrowserStateModel(model.evidence, phase) ? model : null;
}

/** Bloques que van dentro del resumen, justo después de la nota. */
export const REPORT_LEAD_BLOCKS: readonly BoundReportBlock[] = [
  bindReportBlock<PublicAuditReport>({
    id: "legal-lead", order: 10, select: (report) => (selectLegalProcedure(withoutInconclusiveBeforeChoice(report)) === null ? null : report),
    Component: ({ model }) => <PublicAuditReportLegalLead report={model} />,
  }),
];

export function renderLeadBlocks(report: PublicAuditReport): ReactElement[] {
  return sorted(REPORT_LEAD_BLOCKS).flatMap((block) => block.render(report) ?? []);
}

const sorted = (blocks: readonly BoundReportBlock[]) => [...blocks].sort((left, right) => left.order - right.order);

const nonEmpty = <T,>(items: readonly T[]): readonly T[] | null => items.length === 0 ? null : items;

/** Vistas de tema con algo que enseñar en este informe: una sin datos no se enlaza. */
export function availableReportViews(report: PublicAuditReport): ReportTopicView[] {
  return REPORT_TOPIC_VIEWS.filter((view) =>
    REPORT_BLOCKS.some((block) => block.view === view && block.render(report) !== null));
}

/** Pinta los bloques en orden estable; los que no tienen dato (`select` → `null`) se omiten. */
export function renderReportBlocks(
  report: PublicAuditReport,
  blocks: readonly BoundReportBlock[] = REPORT_BLOCKS.filter(({ view }) => view === "summary"),
): ReactElement[] {
  return sorted(blocks).flatMap((block) => block.render(report) ?? []);
}

/** Lo que se pinta bajo la cabecera de cada vista; el recorrido de cookies va numerado por pasos. */
export function renderViewBlocks(report: PublicAuditReport, view: ReportViewId): ReactElement[] {
  const blocks = REPORT_BLOCKS.filter((block) => block.view === view);
  if (view !== "cookies") return renderReportBlocks(report, blocks);
  return asSteps(sorted(blocks).flatMap((block) => {
    const element = block.render(report);
    return element === null ? [] : [{ id: block.id, element }];
  }), report);
}

function asSteps(rendered: readonly { id: string; element: ReactElement }[], report: PublicAuditReport): ReactElement[] {
  if (rendered.length === 0) return [];
  return [(
    <ol key="steps" className="ds-report-view-steps">
      {rendered.map(({ id, element }) => {
        const label = cookieStepLabel(id, report);
        return label === null ? <li key={id} className="ds-report-view-steps__extra">{element}</li> : (
          <li key={id}><p className="ds-report-view-steps__label">{label}</p>{element}</li>
        );
      })}
    </ol>
  )];
}

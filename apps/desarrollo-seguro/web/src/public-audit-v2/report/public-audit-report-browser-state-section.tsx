import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import {
  BROWSER_STATE_CLARITY_RESERVE_FACT,
  BROWSER_STATE_MEANING,
  BROWSER_STATE_PHASE_COPY,
  BROWSER_STATE_PUBLISHED_NOTE,
  BROWSER_STATE_TITLE,
  BROWSER_STATE_UNRECOGNIZED_KEYS_NOTE,
} from "../copy/browser-state-copy.js";
import { Pictogram } from "../ui/pictogram.js";
import { ReportBlock } from "../ui/report-block.js";
import { BrowserStateLegend } from "./blocks/browser-state-legend.js";
import { buildBrowserStateModel, observedClarityCommunicationBeforeChoice, type BrowserStatePhase } from "./blocks/browser-state-presenter.js";
import { BrowserStateProviders } from "./blocks/browser-state-providers.js";
import { BrowserStateTable } from "./blocks/browser-state-table.js";
import { BrowserStateTotals } from "./blocks/browser-state-totals.js";
import { BrowserStateUnrecognized } from "./blocks/browser-state-unrecognized.js";
import type { NoticeState } from "./blocks/notice-state.js";
import { MeasurementNotes } from "./public-audit-report-measurement-notes.js";
import "./public-audit-report-browser-state.scss";

export const BROWSER_STATE_SECTION_ID = BROWSER_STATE_PHASE_COPY.before_consent.id;
export const BROWSER_STATE_REJECTED_SECTION_ID = BROWSER_STATE_PHASE_COPY.rejected.id;

/**
 * Punto de entrada del bloque «Qué guarda tu navegador y con quién se conecta»: compone las piezas de `blocks/`.
 * No pinta nada si el informe no trae evidencia de navegador de esa fase. Por defecto, el estado antes de elegir.
 */
export function PublicAuditReportBrowserStateSection({
  evidence, phase = "before_consent", notice = "unknown", clarityReserve = true,
}: { evidence: PublicAuditPublishedReportV2["evidence"]; phase?: BrowserStatePhase; notice?: NoticeState; clarityReserve?: boolean }) {
  const model = buildBrowserStateModel(evidence, phase);
  if (model === null) return null;
  const copy = BROWSER_STATE_PHASE_COPY[phase];

  return (
    <ReportBlock
      id={copy.id}
      eyebrow={copy.eyebrow}
      nameIncludesEyebrow
      title={BROWSER_STATE_TITLE}
      meaning={BROWSER_STATE_MEANING}
      pictogram={<Pictogram name="wire" />}
      technical={<BrowserStateTable model={model} />}
    >
      <div className="ds-browser-state">
        <p>{copy.intro} {BROWSER_STATE_PUBLISHED_NOTE}</p>
        <p>{BROWSER_STATE_UNRECOGNIZED_KEYS_NOTE}</p>
        <MeasurementNotes observedAt={model.observedAt} disclaimer={false} conditions={phase === "before_consent"} noticeVisible={notice === "visible"} />
        {clarityReserve && phase === "before_consent" && observedClarityCommunicationBeforeChoice(evidence) && (
          <p>{BROWSER_STATE_CLARITY_RESERVE_FACT}</p>
        )}
        <BrowserStateTotals counts={model.counts} />
        <BrowserStateLegend />
        <BrowserStateProviders idPrefix={copy.id} model={model} />
        <BrowserStateUnrecognized idPrefix={copy.id} counts={model.unrecognized} />
      </div>
    </ReportBlock>
  );
}

export type { BrowserStatePhase };

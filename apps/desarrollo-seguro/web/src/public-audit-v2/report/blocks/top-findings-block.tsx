import { TOP_FINDINGS_COPY } from "../../copy/top-findings-copy.js";
import { PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1, PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1 } from "../../legal-texts/approved-legal-texts.js";
import { FactCard } from "../../ui/fact-card.js";
import { ReportBlock } from "../../ui/report-block.js";
import { ReportLinkButton } from "../../ui/report-link-button.js";
import { focusReportTarget, prefersReducedMotion } from "../focus-report-target.js";
import { FINDING_SEVERITY_LABEL, formatAuditDate } from "../public-audit-report-copy.js";
import { SourceReferences } from "./source-references.js";
import type { TopFindingModel, TopFindingsModel } from "./top-findings-presenter.js";
import "./top-findings.scss";

/** Resumen de los hallazgos más importantes, siempre visible; el detalle completo de cada uno está más abajo. */
export function TopFindingsBlock({ model }: { model: TopFindingsModel }) {
  return (
    <div className="ds-top-findings">
      <ReportBlock id="top-findings" title={TOP_FINDINGS_COPY.title} meaning={TOP_FINDINGS_COPY.meaning}>
        <ol className="ds-top-findings__list">
          {model.items.map((item) => <li key={item.findingId}><TopFinding item={item} /></li>)}
        </ol>
        {model.items.some(({ level }) => level === "legal-proven") && (
          <div className="ds-top-findings__legal-notes">
            <p className="ds-fact__text"><b>Condiciones de medición:</b> {PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1}</p>
            <p className="ds-fact__text">{PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1}</p>
          </div>
        )}
      </ReportBlock>
    </div>
  );
}

function TopFinding({ item }: { item: TopFindingModel }) {
  const open = () => focusReportTarget(item.cardId, { doc: document, reducedMotion: prefersReducedMotion(window) });
  return (
    <FactCard id={`top-${item.cardId}`} level={item.level} heading={item.heading} phase={item.phaseLabel}>
      {item.descriptionParagraphs.map((paragraph) => <p className="ds-fact__text" key={paragraph}>{paragraph}</p>)}
      {item.noNotice && <p className="ds-fact__note">{item.noNotice.qualifiedNote}</p>}
      <dl className="ds-fact__meta">
        <div><dt>{FINDING_SEVERITY_LABEL}</dt><dd>{item.severityLabel}</dd></div>
        <div><dt>Certeza</dt><dd>{item.certaintyLabel}</dd></div>
        <div><dt>Fase</dt><dd>{item.phaseLabel}</dd></div>
        {item.observedAt !== null && <div><dt>Fecha de observación</dt><dd>{formatAuditDate(item.observedAt)} UTC</dd></div>}
      </dl>
      <SourceReferences titles={item.sourceTitles} />
      {item.noNotice && (
        <div className="ds-fact__provision">
          <p className="ds-fact__text"><b>{item.noNotice.disclaimerHeading}</b></p>
          {item.noNotice.disclaimer.map((paragraph) => <p className="ds-fact__note" key={paragraph}>{paragraph}</p>)}
        </div>
      )}
      <p className="ds-top-findings__open"><ReportLinkButton onClick={open}>{TOP_FINDINGS_COPY.open}</ReportLinkButton></p>
    </FactCard>
  );
}

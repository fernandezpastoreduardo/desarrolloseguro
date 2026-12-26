import { FINDING_SEVERITY_LABEL } from "../public-audit-report-copy.js";
import { PUBLIC_AUDIT_ACCREDITED_FINDING_STATEMENT_V1 } from "../../legal-texts/approved-legal-texts.js";
import { Pictogram } from "../../ui/pictogram.js";
import { FactCard } from "../../ui/fact-card.js";
import { ReportBlock } from "../../ui/report-block.js";
import { NO_NOTICE_CONDUCT_HEADING } from "../../copy/no-notice-copy.js";
import { KEY_POINTS_COPY } from "../../copy/key-points-copy.js";
import { LEGAL_FINDINGS_COPY } from "../../copy/legal-findings-copy.js";
import { MeasurementNotes } from "./measurement-notes.js";
import { SourceReferences } from "./source-references.js";
import { legalFindingCardId } from "./legal-finding-card-id.js";
import type { LegalFindingCardModel, LegalFindingsModel, NoNoticeCardModel } from "./legal-findings-presenter.js";
import "./legal-findings-block.scss";

/**
 * Hallazgos jurídicos acreditados. Siempre visibles, nunca en un plegable (norma 19). Sin calificación administrativa
 * ni cuantías: el artículo se cita como requisito.
 */
export function LegalFindingsBlock({ model }: { model: LegalFindingsModel }) {
  return (
    <ReportBlock
      id="legal-findings"
      eyebrow={LEGAL_FINDINGS_COPY.count(model.cards.length)}
      title={LEGAL_FINDINGS_COPY.title}
      meaning={LEGAL_FINDINGS_COPY.meaning}
      level="legal-proven"
      pictogram={<Pictogram name="balance" tone="bad" />}
    >
      <ul className="ds-fact-list">
        {model.cards.map((card) => (
          <li key={card.findingId}>
            {card.plainTitle !== null && <p className="ds-legal-plain">{card.plainTitle}</p>}
            <LegalFindingCard card={card} />
          </li>
        ))}
      </ul>
      {model.absenceNotice ? (
        <p className="ds-fact__note ds-fact__note--inconclusive" data-testid="absence-notice"><b>{model.absenceNotice.label}.</b> {model.absenceNotice.text}</p>
      ) : null}
    </ReportBlock>
  );
}

function LegalFindingCard({ card }: { card: LegalFindingCardModel }) {
  return (
    <FactCard id={legalFindingCardId(card.findingId)} level="legal-proven" heading={card.heading} phase={card.phaseLabel}>
      {card.plainDetail !== null && (
        <>
          <p className="ds-fact__text"><b>{KEY_POINTS_COPY.happensLabel}.</b> {card.plainDetail.happens}</p>
          {card.plainDetail.todo === null ? null
            : <p className="ds-fact__text"><b>{KEY_POINTS_COPY.todoLabel}.</b> {card.plainDetail.todo}</p>}
        </>
      )}
      <p className="ds-fact__text">{PUBLIC_AUDIT_ACCREDITED_FINDING_STATEMENT_V1}</p>
      {card.descriptionParagraphs.map((paragraph) => <p className="ds-fact__text" key={paragraph}>{paragraph}</p>)}
      {card.noNotice ? <p className="ds-fact__note">{card.noNotice.qualifiedNote}</p> : null}
      <MeasurementNotes observedAt={card.observedAt} conditions={card.conditions} disclaimer />
      {card.conductLabel ? <ConductLine card={card} /> : null}
      {card.provisions.map((provision) => (
        <div className="ds-fact__provision" key={provision.key}>
          <p className="ds-fact__text"><b>Requisito indicado:</b> {provision.lawTitle}, art. {provision.article}.</p>
          <p className="ds-fact__text"><b>Vía de actuación:</b> {provision.actionRouteLabel}</p>
          <p className="ds-fact__note">Revisión jurídica: {provision.reviewedAt}.</p>
          <SourceReferences titles={provision.sourceTitles} />
        </div>
      ))}
      <dl className="ds-fact__meta">
        <div><dt>{FINDING_SEVERITY_LABEL}</dt><dd>{card.severityLabel}</dd></div>
        <div><dt>Certeza</dt><dd>{card.certaintyLabel}</dd></div>
        <div><dt>Fase</dt><dd>{card.phaseLabel}</dd></div>
      </dl>
      <SourceReferences titles={card.sourceTitles} />
      {card.noNotice ? <NoNoticeDisclaimer notice={card.noNotice} /> : null}
    </FactCard>
  );
}

function ConductLine({ card }: { card: LegalFindingCardModel }) {
  const heading = card.noNotice ? NO_NOTICE_CONDUCT_HEADING : "Conducta";
  const text = card.conductLabel?.endsWith(".") ? card.conductLabel : `${card.conductLabel}.`;
  return <p className="ds-fact__text"><b>{heading}:</b> {text}</p>;
}

function NoNoticeDisclaimer({ notice }: { notice: NoNoticeCardModel }) {
  return (
    <div className="ds-fact__provision">
      <p className="ds-fact__text"><b>{notice.disclaimerHeading}</b></p>
      {notice.disclaimer.map((paragraph) => <p className="ds-fact__note" key={paragraph}>{paragraph}</p>)}
    </div>
  );
}

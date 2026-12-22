import { CONSENT_STAGE_TECHNICAL_COPY } from "../../copy/consent-stage-copy.js";
import type { ChipIconName } from "../../ui/chip-icon.js";
import { ReportChip } from "../../ui/report-chip.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { ConsentStageModel } from "./consent-journey-stage-presenter.js";
import "./consent-journey-stage.scss";

// Variante neutra para los tres estados: ni rojo de infracción ni verde de logro. El significado va en el texto.
const STATUS_ICONS: Readonly<Record<ConsentStageModel["status"], ChipIconName>> = {
  not_applicable: "dash",
  applicable: "eye",
  indeterminate: "clock",
};

/** Cabecera del bloque: etiqueta de la etapa, texto literal del dictamen y, cerrado, el código técnico del motivo. */
export function ConsentJourneyStageHeader({ stage }: { stage: ConsentStageModel }) {
  return (
    <div className="ds-consent-stage" data-status={stage.status}>
      <ReportChip tone="na" icon={STATUS_ICONS[stage.status]}>{stage.label}</ReportChip>
      {stage.paragraphs.map((paragraph) => <p key={paragraph} className="ds-consent-stage__text">{paragraph}</p>)}
      <TechnicalDetails summary={CONSENT_STAGE_TECHNICAL_COPY.summary}>
        <dl className="ds-consent-stage__technical">
          <div><dt>{CONSENT_STAGE_TECHNICAL_COPY.statusTerm}</dt><dd><code>{stage.status}</code></dd></div>
          <div><dt>{CONSENT_STAGE_TECHNICAL_COPY.motiveTerm}</dt><dd><code>{stage.motive}</code></dd></div>
        </dl>
      </TechnicalDetails>
    </div>
  );
}

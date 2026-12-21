import { LEGITIMATE_INTEREST_COPY } from "../../copy/legitimate-interest-copy.js";
import { LevelBadge } from "../../ui/level-badge.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import type { LegitimateInterestModel } from "./legitimate-interest-presenter.js";
import "./legitimate-interest.scss";

/**
 * Bloque «Opciones del aviso»: título y texto literales del informe, nivel «Hecho medido» y fase.
 * Sin cuantía, precepto, calificación ni consecuencia (dictamen #6, pieza A; decisión UI-15 opción a).
 */
export function LegitimateInterestBlock({ model }: { model: LegitimateInterestModel }) {
  return (
    <ReportBlock
      id={LEGITIMATE_INTEREST_COPY.id}
      eyebrow={LEGITIMATE_INTEREST_COPY.eyebrow}
      title={model.blockTitle}
      pictogram={<Pictogram name="balance" />}
    >
      <div className="ds-legitimate-interest__level"><LevelBadge level="measured-fact" /></div>
      <p className="ds-legitimate-interest__phase">{LEGITIMATE_INTEREST_COPY.phase}</p>
      <p className="ds-legitimate-interest__text">{model.text}</p>
    </ReportBlock>
  );
}

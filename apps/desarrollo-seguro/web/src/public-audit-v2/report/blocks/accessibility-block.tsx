import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_BLOCK_ID, ACCESSIBILITY_PROVISIONAL_COPY } from "../../copy/accessibility-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import type { AccessibilityModel } from "./accessibility-presenter.js";
import { AccessibilityProfileCard } from "./accessibility-profile-card.js";
import { AccessibilityTechnical } from "./accessibility-technical.js";
import "./accessibility.scss";

// Todos los textos jurídicos van siempre visibles, nunca plegados (Q3).
const LITERALS = [
  ["page-scope", ACCESSIBILITY_APPROVED_COPY.pageScope],
  ["legal-scope", ACCESSIBILITY_APPROVED_COPY.legalScope],
  ["limitations", ACCESSIBILITY_APPROVED_COPY.limitations],
  ["common", ACCESSIBILITY_APPROVED_COPY.common],
  ["revision", ACCESSIBILITY_APPROVED_COPY.revisionRectification],
  ["zero-weight", ACCESSIBILITY_PROVISIONAL_COPY.zeroWeight],
] as const;

/**
 * Bloque «Comprobaciones automáticas de accesibilidad» (F2, orden 110). Peso cero: ningún anillo, número ni nota.
 * Dos columnas de perfil que se apilan en móvil, textos jurídicos siempre visibles y detalle técnico cerrado.
 */
export function AccessibilityBlock({ model }: { model: AccessibilityModel }) {
  return (
    <ReportBlock
      id={ACCESSIBILITY_BLOCK_ID}
      eyebrow={ACCESSIBILITY_PROVISIONAL_COPY.eyebrow}
      title={ACCESSIBILITY_APPROVED_COPY.title}
      meaning={ACCESSIBILITY_APPROVED_COPY.method}
      state={model.state}
      pictogram={<Pictogram name="checks" />}
      technical={<AccessibilityTechnical technical={model.technical} />}
    >
      <div className="ds-accessibility">
        {model.state === "incomplete" ? <p className="ds-accessibility__state-note">{REPORT_STATE_COPY.incomplete.explanation}</p> : null}
        {model.globalNoIssues === null ? null : <p className="ds-accessibility__global">{model.globalNoIssues}</p>}
        <div className="ds-accessibility__profiles">
          {model.profiles.map((profile) => <AccessibilityProfileCard key={profile.profile} profile={profile} />)}
        </div>
        <ul className="ds-accessibility__literals">
          {LITERALS.map(([key, text]) => <li key={key} className="ds-accessibility__literal" data-literal={key}>{text}</li>)}
        </ul>
      </div>
    </ReportBlock>
  );
}

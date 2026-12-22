import { LEGAL_RECTIFICATION_HREF_V1 } from "../public-audit-report-legal-common-block.js";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_BLOCK_ID, ACCESSIBILITY_D18_APPROVED_COPY } from "../../copy/accessibility-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { AccessibilityMethodFold } from "./accessibility-method-fold.js";
import type { AccessibilityModel } from "./accessibility-presenter.js";
import { AccessibilityProfileCard } from "./accessibility-profile-card.js";
import { AccessibilityTechnical } from "./accessibility-technical.js";
import "./accessibility.scss";

/**
 * Lo esencial va siempre visible (A11, dictamen n.º 18): el texto consolidado y, justo después, A8; luego el alcance
 * jurídico, el de la página, el texto común, las limitaciones con A10 y la revisión. Un solo bloque de contexto común
 * (A6), no uno por perfil.
 */
const LITERALS = [
  ["consolidated", ACCESSIBILITY_D18_APPROVED_COPY.consolidated],
  ["zero-weight", ACCESSIBILITY_D18_APPROVED_COPY.zeroWeight],
  ["legal-scope", ACCESSIBILITY_APPROVED_COPY.legalScope],
  ["page-scope", ACCESSIBILITY_APPROVED_COPY.pageScope],
  ["common", ACCESSIBILITY_APPROVED_COPY.common],
  ["limitations", ACCESSIBILITY_APPROVED_COPY.limitations],
  ["language-scope", ACCESSIBILITY_D18_APPROVED_COPY.languageScope],
  ["revision", ACCESSIBILITY_APPROVED_COPY.revisionRectification],
] as const;

/**
 * Bloque «Comprobaciones automáticas de accesibilidad» (F2, orden 110). Peso cero: ningún anillo, número ni nota.
 * Dos columnas de perfil que se apilan en móvil, textos esenciales visibles, plegable de método y detalle técnico cerrados.
 */
export function AccessibilityBlock({ model }: { model: AccessibilityModel }) {
  return (
    <ReportBlock
      id={ACCESSIBILITY_BLOCK_ID}
      eyebrow={ACCESSIBILITY_D18_APPROVED_COPY.eyebrow}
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
        <p className="ds-accessibility__review">
          <a href={LEGAL_RECTIFICATION_HREF_V1}>{ACCESSIBILITY_D18_APPROVED_COPY.reviewLink}</a>
        </p>
        <AccessibilityMethodFold />
      </div>
    </ReportBlock>
  );
}

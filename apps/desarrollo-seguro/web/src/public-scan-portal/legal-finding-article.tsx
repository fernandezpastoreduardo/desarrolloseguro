import { ExternalLink } from "../safe-url/safe-external-link.js";
import { type LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import { LegalFindingEvidenceList } from "./legal-finding-evidence-list.js";
import "./legal-chip.scss";
import {
  getLegalFindingInfringementLabel,
  getLegalFindingMaximumLabel,
  getLegalFindingPrecept,
} from "./legal-finding-labels.js";

export function LegalFindingArticle({ finding }: { finding: LegalCookieFinding }) {
  return (
    <article className="ds-portal__legal-finding" data-status="infraccion_legal_acreditada">
      <span className="ds-portal__legal-chip">Incumplimiento legal acreditado</span>
      <h4>{finding.title}</h4>
      <dl className="ds-portal__legal-finding-facts">
        <div>
          <dt>Conducta</dt>
          <dd>{finding.description}</dd>
        </div>
        <div>
          <dt>Precepto</dt>
          <dd>{getLegalFindingPrecept(finding)}</dd>
        </div>
        <div>
          <dt>Tipificación</dt>
          <dd>{getLegalFindingInfringementLabel(finding)}</dd>
        </div>
        <div>
          <dt>Organismo competente</dt>
          <dd>{finding.authority}</dd>
        </div>
        <div>
          <dt>Multa legal máxima</dt>
          <dd>{getLegalFindingMaximumLabel(finding)}</dd>
        </div>
      </dl>
      <p className="ds-portal__legal-finding-label">Hechos observados</p>
      <LegalFindingEvidenceList ruleId={finding.ruleId} evidence={finding.evidence} />
      <p className="ds-portal__legal-finding-sources">
        Fuentes oficiales: {finding.articles.map((article, index) => (
          <span key={finding.ruleId + "-" + article.article}>
            {index > 0 ? " · " : ""}<ExternalLink url={article.url}>LSSI, artículo {article.article}</ExternalLink>
          </span>
        ))}.
      </p>
    </article>
  );
}

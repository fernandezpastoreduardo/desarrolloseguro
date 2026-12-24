import { ExternalLink } from "../safe-url/safe-external-link.js";
import { type PublicLegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import { LegalFindingEvidenceList } from "./legal-finding-evidence-list.js";
import "./legal-chip.scss";
import { getLegalFindingPrecept, getLegalFindingPublishedArticles } from "./legal-finding-labels.js";

export function LegalFindingArticle({ finding }: { finding: PublicLegalCookieFinding }) {
  const publishedArticles = getLegalFindingPublishedArticles(finding);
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
          <dd>{getLegalFindingPrecept()}</dd>
        </div>
        <div>
          <dt>Organismo competente</dt>
          <dd>{finding.authority}</dd>
        </div>
      </dl>
      <p className="ds-portal__legal-finding-label">Hechos observados</p>
      <LegalFindingEvidenceList ruleId={finding.ruleId} evidence={finding.evidence} />
      <p className="ds-portal__legal-finding-sources">
        Fuentes oficiales: {publishedArticles.map((article, index) => (
          <span key={finding.ruleId + "-" + article.article}>
            {index > 0 ? " · " : ""}<ExternalLink url={article.url}>LSSI, artículo {article.article}</ExternalLink>
          </span>
        ))}.
      </p>
    </article>
  );
}

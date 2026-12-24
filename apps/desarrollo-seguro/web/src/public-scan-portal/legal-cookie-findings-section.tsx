import { type PublicLegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import { LegalFindingArticle } from "./legal-finding-article.js";
import "./legal-cookie-findings.scss";

export function LegalCookieFindingsSection({ findings }: { findings: PublicLegalCookieFinding[] }) {
  return (
    <section className="ds-portal__legal-findings" aria-labelledby="legal-cookie-findings-heading">
      <h3 id="legal-cookie-findings-heading">Incumplimientos legales acreditados</h3>
      {findings.map((finding) => (
        <LegalFindingArticle key={finding.ruleId} finding={finding} />
      ))}
    </section>
  );
}

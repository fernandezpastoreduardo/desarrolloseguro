import { type LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";

export function LegalCookieFindingsSection({ findings }: { findings: LegalCookieFinding[] }) {
  return (
    <section className="ds-portal__provider-contradiction" aria-labelledby="legal-cookie-findings-heading">
      <h3 id="legal-cookie-findings-heading">Incumplimientos legales acreditados</h3>
      {findings.map((finding) => (
        <article key={finding.ruleId} data-status="infraccion_legal_acreditada">
          <h4>{finding.title}</h4>
          <p>{finding.description}</p>
          <p>
            Norma: LSSI, artículos {finding.articles.map(({ article }) => article).join(", ")}.
            {" "}Autoridad competente: {finding.authority}.
          </p>
          <p>
            Máximo legal previsto: {finding.sanction.maximum.toLocaleString("es-ES")} {finding.sanction.currency}.
          </p>
          <p>Hechos observados:</p>
          <ul>
            {finding.evidence.map((evidence, index) => (
              <li key={finding.ruleId + "-" + index}>
                Cookie {evidence.cookieName} en {evidence.cookieDomain}; {evidence.provider}, finalidad {evidence.purpose};
                {" "}{evidence.flow === "initial" ? "antes de elegir" : evidence.flow === "information_notice"
                  ? evidence.phase === "after_choice" ? "después de cerrar el aviso con «Entendido»" : "después de recargar tras cerrar el aviso"
                  : evidence.phase === "after_choice" ? "después de rechazar" : "después de recargar el rechazo"}
                {" "}({evidence.capturedAtMs} ms).
                {evidence.auditBlockedRequestHosts?.length ? (
                  <> Solicitud observada {evidence.corroborationPhase === "before_choice" ? "antes de elegir" : "en esta fase"} a {evidence.auditBlockedRequestHosts.join(", ")} bloqueada por el auditor antes de transmitirse.</>
                ) : null}
                {evidence.corroborationPhase === "before_choice" && !evidence.auditBlockedRequestHosts?.length ? (
                  <> Atribución del proveedor corroborada por una solicitud de la misma cookie antes de elegir.</>
                ) : null}
              </li>
            ))}
          </ul>
          <p>
            Fuentes oficiales: {finding.articles.map((article, index) => (
              <span key={finding.ruleId + "-" + article.article}>
                {index > 0 ? " · " : ""}<a href={article.url} target="_blank" rel="noopener noreferrer">LSSI, artículo {article.article}</a>
              </span>
            ))}.
          </p>
        </article>
      ))}
    </section>
  );
}

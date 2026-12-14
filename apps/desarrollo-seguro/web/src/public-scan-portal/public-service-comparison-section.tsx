import { PUBLIC_SERVICE_PROVIDER_INFO } from "@desarrolloseguro/core/public-service-catalog";
import { type PublicServiceComparison } from "./public-scan-contract.js";

export function getPublicServiceComparisonSummary(comparison: PublicServiceComparison): string {
  if (comparison.reasonCode === "auditor_error") {
    return "La comparación de servicios sigue en revisión porque falló una comprobación técnica.";
  }
  if (comparison.reasonCode === "public_policy_missing") {
    return "No se encontró información pública suficiente para conocer y contrastar los servicios externos del sitio.";
  }
  if (comparison.reasonCode === "observed_service_undisclosed") {
    return "Incumplimiento observado: se detectó un servicio externo sin información pública del sitio que identifique su finalidad.";
  }
  if (comparison.reasonCode === "provider_documentation_contradiction") {
    return "Se confirmó una contradicción entre lo que declara el sitio y la documentación oficial de un proveedor.";
  }
  return "Los servicios externos observados aparecen explicados por el sitio. Los servicios declarados que no se vieron durante esta revisión se muestran aparte y no se consideran actividad confirmada.";
}

function LegalSupportingSources({
  sources,
  collapsible,
}: {
  sources: Record<string, Array<{ sourceId: string; title: string; url: string; excerpt: string }>>;
  collapsible: boolean;
}) {
  const sourceList = (
    <ul>
      {Object.entries(sources).flatMap(([element, items]) =>
        items.map((source) => (
          <li key={`${element}-${source.sourceId}`}>
            <b>{getLegalEvidenceElementLabel(element)}:</b>{" "}
            <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
            {source.excerpt ? <blockquote>{source.excerpt}</blockquote> : null}
          </li>
        )),
      )}
    </ul>
  );
  if (!collapsible) {
    return (
      <div>
        <p><strong>Fuentes de los elementos legales</strong></p>
        {sourceList}
      </div>
    );
  }
  return (
    <details>
      <summary>Fuentes de los elementos legales</summary>
      {sourceList}
    </details>
  );
}

export function PublicServiceComparisonSection({
  comparison,
  observedDomains,
  catalogVersion,
  embedded = false,
}: {
  comparison: PublicServiceComparison;
  observedDomains: string[];
  catalogVersion?: string | null;
  embedded?: boolean;
}) {
  const classifiedDomains = new Set(comparison.items.flatMap(({ observedDomains: domains }) => domains));
  const otherObservedDomains = observedDomains.filter((domain) => !classifiedDomains.has(domain));
  const Wrapper = embedded ? "div" : "section";
  return (
    <Wrapper
      className="ds-portal__public-services"
      aria-labelledby={embedded ? undefined : "public-services-heading"}
      data-embedded={embedded ? "true" : undefined}
    >
      {!embedded && <h3 id="public-services-heading">Servicios externos detectados</h3>}
      {!embedded && <p>{getPublicServiceComparisonSummary(comparison)}</p>}
      {!embedded && catalogVersion && <p>Versión del catálogo oficial aplicado: <code>{catalogVersion}</code></p>}
      {comparison.items.length > 0 && (
        <ul className="ds-portal__public-service-list">
          {comparison.items.map((item) => {
            const info = PUBLIC_SERVICE_PROVIDER_INFO[item.providerId] ?? null;
            const label = info?.displayName ?? (item.providerId.startsWith("dst_") ? "Destino externo sin proveedor atribuido" : item.providerId);
            const stateLabel = item.observation === "observed_and_declared"
              ? "Correcto · observado y explicado"
              : item.observation === "observed"
                ? comparison.status === "unknown"
                  ? "Servicio observado · declaración sin comprobar"
                  : "Servicio observado · sin finalidad declarada"
                : comparison.status === "unknown"
                  ? "Declarado · observación incompleta"
                  : "Declarado · no observado en esta revisión";
            return (
              <li key={item.providerId} data-observation={item.observation}>
                <div className="ds-portal__public-service-heading">
                  {!embedded && <h4>{label}</h4>}
                  <strong>{stateLabel}</strong>
                </div>
                {item.declaredPurposes.length > 0 && (
                  <p><b>Qué explica el sitio:</b> {item.declaredPurposes.map(getPublicPurposeLabel).join(", ")}.</p>
                )}
                {item.observedDomains.length > 0 && (
                  <p><b>Conexiones observadas:</b> {item.observedDomains.join(", ")}.</p>
                )}
                {info && (
                  <>
                    <p>{info.serviceSummary}</p>
                    <p className="ds-portal__public-service-sources">
                      Fuentes oficiales del proveedor: {info.officialDocuments?.length
                        ? info.officialDocuments.map((document, index) => (
                          <span key={document.documentId}>
                            {index > 0 ? " · " : ""}
                            <a href={document.url} target="_blank" rel="noopener noreferrer">
                              {getOfficialDocumentLabel(document.kind)}
                            </a>
                          </span>
                        ))
                        : <>
                          <a href={info.serviceSourceUrl} target="_blank" rel="noopener noreferrer">descripción del servicio</a>
                          {" · "}<a href={info.privacyPolicyUrl} target="_blank" rel="noopener noreferrer">política de privacidad</a>
                        </>}.
                    </p>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {comparison.providerDocumentation?.filter(({ status }) => status === "contradiction_confirmed").map((finding) => (
        <article className="ds-portal__provider-contradiction" key={finding.providerId}>
          <h4>{PUBLIC_SERVICE_PROVIDER_INFO[finding.providerId]?.displayName ?? finding.providerId}: contradicción documental confirmada</h4>
          {finding.comparisons.filter(({ relation }) => relation === "opposes").map((item) => (
            <div className="ds-portal__provider-contradiction-evidence" key={`${finding.providerId}-${item.factId}`}>
              <p><b>Declaración del sitio:</b> {item.siteStatement.excerpt}</p>
              <p><b>Fuente del sitio:</b> <a href={item.siteStatement.url} target="_blank" rel="noopener noreferrer">{item.siteStatement.title}</a></p>
              <p><b>Hecho documentado por el proveedor:</b> {item.providerFact.excerpt}</p>
              <p><b>Fuente oficial del proveedor:</b> <a href={item.providerFact.url} target="_blank" rel="noopener noreferrer">{item.providerFact.title}</a></p>
              {item.legalFinding && (
                <div className="ds-portal__provider-legal-finding" data-status="infraccion_legal_acreditada">
                  <strong>Incumplimiento legal acreditado</strong>
                  <p>{item.legalFinding.instrument}, artículos {item.legalFinding.articles.join(", ")}. Organismo competente: {item.legalFinding.authority}.</p>
                  {item.legalFinding.officialSources && (
                    <p>Fuentes jurídicas oficiales: {item.legalFinding.officialSources.map((source, index) => (
                      <span key={source.sourceId}>
                        {index > 0 ? " · " : ""}<a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                        {` (${source.issuer}; ${source.checkedAt.slice(0, 10)})`}
                      </span>
                    ))}.</p>
                  )}
                  <p>Escala sancionadora prevista: {item.legalFinding.sanction.alternatives.map((scale) =>
                    scale.type === "fixed_amount" ? `${scale.amount?.toLocaleString("es-ES")} ${scale.currency}` : `${scale.percentage} % del volumen de negocio mundial anual`,
                  ).join(" o ")} (la cuantía concreta la determina el organismo competente).</p>
                  {item.legalFinding.supportingSources && (
                    <LegalSupportingSources
                      sources={item.legalFinding.supportingSources}
                      collapsible={!embedded}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </article>
      ))}
      {comparison.providerDocumentation?.filter(({ status }) => status === "source_not_located" || status === "source_unavailable" || status === "not_comparable").map((finding) => (
        <article className="ds-portal__provider-contradiction" key={`documentation-${finding.providerId}`}>
          <h4>{PUBLIC_SERVICE_PROVIDER_INFO[finding.providerId]?.displayName ?? (finding.providerId.startsWith("dst_") ? "Destino externo sin proveedor atribuido" : finding.providerId)}: documentación oficial</h4>
          {finding.status === "source_not_located" && <p>No se localizó documentación oficial con las fuentes permitidas. Esto no demuestra que el proveedor carezca de documentación.</p>}
          {finding.status === "source_unavailable" && <p>La documentación oficial localizada no pudo recuperarse; se conserva su enlace y estado técnico.</p>}
          {finding.status === "not_comparable" && <p>Hay documentación oficial catalogada, pero no se pudo comparar con una declaración explícita equivalente del sitio.</p>}
          {finding.sourceEvidence && finding.sourceEvidence.length > 0 && (
            <ul>{finding.sourceEvidence.map((source) => (
              <li key={source.documentId}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                {` · ${source.status} · ${source.checkedAt}`}
                {source.sha256 ? ` · SHA-256 ${source.sha256}` : ""}
              </li>
            ))}</ul>
          )}
        </article>
      ))}
      {otherObservedDomains.length > 0 && (
        <div className="ds-portal__unclassified-services">
          <h4>Otros dominios externos observados</h4>
          <p>Estos dominios se registraron en la observación; no se atribuyen a una empresa ni a un tratamiento sin evidencia que los vincule.</p>
          <ul>{otherObservedDomains.map((domain) => <li key={domain}>{domain}</li>)}</ul>
        </div>
      )}
    </Wrapper>
  );
}

function getLegalEvidenceElementLabel(element: string): string {
  const labels: Record<string, string> = {
    site_denies_or_omits_recipient: "Lo que declara el sitio sobre el destinatario",
    provider_receives_matching_data: "Lo que documenta el proveedor sobre la recepción",
    personal_data_in_flow: "Datos personales identificados en el flujo",
    audited_entity_is_controller: "Identificación de la entidad responsable",
    data_origin_is_established: "Origen de los datos",
    aepd_jurisdiction_is_established: "Competencia de la AEPD",
  };
  return labels[element] ?? "Elemento legal acreditado";
}

function getOfficialDocumentLabel(kind: string): string {
  const labels: Record<string, string> = {
    privacy: "información de privacidad",
    terms: "términos y condiciones",
    dpa: "acuerdo de tratamiento de datos",
    subprocessors: "lista de subencargados",
    "service-documentation": "documentación del servicio",
  };
  return labels[kind] ?? "documentación oficial";
}

function getPublicPurposeLabel(purposeId: string): string {
  const labels: Record<string, string> = {
    analytics: "medición de visitas y uso",
    advertising: "publicidad y medición de campañas",
    social: "integración con redes sociales",
    consent: "gestión de preferencias de privacidad",
    payments: "gestión de pagos",
    hosting: "alojamiento e infraestructura",
    support: "atención y soporte",
    security: "seguridad y prevención del fraude",
    ai_processing: "procesamiento de solicitudes de inteligencia artificial",
  };
  return labels[purposeId] ?? "una finalidad que el sitio identifica en su política";
}


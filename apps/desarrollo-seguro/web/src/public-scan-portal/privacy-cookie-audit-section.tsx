import { ExternalLink } from "../safe-url/safe-external-link.js";
import { type PrivacyAssessment } from "@desarrolloseguro/core/privacy-score";

type PrivacyCookieAudit = NonNullable<PrivacyAssessment["evidence"]["cookieAudit"]>;

export function PrivacyCookieAuditSection({ audit }: { audit: PrivacyCookieAudit }) {
  const catalog = new Map(audit.catalog.map((entry) => [entry.ruleId, entry]));
  const renderSnapshot = (
    label: string,
    snapshot: PrivacyCookieAudit["initial"],
    missingStageMessage = "Sin resultado: el auditor no capturó esta etapa.",
  ) => (
    <article className="ds-portal__cookie-stage" key={label}>
      <h5>{label}</h5>
      <p>{snapshot === null
        ? missingStageMessage
        : snapshot.complete && snapshot.cookieCount !== null
          ? `${snapshot.cookieCount} ${snapshot.cookieCount === 1 ? "cookie" : "cookies"} observadas; ${snapshot.matchedCookieCount} coincidencias de catálogo${snapshot.cookieCount > snapshot.cookies.length ? ` (se muestran ${snapshot.cookies.length} de ${snapshot.cookieCount})` : ""}`
          : "Inventario incompleto; el recuento total no está disponible."}</p>
      {snapshot?.cookies.length ? (
        <ul>
          {snapshot.cookies.map((cookie) => (
            <li key={`${cookie.name}-${cookie.domain}`}>
              <strong>{cookie.name}</strong> · {cookie.domain}
              {cookie.ruleIds.length === 0 && (
                <span className="ds-portal__cookie-match">Sin coincidencia en el catálogo consultado; finalidad no clasificada.</span>
              )}
              {cookie.ruleIds.map((ruleId) => {
                const entry = catalog.get(ruleId);
                if (!entry) return null;
                return (
                  <span className="ds-portal__cookie-match" key={ruleId}>
                    {entry.classification === "confirmed" ? entry.provider : "Proveedor sin confirmar"} · {getCookieCategoryLabel(entry.category)} · {entry.purpose}
                    {" "}<ExternalLink url={entry.sourceUrl}>Fuente oficial</ExternalLink>
                  </span>
                );
              })}
            </li>
          ))}
        </ul>
      ) : snapshot?.complete ? <p>No se identificaron coincidencias de catálogo en esta etapa.</p> : null}
    </article>
  );

  const flows = [
    { heading: "Primera visita", snapshots: [renderSnapshot("Antes de elegir", audit.initial)] },
    ...(audit.informationNoticeAcknowledgement && audit.informationNoticeAcknowledgement.status !== "not_applicable"
      ? [{ heading: "Aviso informativo · perfil limpio", snapshots: [
        renderSnapshot("Antes de pulsar «Entendido»", audit.informationNoticeAcknowledgement.beforeChoice),
        renderSnapshot("Después de pulsar «Entendido»", audit.informationNoticeAcknowledgement.afterChoice, getMissingFlowMessage(audit.informationNoticeAcknowledgement.status)),
        renderSnapshot("Después de recargar", audit.informationNoticeAcknowledgement.afterReload, getMissingFlowMessage(audit.informationNoticeAcknowledgement.status)),
      ] }]
      : []),
    { heading: "Rechazo · perfil limpio", snapshots: [
      renderSnapshot("Antes del rechazo", audit.reject.beforeChoice),
      renderSnapshot("Después de rechazar", audit.reject.afterChoice, getMissingFlowMessage(audit.reject.status)),
      renderSnapshot("Después de recargar", audit.reject.afterReload, getMissingFlowMessage(audit.reject.status)),
    ] },
    { heading: "Aceptación · perfil limpio", snapshots: [
      renderSnapshot("Antes de aceptar", audit.accept.beforeChoice),
      renderSnapshot("Después de aceptar", audit.accept.afterChoice, getMissingFlowMessage(audit.accept.status)),
      renderSnapshot("Después de recargar", audit.accept.afterReload, getMissingFlowMessage(audit.accept.status)),
    ] },
  ];

  return (
    <section className="ds-portal__cookie-audit" aria-labelledby="cookie-audit-heading">
      <h4 id="cookie-audit-heading">Cookies antes y después de elegir</h4>
      <p>Los flujos de aceptar y rechazar, y el cierre del aviso informativo cuando se detecta, usan visitas independientes y limpias. «Entendido» cierra el aviso; no registra una decisión de consentimiento. Cero cookies antes del clic no significa que tampoco aparezcan después.</p>
      <div className="ds-portal__cookie-flows">
        {flows.map(({ heading, snapshots }) => (
          <section className="ds-portal__cookie-flow" key={heading}>
            <h5>{heading}</h5>
            <div>{snapshots}</div>
          </section>
        ))}
      </div>
    </section>
  );
}

function getMissingFlowMessage(status: PrivacyCookieAudit["accept"]["status"]): string {
  if (status === "not_applicable") {
    return "No aplica: no se detectó una opción de consentimiento para realizar esta acción.";
  }
  if (status === "unknown") {
    return "Sin resultado: el auditor no pudo completar este flujo; no hay datos para saber qué ocurrió después.";
  }
  return "Sin resultado: el auditor no capturó esta etapa.";
}

function getCookieCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    analytics: "Analítica", advertising: "Publicidad", social: "Redes sociales", consent: "Consentimiento",
    heatmap: "Mapa de calor", other: "Otros servicios",
  };
  return labels[category] ?? "Servicio catalogado";
}

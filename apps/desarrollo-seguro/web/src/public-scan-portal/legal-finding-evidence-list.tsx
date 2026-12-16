import { type LegalCookieEvidence, type LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";

export function LegalFindingEvidenceList({
  ruleId,
  evidence,
}: {
  ruleId: LegalCookieFinding["ruleId"];
  evidence: LegalCookieEvidence[];
}) {
  return (
    <ul className="ds-portal__legal-finding-evidence">
      {evidence.map((item, index) => (
        <li key={ruleId + "-" + index}>
          Cookie {item.cookieName} en {item.cookieDomain}; {item.provider}, finalidad {item.purpose};
          {" "}{item.flow === "initial" ? "antes de elegir" : item.flow === "information_notice"
            ? item.phase === "after_choice" ? "después de cerrar el aviso con «Entendido»" : "después de recargar tras cerrar el aviso"
            : item.phase === "after_choice" ? "después de rechazar" : "después de recargar el rechazo"}
          {" "}({item.capturedAtMs} ms).
          {item.auditBlockedRequestHosts?.length ? (
            <> Solicitud observada {item.corroborationPhase === "before_choice" ? "antes de elegir" : "en esta fase"} a {item.auditBlockedRequestHosts.join(", ")} bloqueada por el auditor antes de transmitirse.</>
          ) : null}
          {item.corroborationPhase === "before_choice" && !item.auditBlockedRequestHosts?.length ? (
            <> Atribución del proveedor corroborada por una solicitud de la misma cookie antes de elegir.</>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

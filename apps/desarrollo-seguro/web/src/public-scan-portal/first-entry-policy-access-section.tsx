import { ExternalLink } from "../safe-url/safe-external-link.js";
import { type FirstEntryPolicyAccess } from "@desarrolloseguro/core/first-entry-policy-access";

export function FirstEntryPolicyAccessSection({ access }: { access: FirstEntryPolicyAccess }) {
  const statusLabel = access.status === "pass" ? "Enlace comprobado"
    : access.status === "fail" ? "Comprobación incumplida"
      : "No se pudo comprobar";
  const summary = access.reasonCode === "consent_component_link_accessible"
    ? "El aviso de consentimiento contiene un enlace visible y accesible a documentación legal."
    : access.reasonCode === "information_notice_link_accessible_without_consent"
      ? "El aviso informativo de primera entrada contiene un enlace visible y accesible a la política. No se solicitó consentimiento y no se detectaron cookies de terceros."
    : access.reasonCode === "consent_link_missing"
      ? "El aviso de consentimiento no contiene un enlace visible a documentación legal. Un enlace que solo aparece en el footer no satisface esta comprobación."
      : access.reasonCode === "consent_link_unavailable"
        ? "El enlace legal visible no permitió abrir un documento accesible."
        : access.reasonCode === "footer_link_accessible_without_consent"
          ? "No se solicitó consentimiento ni se detectaron cookies de terceros en la entrada inicial; el enlace del footer permitió abrir la documentación."
          : access.reasonCode === "footer_insufficient_with_third_party_cookies"
            ? "Se detectó una cookie de un dominio de terceros en la entrada inicial. Un enlace que solo aparece en el footer no satisface esta comprobación."
            : access.reasonCode === "information_notice_insufficient_with_third_party_cookies"
              ? "Se detectó una cookie de un dominio de terceros en la entrada inicial. El enlace del aviso informativo no sustituye el consentimiento requerido."
            : access.reasonCode === "policy_link_missing"
              ? "No se encontró un enlace visible a documentación legal pertinente en el lugar requerido."
              : "La evidencia del navegador está incompleta; no se califica como cumplimiento ni como incumplimiento.";
  const locationLabel = access.linkLocation === "consent_component" ? "aviso de consentimiento"
    : access.linkLocation === "information_notice" ? "aviso informativo de primera entrada"
    : access.linkLocation === "footer" ? "footer"
      : access.linkLocation === "none" ? "ningún lugar requerido" : "ubicación no determinada";
  const linkUrl = access.link ? `https://${access.link.hostname}${access.link.path}` : null;
  return (
    <section className="ds-portal__first-entry-policy-access" data-status={access.status} aria-labelledby="first-entry-policy-access-heading">
      <div className="ds-portal__first-entry-policy-heading">
        <div>
          <p className="ds-portal__eyebrow">Entrada inicial</p>
          <h3 id="first-entry-policy-access-heading">Acceso a información legal</h3>
        </div>
        <strong>{statusLabel}</strong>
      </div>
      <p>{summary}</p>
      <dl>
        <div><dt>Consentimiento</dt><dd>{access.consentPromptDetected === true ? "Solicitado" : access.consentPromptDetected === false ? "No solicitado" : "No determinado"}</dd></div>
        <div><dt>Cookie de terceros</dt><dd>{access.thirdPartyCookieDetected === true ? "Detectada" : access.thirdPartyCookieDetected === false ? "No detectada en una lectura completa" : "No se pudo determinar"}</dd></div>
        <div><dt>Ubicación del enlace</dt><dd>{locationLabel}</dd></div>
        <div><dt>Acceso al documento</dt><dd>{access.documentAccess === "accessible" ? "Accesible" : access.documentAccess === "unavailable" ? "No accesible" : access.documentAccess === "not_checked" ? "No comprobado" : "No se pudo determinar"}</dd></div>
      </dl>
      {access.nonEssentialThirdPartyStorageDetected === true && (
        <p className="ds-portal__first-entry-policy-separate-finding">Se identificó almacenamiento de terceros no esencial. Se evalúa como hallazgo independiente de la ubicación del enlace legal.</p>
      )}
      {access.nonEssentialThirdPartyStorageDetected === null && (
        <p className="ds-portal__first-entry-policy-note">No se pudo atribuir todo el almacenamiento observado a una finalidad no esencial.</p>
      )}
      {linkUrl && (
        <p className="ds-portal__first-entry-policy-link">
          Enlace registrado: <ExternalLink url={linkUrl}>{access.link?.hostname}{access.link?.path}</ExternalLink>
        </p>
      )}
      {access.policyLinkVisit && (
        <details className="ds-portal__first-entry-policy-visit">
          <summary>Estado observado al abrir el enlace en un contexto nuevo</summary>
          <p>
            {access.policyLinkVisit.status === "not_applicable" ? "No había un enlace pertinente que visitar." :
              access.policyLinkVisit.status === "unknown" ? "La visita o su inventario no pudo comprobarse por completo." :
                `Documento ${access.policyLinkVisit.documentAccess === "accessible" ? "accesible" : "no accesible"}.`}
          </p>
          {access.policyLinkVisit.navigationStartedAtMs !== null && (
            <p>Inicio de navegación: {access.policyLinkVisit.navigationStartedAtMs} ms desde el inicio de esta fase.</p>
          )}
          {(["beforeNavigation", "afterNavigation"] as const).map((phase) => {
            const snapshot = access.policyLinkVisit?.[phase];
            if (!snapshot) return null;
            return (
              <div key={phase}>
                <h4>{phase === "beforeNavigation" ? "Antes de abrir el documento" : "Después de abrir el documento"} · {snapshot.capturedAtMs} ms</h4>
                <p>Lectura de cookies: {snapshot.cookieReadComplete ? "completa" : "incompleta"}; almacenamiento: {snapshot.storageReadComplete ? "completa" : "incompleta"}.</p>
                <ul>
                  {snapshot.cookies.map((cookie, index) => (
                    <li key={`${phase}-cookie-${index}`}>
                      Cookie {cookie.name} · {cookie.domain} · {cookie.secure ? "Secure" : "sin Secure"} · {cookie.httpOnly ? "HttpOnly" : "accesible desde JavaScript"} · SameSite={cookie.sameSite} · {cookie.expiresAtUnixSeconds === null ? "cookie de sesión" : `expira ${new Date(cookie.expiresAtUnixSeconds * 1000).toISOString().slice(0, 10)}`}
                    </li>
                  ))}
                  {snapshot.storageKeys.map((entry, index) => (
                    <li key={`${phase}-storage-${index}`}>
                      Almacenamiento {entry.kind} · {entry.name} · {entry.domain}
                    </li>
                  ))}
                  {snapshot.cookies.length === 0 && snapshot.storageKeys.length === 0 && (
                    <li>No se observaron nombres de cookies ni claves de almacenamiento en esta instantánea.</li>
                  )}
                </ul>
              </div>
            );
          })}
        </details>
      )}
    </section>
  );
}

import type { PublicPolicyTransparencyAssessment } from "./public-scan-contract.js";

export function getPublicPolicyTransparencySummary(
  assessment: PublicPolicyTransparencyAssessment,
): string {
  switch (assessment.reasonCode) {
    case "disclosure_found":
      return "La información pública del sitio identifica servicios externos y explica para qué se usan.";
    case "policy_link_missing":
      return "No encontramos información pública que explique qué servicios externos usa el sitio. Por eso no se puede saber qué entidades pueden recibir datos.";
    case "policy_content_missing":
      return "El sitio enlaza información sobre sus servicios, pero su contenido no se pudo consultar.";
    case "policy_page_unavailable":
      return "La información pública enlazada no estaba disponible. Así, las personas no pueden revisar qué servicios se usan.";
    case "service_purpose_missing":
      return "La información pública no explica con claridad qué servicios externos se usan ni para qué.";
    case "access_denied":
      return "No fue posible consultar la información pública sobre los servicios externos.";
    case "auditor_error":
      return "La comprobación terminó sin resultado por un error técnico del auditor.";
    case "budget_exhausted":
      return "La comprobación terminó incompleta al alcanzar el límite del auditor.";
  }
}

export function PublicPolicyTransparencySection({
  assessment,
}: {
  assessment: PublicPolicyTransparencyAssessment;
}) {
  return (
    <section className="ds-portal__public-policy" aria-labelledby="public-policy-transparency-heading">
      <h3 id="public-policy-transparency-heading">Servicios externos detectados</h3>
      <p>{getPublicPolicyTransparencySummary(assessment)}</p>
      <p className="ds-portal__public-policy-note">
        Esta parte compara los servicios visibles desde fuera con los que el sitio explica en su información pública. Las declaraciones de cada proveedor se enlazan como fuente.
      </p>
    </section>
  );
}

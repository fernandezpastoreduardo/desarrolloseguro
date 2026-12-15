import { publicAuditV2AdmissionApi } from "./public-audit-v2-admission-api.js";
import { PublicAuditV2JobList } from "./public-audit-v2-job-list.js";
import { PublicAuditV2RequestForm } from "./public-audit-v2-request-form.js";
import { usePublicAuditV2Jobs, type PublicAuditV2JobsApi, type PublicAuditV2JobsOptions } from "./use-public-audit-v2-jobs.js";
import "./public-audit-v2-admission.scss";

export type PublicAuditV2AdmissionSectionProps = {
  api?: PublicAuditV2JobsApi;
  options?: PublicAuditV2JobsOptions;
};

export function PublicAuditV2AdmissionSection({ api = publicAuditV2AdmissionApi, options }: PublicAuditV2AdmissionSectionProps) {
  const { jobs, submit, resume } = usePublicAuditV2Jobs(api, options);
  return (
    <section aria-labelledby="ds-audit-v2-admission-heading" className="ds-audit-v2-admission">
      <h2 id="ds-audit-v2-admission-heading">Solicitar análisis</h2>
      <p>Pide la observación de un dominio y sigue su estado aquí. Cuando termine, el informe se publica en el historial del dominio.</p>
      <PublicAuditV2RequestForm onSubmit={submit} />
      <PublicAuditV2JobList jobs={jobs} onResume={resume} />
    </section>
  );
}

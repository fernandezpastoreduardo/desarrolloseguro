import type { PublicReport } from "./public-scan-contract.js";
import { formatPublicDate } from "./public-date-format.js";

export type ReportCertificationStatusProps = {
  certification: PublicReport["certification"];
  visible: boolean;
};

export function ReportCertificationStatus({
  certification,
  visible,
}: ReportCertificationStatusProps) {
  if (!certification || !visible) return null;
  const labels = {
    pending: "En revisión",
    active: "Certificación beta activa",
    suspended: "Certificación suspendida",
  } as const;
  const explanations = {
    pending: "Todavía no hay evidencia suficiente para emitir el sello.",
    active: "El último informe elegible mantiene el sello verificable.",
    suspended: "El sello permanece oculto hasta obtener una evaluación elegible.",
  } as const;
  return (
    <section className="ds-portal__certification" data-state={certification.state} aria-labelledby="certification-heading">
      <p className="ds-portal__eyebrow">Certificación beta · {certification.policyVersion}</p>
      <h3 id="certification-heading">{labels[certification.state]}</h3>
      <p>{explanations[certification.state]}</p>
      <p className="ds-portal__certification-meta">
        Última evaluación: {formatPublicDate(certification.lastCheckedAt)}
        {certification.score === null ? " · puntuación pendiente" : ` · ${certification.score}/100`}
      </p>
    </section>
  );
}

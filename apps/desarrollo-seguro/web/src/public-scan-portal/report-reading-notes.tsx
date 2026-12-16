import type { DomainState, PublicReport, PublicReportHistoryEntry } from "./public-scan-contract.js";
import { formatPublicDate } from "./public-date-format.js";
import { getHistoryVerdictLabel, PublicReportHistorySection } from "./public-report-history-section.js";

type ReportReadingNotesProps = {
  report: PublicReport;
  state: DomainState | "historical";
  history?: PublicReportHistoryEntry[];
};

export function ReportReadingNotes({ report, state, history = [] }: ReportReadingNotesProps) {
  const isCurrent = state === "fresh";

  return (
    <>
      <div className="ds-portal__verdict" data-verdict={report.verdict}>
        <span>{isCurrent ? "Vigente" : "Histórico"}</span>
        <strong>
          {getHistoryVerdictLabel(report.verdict)}
        </strong>
      </div>
      <dl className="ds-portal__metadata">
        <div>
          <dt>Última observación</dt>
          <dd>{formatPublicDate(report.completedAt)}</dd>
        </div>
        <div>
          <dt>Válido hasta</dt>
          <dd>{formatPublicDate(report.expiresAt)}</dd>
        </div>
        <div>
          <dt>Fuente</dt>
          <dd>Origen indicado en el registro</dd>
        </div>
        <div>
          <dt>Perfil</dt>
          <dd>{report.profileVersion}</dd>
        </div>
      </dl>
      <PublicReportHistorySection history={history} currentReportId={report.id} />
      <h3>Alcance observado</h3>
      <ul className="ds-portal__scope">
        {report.scope.map((scopeItem) => (
          <li key={scopeItem}>{scopeItem}</li>
        ))}
      </ul>
      <p className="ds-portal__disclaimer">
        Un resultado vigente describe solo las rutas y señales incluidas en este
        informe. No acredita la seguridad completa del sitio.
      </p>
      <section className="ds-portal__report-method" aria-labelledby="report-method-heading">
        <p className="ds-portal__eyebrow">Notas de lectura</p>
        <h3 id="report-method-heading">Cómo se calcula esta nota</h3>
        <p className="ds-portal__score-method">
          La nota global combina por igual Legalidad y Privacidad cuando ambas tienen cobertura suficiente. Si Privacidad falta o no pudo completarse, muestra provisionalmente la nota disponible de Legalidad y permanece en revisión; si Legalidad tampoco tiene nota, no se inventa una cifra. Las categorías describen aspectos distintos que pueden afectar a las personas; no son una opinión moral. Legalidad valora lo que el sitio explica sobre sus prácticas y los indicios públicos observados. Si falta información que debería ser pública, se señala como falta de transparencia. Si falla una comprobación técnica del auditor, el resultado queda en revisión. Una nota alta no garantiza que nunca vaya a ocurrir un problema.
        </p>
        <p>{report.ethicsAssessment.interpretation}</p>
      </section>
    </>
  );
}

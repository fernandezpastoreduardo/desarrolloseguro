import type { ScanFailureDiagnostic } from "@desarrolloseguro/core/scan-failure-diagnostic";
import { formatEvidenceValue } from "./report-evidence-format.js";

const CHECK_STATUS_LABELS: Record<string, string> = {
  pass: "Superada",
  fail: "No superada",
  unknown: "Sin resultado",
  not_applicable: "No aplicable",
};

export function ScanFailureDiagnostics({
  diagnostic,
}: {
  diagnostic: ScanFailureDiagnostic | null | undefined;
}) {
  if (!diagnostic) return null;

  return (
    <section className="ds-portal__failure-diagnostics" aria-label="Diagnóstico técnico del análisis">
      <h3>Diagnóstico técnico</h3>
      <dl className="ds-portal__evidence">
        <div>
          <dt>Etapa</dt>
          <dd><code>{diagnostic.stage}</code></dd>
        </div>
        <div>
          <dt>Código</dt>
          <dd><code>{diagnostic.code}</code></dd>
        </div>
        {diagnostic.checkFailure && (
          <>
            <div>
              <dt>Comprobación</dt>
              <dd><code>{diagnostic.checkFailure.controlId}</code></dd>
            </div>
            <div>
              <dt>Resultado de la comprobación</dt>
              <dd>{CHECK_STATUS_LABELS[diagnostic.checkFailure.status]}</dd>
            </div>
            <div>
              <dt>Código de error de sonda</dt>
              <dd><code>{formatEvidenceValue(diagnostic.checkFailure.probeErrorCode, "probeErrorCode")}</code></dd>
            </div>
          </>
        )}
        {diagnostic.probeFailures?.map(({ operation, code }) => (
          <div key={operation}>
            <dt>Sonda: {operation}</dt>
            <dd><code>{formatEvidenceValue(code, "probeErrorCode")}</code></dd>
          </div>
        ))}
      </dl>
      <p>Estos códigos describen la comprobación del auditor; no son evidencia de una conducta del dominio.</p>
    </section>
  );
}

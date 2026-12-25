import "./analysis-request-notice.scss";

export const ANALYSIS_CONDITIONS_HREF = "/desarrollo-seguro/condiciones-de-uso.html";

/** Frase junto al botón que pide un análisis. El `id` describe al botón; el enlace queda fuera de la descripción. */
export function AnalysisRequestNotice({ action, id }: { action: string; id: string }) {
  return (
    <p className="ds-analysis-notice">
      <span id={id}>Al pulsar «{action}», visitaremos la web como lo haría cualquier persona y prepararemos un informe.</span>
      {" "}
      <a href={ANALYSIS_CONDITIONS_HREF}>Condiciones de uso</a>
    </p>
  );
}

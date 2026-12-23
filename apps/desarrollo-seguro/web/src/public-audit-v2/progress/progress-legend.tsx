const LEGEND: ReadonlyArray<readonly [string, string]> = [
  ["Superado", "el paso terminó; su resultado se verá en el informe."],
  ["En curso", "se está haciendo ahora."],
  ["Incompleto", "se comprobó una parte."],
  ["No disponible", "la web no lo permitió."],
  ["No se completó", "el paso se interrumpió."],
  ["Pendiente", "todavía no ha empezado."],
];

export function ProgressLegend() {
  return (
    <div className="ds-progress-legend">
      <p aria-label="Qué significa cada estado">
        {LEGEND.map(([label, meaning]) => <span key={label}><b>{label}:</b> {meaning}</span>)}
      </p>
      <p>No mostramos resultados hasta que el informe esté listo, ni porcentajes ni tiempos estimados: no hay base para calcularlos.</p>
    </div>
  );
}

import type { ProgressStep } from "./progress-presenter.js";

const LEGEND: ReadonlyArray<readonly [string, string]> = [
  ["Superado", "el paso terminó; su resultado se verá en el informe."],
  ["En curso", "se está haciendo ahora."],
  ["Incompleto", "se comprobó una parte."],
  ["No disponible", "la web no lo permitió."],
  ["No se completó", "el paso se interrumpió."],
  ["Pendiente", "todavía no ha empezado."],
];
const UNKNOWN: readonly [string, string] = ["Sin información", "el trabajo no indica en qué paso se detuvo."];

export function ProgressLegend({ steps }: { steps: readonly ProgressStep[] }) {
  const items = steps.some((step) => step.status === "unknown") ? [...LEGEND, UNKNOWN] : LEGEND;
  return (
    <div className="ds-progress-legend">
      <p aria-label="Qué significa cada estado">
        {items.map(([label, meaning]) => <span key={label}><b>{label}:</b> {meaning}</span>)}
      </p>
      <p>No mostramos resultados hasta que el informe esté listo, ni porcentajes ni tiempos estimados: no hay base para calcularlos.</p>
    </div>
  );
}

export type ScanProgressPhase = "submitting" | "queued" | "running";

const PHASE_DESCRIPTIONS: Record<ScanProgressPhase, string> = {
  submitting: "Estamos registrando la solicitud. Puede tardar unos segundos.",
  queued: "La solicitud está en cola y empezará cuando haya un turno disponible.",
  running: "Estamos comprobando esta dirección. El tiempo depende de las pruebas necesarias.",
};

export function ScanProgress({ phase }: { phase: ScanProgressPhase }) {
  const description = PHASE_DESCRIPTIONS[phase];

  return (
    <div
      className="ds-portal__scan-progress"
      role="progressbar"
      aria-label="Progreso del análisis"
      aria-valuetext={description}
      aria-busy="true"
      data-phase={phase}
    >
      <span className="ds-portal__spinner" aria-hidden="true" />
      <span className="ds-portal__scan-progress-label">{description}</span>
      {(phase === "queued" || phase === "running") && (
        <span className="ds-portal__scan-progress-track" aria-hidden="true">
          <span className="ds-portal__scan-progress-indicator" />
        </span>
      )}
    </div>
  );
}

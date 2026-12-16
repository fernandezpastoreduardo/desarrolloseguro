import type { PublicAuditAspect, PublicAuditProgress } from "@desarrolloseguro/core/public-audit-progress";

const ASPECT_LABELS: Array<[PublicAuditAspect, string]> = [
  ["ethics", "Legalidad"],
  ["privacy", "Privacidad"],
  ["security", "Seguridad"],
  ["performance", "Rendimiento"],
];

export function AspectProgress({ progress }: { progress?: PublicAuditProgress }) {
  return (
    <ul className="ds-portal__aspect-progress-list" aria-label="Progreso de las comprobaciones">
      {ASPECT_LABELS.map(([aspect, label]) => {
        const state = progress?.aspects[aspect] ?? "pending";
        return (
          <li key={aspect} data-state={state} aria-busy={state !== "complete"}>
            {state !== "complete" && <span className="ds-portal__spinner" aria-hidden="true" />}
            <span>{label}: {state === "complete" ? "comprobado" : state === "running" ? "en curso" : "pendiente"}</span>
          </li>
        );
      })}
    </ul>
  );
}

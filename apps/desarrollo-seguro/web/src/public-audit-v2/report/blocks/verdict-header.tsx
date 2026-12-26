import { ReportChip, type ReportChipTone } from "../../ui/report-chip.js";
import type { ChipIconName } from "../../ui/chip-icon.js";
import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import type { VerdictModel } from "./verdict-presenter.js";

const STATUS_VISUAL: Readonly<Record<VerdictModel["status"], { label: string; tone: ReportChipTone; icon: ChipIconName }>> = {
  complete: { label: "Completo", tone: "na", icon: "dot" },
  incomplete: { label: "Incompleto", tone: "warn", icon: "warn" },
};

const PROVISIONAL_VISUAL = { label: "Observación completa; nota provisional", tone: "warn", icon: "warn" } as const;

/** Cabecera del informe: dominio como `h1` enfocable (la página lo enfoca al abrir el informe), destino y fecha. */
export function VerdictHeader({ model }: { model: VerdictModel }) {
  // Informe completo pero con la nota provisional: «Completo» solo contradice el distintivo «Provisional» de la nota.
  const provisional = model.status === "complete" && model.score.kind === "scored" && model.score.provisional;
  const status = provisional ? PROVISIONAL_VISUAL : STATUS_VISUAL[model.status];
  return (
    <div className="ds-verdict__head">
      <div>
        <p className="ds-verdict__eyebrow">{VERDICT_COPY.headerEyebrow}</p>
        <h1 className="ds-verdict__host" tabIndex={-1}>{model.hostname}</h1>
        <p className="ds-verdict__dest">
          {model.destination?.kind === "final" && <>Destino final observado: <strong>{model.destination.hostname}</strong>. Pertenece a este mismo informe. · </>}
          {model.destination?.kind === "unknown" && <>No se pudo determinar el destino final de forma suficiente. · </>}
          Observado {model.observedAt} UTC
        </p>
      </div>
      <div className="ds-verdict__status">
        <ReportChip tone={status.tone} icon={status.icon}>{status.label}</ReportChip>
      </div>
    </div>
  );
}

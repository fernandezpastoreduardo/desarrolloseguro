import type { ReactNode } from "react";
import type { ReportLevelId } from "../copy/report-level-copy.js";
import type { ReportStateId } from "../copy/report-state-copy.js";
import { LevelBadge } from "./level-badge.js";
import { PlainExplainer } from "./plain-explainer.js";
import { StateBadge } from "./state-badge.js";
import "./report-block.scss";

type ReportBlockProps = {
  /** Id estable en kebab-case (spec §4.1); también es el id del `section`. */
  id: string;
  eyebrow?: string;
  title: string;
  /** Frase llana «Qué significa», de `copy/`. */
  meaning?: string;
  state?: ReportStateId;
  /** Con «Incumplimiento legal acreditado» el bloque adopta el tono de infracción (D7). */
  level?: ReportLevelId;
  /** Pictograma decorativo (`aria-hidden`), por ejemplo `Pictogram`. */
  pictogram?: ReactNode;
  children?: ReactNode;
  /** Pie de detalle técnico: un `TechnicalDetails`. */
  technical?: ReactNode;
};

/** Contenedor de bloque del informe: cabecera, frase «Qué significa», estado, contenido y detalle técnico. */
export function ReportBlock({ id, eyebrow, title, meaning, state, level, pictogram, children, technical }: ReportBlockProps) {
  const titleId = `${id}-title`;
  return (
    <section
      id={id}
      className="ds-report-block"
      data-level={level}
      aria-labelledby={titleId}
    >
      <header className="ds-report-block__header">
        {pictogram ?? null}
        <div className="ds-report-block__heading">
          {eyebrow ? <p className="ds-report-block__eyebrow">{eyebrow}</p> : null}
          <h2 id={titleId} className="ds-report-block__title">
            {title}
          </h2>
          {level || state ? (
            <div className="ds-report-block__badges">
              {level ? <LevelBadge level={level} /> : null}
              {state ? <StateBadge state={state} /> : null}
            </div>
          ) : null}
        </div>
      </header>
      {meaning ? <PlainExplainer text={meaning} /> : null}
      {children}
      {technical ?? null}
    </section>
  );
}

import { useContext, type ReactNode } from "react";
import { REPORT_FOLD_SUMMARY } from "../copy/report-explainer-copy.js";
import type { ReportLevelId } from "../copy/report-level-copy.js";
import type { ReportStateId } from "../copy/report-state-copy.js";
import { LevelBadge } from "./level-badge.js";
import { PlainExplainer } from "./plain-explainer.js";
import { ReportFoldContext } from "./report-fold-context.js";
import { StateBadge } from "./state-badge.js";
import "./report-block.scss";

type ReportBlockProps = {
  /** Id estable en kebab-case (spec §4.1); también es el id del `section`. */
  id: string;
  eyebrow?: string;
  /** Si es `true` y hay eyebrow, el nombre accesible de la región incluye el eyebrow además del título (bloques repetidos por fase). */
  nameIncludesEyebrow?: boolean;
  title: string;
  /** Frase llana «Qué significa», de `copy/`. */
  meaning?: string;
  state?: ReportStateId;
  /** Con «Incumplimiento legal acreditado» el bloque adopta el tono de infracción (D7). */
  level?: ReportLevelId;
  /** Pictograma decorativo (`aria-hidden`), por ejemplo `Pictogram`. */
  pictogram?: ReactNode;
  /** Contenido que no se pliega nunca (notas que deben verse aunque el bloque esté cerrado). */
  pinned?: ReactNode;
  children?: ReactNode;
  /** Pie de detalle técnico: un `TechnicalDetails`. */
  technical?: ReactNode;
};

/** Contenedor de bloque del informe: cabecera, frase «Qué significa», estado, contenido y detalle técnico. */
export function ReportBlock({ id, eyebrow, nameIncludesEyebrow, title, meaning, state, level, pictogram, pinned, children, technical }: ReportBlockProps) {
  const folded = useContext(ReportFoldContext);
  const titleId = `${id}-title`;
  const eyebrowId = `${id}-eyebrow`;
  const labelledBy = nameIncludesEyebrow && eyebrow ? `${eyebrowId} ${titleId}` : titleId;
  return (
    <section
      id={id}
      className="ds-report-block"
      data-level={level}
      aria-labelledby={labelledBy}
    >
      <div className="ds-report-block__header">
        {pictogram ?? null}
        <div className="ds-report-block__heading">
          {eyebrow ? <p id={eyebrowId} className="ds-report-block__eyebrow">{eyebrow}</p> : null}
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
      </div>
      {meaning ? <PlainExplainer text={meaning} /> : null}
      {pinned ?? null}
      {folded ? (
        <details className="ds-report-fold">
          <summary className="ds-report-fold__summary">
            {REPORT_FOLD_SUMMARY}
            <span className="ds-report-fold__name">: {nameIncludesEyebrow && eyebrow ? `${eyebrow}, ${title}` : title}</span>
          </summary>
          <div className="ds-report-fold__body">
            {children}
            {technical ?? null}
          </div>
        </details>
      ) : (
        <>
          {children}
          {technical ?? null}
        </>
      )}
    </section>
  );
}

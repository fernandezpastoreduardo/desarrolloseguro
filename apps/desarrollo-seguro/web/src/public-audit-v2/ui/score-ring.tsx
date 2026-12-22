import { useId } from "react";
import { normalizeScore, RING_CIRCUMFERENCE, RING_RADIUS, ringDashOffset } from "./score-ring-geometry.js";
import "./score-ring.scss";

export type ScoreRingSize = "xl" | "lg" | "md" | "sm";

interface ScoreRingBase {
  /** Nombre de lo que se puntúa; «Evaluación global» para la nota global (D-UI-7, dictamen #15). */
  readonly label?: string;
  readonly size?: ScoreRingSize;
}

export type ScoreRingProps =
  | (ScoreRingBase & { readonly score: number; readonly reason?: never })
  /** Sin nota: el motivo es obligatorio y siempre se ve en texto. */
  | (ScoreRingBase & { readonly score: null; readonly reason: string });

/**
 * Anillo de nota 0-100. Con nota, el SVG se anuncia como «<label>: N de 100» (nunca «%»). Sin nota, se anuncia
 * «<label>: sin nota» y el motivo queda en texto visible bajo el anillo. Una nota fuera de rango se trata como
 * «Sin nota» en vez de dibujarse como si fuera válida.
 */
export function ScoreRing(props: ScoreRingProps) {
  const { label = "Evaluación global", size = "xl" } = props;
  const gradientId = `ds-ring-${useId().replace(/:/g, "")}`;
  const score = normalizeScore(props.score);
  const reason = score === null ? (props.reason ?? "No se pudo calcular una nota.") : null;
  const ariaLabel = score === null ? `${label}: sin nota` : `${label}: ${score} de 100`;

  return (
    <div className={`ds-score-ring ds-score-ring--${size}`} data-state={score === null ? "no-score" : "scored"}>
      <svg className="ds-score-ring__svg" viewBox="0 0 84 84" role="img" aria-label={ariaLabel}>
        {score !== null ? (
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="ds-score-ring__stop ds-score-ring__stop--from" />
              <stop offset="1" className="ds-score-ring__stop ds-score-ring__stop--to" />
            </linearGradient>
          </defs>
        ) : null}
        <circle className="ds-score-ring__track" cx="42" cy="42" r={RING_RADIUS} />
        {score !== null ? (
          <>
            <circle
              className="ds-score-ring__arc"
              cx="42"
              cy="42"
              r={RING_RADIUS}
              stroke={`url(#${gradientId})`}
              strokeDasharray={RING_CIRCUMFERENCE.toFixed(2)}
              strokeDashoffset={ringDashOffset(score)}
            />
            <text className="ds-score-ring__number" x="42" y="45">{score}</text>
            <text className="ds-score-ring__unit" x="42" y="57">de 100</text>
          </>
        ) : (
          <text className="ds-score-ring__number" x="42" y="47">—</text>
        )}
      </svg>
      {reason !== null ? (
        <p className="ds-score-ring__reason">
          <strong>Sin nota</strong>
          <span>{reason}</span>
        </p>
      ) : null}
    </div>
  );
}

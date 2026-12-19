import { PICTOGRAM_SHAPES, type PictogramName } from "./pictogram-shapes.js";
import "./pictogram.scss";

export type PictogramTone = "accent" | "bad";

export interface PictogramProps {
  readonly name: PictogramName;
  /** `bad` solo para una conducta acreditada como infracción; el resto va en acento. */
  readonly tone?: PictogramTone;
  readonly className?: string;
}

/**
 * Pictograma decorativo en línea (112x72, trazo 2). Siempre `aria-hidden`: el significado lo da el texto visible que lo
 * acompaña, nunca el dibujo.
 */
export function Pictogram({ name, tone = "accent", className }: PictogramProps) {
  const classes = ["ds-pictogram", `ds-pictogram--${tone}`, className].filter(Boolean).join(" ");
  return (
    <svg className={classes} data-pictogram={name} viewBox="0 0 112 72" width="112" height="72" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {PICTOGRAM_SHAPES[name]}
      </g>
    </svg>
  );
}

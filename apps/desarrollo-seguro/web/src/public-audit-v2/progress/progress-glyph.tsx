import type { ReactNode } from "react";
import "./progress-glyph-motion.scss";

export type ProgressGlyphName =
  | "globe" | "window" | "wave" | "cookie" | "gauge" | "eye" | "doc"
  | "check" | "clock" | "warn" | "x" | "dash";

// Iconos de 24x24 de la lámina aprobada (vista-informe-v2-v1). Decorativos: el texto visible da el significado.
const SHAPES: Readonly<Record<ProgressGlyphName, { strokeWidth: number; shape: ReactNode }>> = {
  globe: { strokeWidth: 2, shape: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><g className="a-globe-mer"><path d="M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></g></> },
  window: { strokeWidth: 2, shape: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18" /><g className="a-win-dots"><path d="M7 6.5h.01M10 6.5h.01" /></g><g className="a-win-page"><path d="M7 13h10M7 16.5h6" /></g></> },
  wave: { strokeWidth: 2, shape: <path className="a-wave" d="M3 12h3l2-6 4 12 3-8 2 2h4" /> },
  cookie: { strokeWidth: 2, shape: <><path className="a-cookie-body" d="M21 12a9 9 0 1 1-9-9 4 4 0 0 0 5 5 4 4 0 0 0 4 4Z" /><path className="a-cookie-c1" d="M8.5 9.5h.01" /><path className="a-cookie-c2" d="M9 15h.01" /><path className="a-cookie-c3" d="M14.5 14.5h.01" /></> },
  gauge: { strokeWidth: 2, shape: <><path d="M4 18a9 9 0 1 1 16 0" /><path className="a-gauge-needle" d="M12 14v-6.5" /><circle cx="12" cy="14" r="1" fill="currentColor" /></> },
  eye: { strokeWidth: 2, shape: <><path className="a-eye-lid" d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle className="a-eye-pupil" cx="12" cy="12" r="3" /></> },
  doc: { strokeWidth: 2, shape: <><path d="M6 3h9l4 4v14H6Z" /><path d="M14 3v5h5" /><path className="a-doc-l1" d="M9 13h6" /><path className="a-doc-l2" d="M9 17h6" /></> },
  check: { strokeWidth: 2.4, shape: <path d="M5 12.5l4.5 4.5L19 7.5" /> },
  clock: { strokeWidth: 2, shape: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
  warn: { strokeWidth: 2, shape: <><path d="M12 3 2.5 20h19Z" /><path d="M12 10v5M12 17.5h.01" /></> },
  x: { strokeWidth: 2.4, shape: <path d="M6 6l12 12M18 6 6 18" /> },
  dash: { strokeWidth: 2, shape: <circle cx="12" cy="12" r="8" strokeDasharray="3 3" /> },
};

/** `animated` activa el movimiento propio del dibujo (solo la fase en curso); el CSS lo anula con prefers-reduced-motion. */
export function ProgressGlyph({ name, className, animated = false }: { name: ProgressGlyphName; className?: string; animated?: boolean }) {
  const { strokeWidth, shape } = SHAPES[name];
  return (
    <svg className={[className, animated ? "is-animated" : null].filter(Boolean).join(" ") || undefined} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">{shape}</g>
    </svg>
  );
}

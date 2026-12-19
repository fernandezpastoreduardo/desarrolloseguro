import type { ReactElement } from "react";
import type { BrowserStateCategory } from "./public-audit-report-browser-state-presenter.js";

/**
 * Icono sencillo por categoría de proveedor. Es decorativo: la categoría se nombra siempre en texto visible junto
 * al icono, por lo que se oculta a lectores de pantalla para no repetir la misma información.
 */
export function BrowserStateCategoryIcon({ category }: { category: BrowserStateCategory }) {
  return (
    <svg
      className="ds-browser-state__icon"
      data-category={category}
      viewBox="0 0 48 48"
      width="48"
      height="48"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="1" width="46" height="46" rx="12" className="ds-browser-state__icon-tile" />
      {ICON_SHAPES[category]}
    </svg>
  );
}

const ICON_SHAPES: Record<BrowserStateCategory, ReactElement> = {
  analytics: (
    <g className="ds-browser-state__icon-shape">
      <rect x="12" y="24" width="6" height="12" rx="1" />
      <rect x="21" y="16" width="6" height="20" rx="1" />
      <rect x="30" y="10" width="6" height="26" rx="1" />
    </g>
  ),
  advertising: (
    <g className="ds-browser-state__icon-shape">
      <circle cx="24" cy="24" r="13" fill="none" strokeWidth="3" />
      <circle cx="24" cy="24" r="6" fill="none" strokeWidth="3" />
      <circle cx="24" cy="24" r="2" />
    </g>
  ),
  heatmap: (
    <g className="ds-browser-state__icon-shape">
      <rect x="11" y="11" width="11" height="11" rx="2" opacity="0.4" />
      <rect x="26" y="11" width="11" height="11" rx="2" />
      <rect x="11" y="26" width="11" height="11" rx="2" />
      <rect x="26" y="26" width="11" height="11" rx="2" opacity="0.7" />
    </g>
  ),
  social: (
    <g className="ds-browser-state__icon-shape">
      <line x1="16" y1="18" x2="32" y2="14" strokeWidth="2.5" />
      <line x1="16" y1="18" x2="30" y2="32" strokeWidth="2.5" />
      <line x1="32" y1="14" x2="30" y2="32" strokeWidth="2.5" />
      <circle cx="16" cy="18" r="4.5" />
      <circle cx="32" cy="14" r="4.5" />
      <circle cx="30" cy="32" r="4.5" />
    </g>
  ),
  unclassified_tracker: (
    <g className="ds-browser-state__icon-shape">
      <circle cx="24" cy="24" r="9" fill="none" strokeWidth="3" strokeDasharray="4 4" />
    </g>
  ),
};

import type { ReactElement } from "react";
import type { PublicAuditAccessibilityCheckCodeV1, PublicAuditAccessibilityProfileV1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";

type IconKey = PublicAuditAccessibilityCheckCodeV1 | PublicAuditAccessibilityProfileV1;

// Iconos de la lámina F2 (viewBox 24, trazo 2). Decorativos: el nombre siempre va en texto.
const SHAPES: Readonly<Record<IconKey, ReactElement>> = {
  mobile: (<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>),
  desktop: (<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M9 20h6M12 16v4" /></>),
  language_not_declared: (<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>),
  page_title_missing: (<><path d="M6 3h9l4 4v14H6Z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>),
  image_text_alternative_missing: (<><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M4 18l5-5 4 4 3-3 4 4" /></>),
  form_field_name_missing: (<><rect x="3" y="7" width="18" height="10" rx="3" /><path d="M7 10.5v3" /></>),
  link_or_button_name_missing: (<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>),
  viewport_zoom_restricted: (<><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21M10.5 8v5M8 10.5h5" /></>),
};

/** Icono decorativo (24 px) de una comprobación o de un perfil de prueba. */
export function AccessibilityIcon({ name, className }: { name: IconKey; className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {SHAPES[name]}
    </svg>
  );
}

import type { ReactNode } from "react";
import "./report-link-button.scss";

type ReportLinkButtonProps = {
  onClick: () => void;
  children: ReactNode;
};

/**
 * Acción dentro de la página con aspecto de enlace de texto. Es un botón (no un ancla): no cambia la URL ni el historial.
 * La flecha final es decorativa.
 */
export function ReportLinkButton({ onClick, children }: ReportLinkButtonProps) {
  return (
    <button type="button" className="ds-link-button" onClick={onClick}>
      <span>{children}</span>
      <span className="ds-link-button__arrow" aria-hidden="true">↓</span>
    </button>
  );
}

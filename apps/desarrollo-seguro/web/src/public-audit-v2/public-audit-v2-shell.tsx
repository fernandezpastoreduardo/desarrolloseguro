import type { ReactNode } from "react";
import { PublicNavigation } from "../public-navigation/public-navigation.js";

export function PublicAuditV2Shell({ children }: { children: ReactNode }) {
  return (
    <div className="ds-audit-v2-shell">
      <header className="ds-audit-v2-shell__header">
        <a className="ds-audit-v2-shell__brand" href="/desarrollo-seguro/" aria-label="Desarrollo Seguro, volver a presentación">
          <img src="/app/assets/desarrollo-seguro-logo-v1.svg" alt="DesarrolloSeguro.org" />
        </a>
        <PublicNavigation className="ds-audit-v2-shell__nav" />
        <a className="ds-audit-v2-shell__portal-link" href="/app/">Portal actual</a>
      </header>
      {children}
      <PublicNavigation.Footer className="ds-audit-v2-shell__footer" />
    </div>
  );
}

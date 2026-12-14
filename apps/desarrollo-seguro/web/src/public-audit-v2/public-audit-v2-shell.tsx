import { useState, type ReactNode } from "react";
import { PublicSiteFooter, PublicSiteHeader } from "../public-navigation/public-navigation.js";

export function PublicAuditV2Shell({ children }: { children: ReactNode }) {
  const [darkTheme, setDarkTheme] = useState(false);
  return (
    <div className="ds-audit-v2-shell" data-theme={darkTheme ? "dark" : "light"}>
      <PublicSiteHeader
        darkTheme={darkTheme}
        onToggleTheme={() => setDarkTheme((current) => !current)}
      />
      {children}
      <PublicSiteFooter />
    </div>
  );
}

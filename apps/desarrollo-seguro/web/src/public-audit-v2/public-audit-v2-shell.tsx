import type { ReactNode } from "react";
import { PublicSiteFooter, PublicSiteHeader } from "../public-navigation/public-navigation.js";
import { useThemePreference } from "../theme-preference/use-theme-preference.js";

export function PublicAuditV2Shell({ children }: { children: ReactNode }) {
  const { darkTheme, toggleTheme } = useThemePreference();
  return (
    <div className="ds-audit-v2-shell">
      <PublicSiteHeader darkTheme={darkTheme} onToggleTheme={toggleTheme} />
      {children}
      <PublicSiteFooter />
    </div>
  );
}

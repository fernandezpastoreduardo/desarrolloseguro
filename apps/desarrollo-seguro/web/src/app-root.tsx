import { PublicAuditV2Page } from "./public-audit-v2/public-audit-v2-page.js";
import { PublicScanPortal } from "./public-scan-portal/public-scan-portal.js";
import { Meadow } from "./meadow/meadow.js";

export function isPublicAuditV2Path(pathname: string): boolean {
  return pathname === "/app/v2" || pathname.startsWith("/app/v2/");
}

export function DevelopmentSecurityApp() {
  const pathname = typeof window === "undefined" ? "/app/" : window.location.pathname;
  return (
    <>
      {isPublicAuditV2Path(pathname) ? <PublicAuditV2Page /> : <PublicScanPortal />}
      <Meadow />
    </>
  );
}

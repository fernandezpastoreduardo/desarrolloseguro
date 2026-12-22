import { lazy, Suspense } from "react";
import { PublicAuditV2Page } from "./public-audit-v2/public-audit-v2-page.js";
import { Meadow } from "./meadow/meadow.js";

// V1 va en su propio paquete: las vistas V2 no lo descargan al arrancar. El guion de arranque (src/spa-boot)
// lo pide en paralelo con el de entrada en /app/, así que V1 no espera una descarga en serie.
const PublicScanPortal = lazy(async () => ({ default: (await import("./public-scan-portal/public-scan-portal.js")).PublicScanPortal }));

export function isPublicAuditV2Path(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return normalized === "/app/v2" || normalized.startsWith("/app/v2/");
}

export function DevelopmentSecurityApp() {
  const pathname = typeof window === "undefined" ? "/app/" : window.location.pathname;
  return (
    <>
      {isPublicAuditV2Path(pathname) ? <PublicAuditV2Page /> : <Suspense fallback={null}><PublicScanPortal /></Suspense>}
      <Meadow />
    </>
  );
}

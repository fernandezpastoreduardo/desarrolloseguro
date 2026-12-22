import type { ReactElement } from "react";
import type { PublicAuditPerformanceProfileV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";

const SHAPES: Readonly<Record<PublicAuditPerformanceProfileV1, ReactElement>> = {
  mobile: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
};

/** Icono decorativo de un perfil de prueba: el nombre del perfil siempre va en texto. */
export function PerformanceProfileIcon({ profile }: { profile: PublicAuditPerformanceProfileV1 }) {
  return (
    <svg
      className="ds-performance__icon"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[profile]}
    </svg>
  );
}

import type { ReactElement } from "react";

/**
 * Dibujos de los pictogramas (lámina UI-0, viewBox 112x72, trazo 2). Solo geometría: el color, el tamaño y el
 * trazo los pone `Pictogram` y su hoja de estilos.
 */
export const PICTOGRAM_SHAPES = {
  request: (
    <>
      <rect x="10" y="8" width="70" height="52" rx="8" />
      <path d="M10 22h70M20 15h.01M27 15h.01" />
      <rect x="20" y="30" width="38" height="8" rx="4" />
      <path d="M58 34h12" />
      <path d="M76 40l22 8-9 3-3 9z" fill="currentColor" fillOpacity=".15" />
    </>
  ),
  lens: (
    <>
      <rect x="8" y="8" width="64" height="48" rx="8" />
      <path d="M8 21h64" />
      <circle cx="76" cy="38" r="16" fill="currentColor" fillOpacity=".08" />
      <path d="M88 50l14 14" />
      <path d="M68 38h16M76 30v16" opacity=".5" />
    </>
  ),
  report: (
    <>
      <path d="M26 6h40l14 14v46H26Z" />
      <path d="M66 6v14h14" />
      <path d="M36 34h34M36 44h34M36 54h22" />
      <circle cx="90" cy="48" r="14" fill="currentColor" fillOpacity=".08" />
      <path d="M84 48l4 4 8-9" />
    </>
  ),
  globe: (
    <>
      <circle cx="40" cy="36" r="26" />
      <path d="M14 36h52M40 10c11 9 11 43 0 52M40 10C29 19 29 53 40 62" />
      <path d="M70 36h26M88 28l8 8-8 8" />
    </>
  ),
  wire: (
    <>
      <rect x="8" y="26" width="26" height="20" rx="5" />
      <circle cx="84" cy="14" r="8" />
      <circle cx="90" cy="36" r="8" />
      <circle cx="84" cy="58" r="8" />
      <path d="M34 32 76 16M34 36h48M34 40l42 18" strokeDasharray="5 4" />
    </>
  ),
  cookie: (
    <>
      <path d="M64 36a24 24 0 1 1-24-24 11 11 0 0 0 13 13 11 11 0 0 0 11 11Z" />
      <path d="M30 28h.01M34 46h.01M48 44h.01" />
      <rect x="72" y="14" width="30" height="14" rx="7" />
      <rect x="72" y="42" width="30" height="14" rx="7" fill="currentColor" fillOpacity=".12" />
    </>
  ),
  gauge: (
    <>
      <path d="M20 58a36 36 0 1 1 72 0" />
      <path d="M56 58l20-24" />
      <circle cx="56" cy="58" r="4" fill="currentColor" />
      <path d="M26 44l5 3M40 26l3 5M72 26l-3 5M86 44l-5 3" opacity=".6" />
    </>
  ),
  think: (
    <>
      <rect x="14" y="10" width="84" height="48" rx="8" />
      <path d="M28 28h30M28 38h22M28 48h40" />
      <path d="M78 30l4 8 8 4-8 4-4 8-4-8-8-4 8-4Z" fill="currentColor" fillOpacity=".14" />
    </>
  ),
  assemble: (
    <>
      <rect x="10" y="14" width="30" height="22" rx="5" />
      <rect x="46" y="14" width="30" height="22" rx="5" fill="currentColor" fillOpacity=".12" />
      <rect x="82" y="14" width="20" height="22" rx="5" />
      <rect x="10" y="42" width="52" height="18" rx="5" />
      <rect x="68" y="42" width="34" height="18" rx="5" strokeDasharray="4 3" />
    </>
  ),
  empty: (
    <>
      <path d="M10 22h30l6 8h56v30H10Z" />
      <path d="M40 46h32" strokeDasharray="4 4" />
    </>
  ),
  error: (
    <>
      <path d="M44 28 32 40a10 10 0 0 0 14 14l8-8M68 44l12-12a10 10 0 0 0-14-14l-8 8" />
      <path d="M46 20l-3-8M68 52l3 8M80 40h10M22 32h-10" />
    </>
  ),
  shield: (
    <>
      <path d="M56 6 82 16v18c0 15-11 26-26 32C41 60 30 49 30 34V16Z" fill="currentColor" fillOpacity=".08" />
      <path d="M46 34l8 8 14-16" />
    </>
  ),
  checks: (
    <>
      <rect x="8" y="6" width="68" height="58" rx="8" />
      <path d="M8 18h68M16 12h.01M23 12h.01" />
      <circle cx="20" cy="29" r="3" />
      <path d="M29 29h36" />
      <circle cx="20" cy="41" r="3" />
      <path d="M29 41h28" />
      <circle cx="20" cy="53" r="3" strokeDasharray="2 3" />
      <path d="M29 53h32" strokeDasharray="4 4" />
      <circle cx="86" cy="42" r="14" fill="currentColor" fillOpacity=".08" />
      <path d="M96 52l12 12" />
      <path d="M80 42h12M86 36v12" opacity=".5" />
    </>
  ),
  balance: (
    <>
      <path d="M56 8v52M36 60h40M20 20h72" />
      <path d="M20 20 10 42h20ZM92 20 82 42h20Z" />
      <path d="M10 42a10 6 0 0 0 20 0M82 42a10 6 0 0 0 20 0" />
    </>
  ),
} as const satisfies Record<string, ReactElement>;

export type PictogramName = keyof typeof PICTOGRAM_SHAPES;

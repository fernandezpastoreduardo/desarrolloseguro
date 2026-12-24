export type ChipIconName = "check" | "warn" | "clock" | "eye" | "dot" | "dash" | "blocked";

const ICON_PATHS: Readonly<Record<ChipIconName, string>> = {
  check: "M3 8.5 6.5 12 13 4.5",
  warn: "M8 2.5 14 13H2L8 2.5ZM8 6.5v3M8 11.5v.01",
  clock: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2ZM8 4.8V8l2.2 1.4",
  eye: "M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6Z",
  dot: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  dash: "M4 8h8",
  blocked: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2ZM3.8 12.2l8.4-8.4",
};

/** Icono de 14 px, decorativo: el significado siempre está en el texto visible del chip. */
export function ChipIcon({ name }: { name: ChipIconName }) {
  return (
    <svg className="ds-report-chip__icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path d={ICON_PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

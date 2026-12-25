/** Iconos propios de trazo para las categorías declaradas. Siempre decorativos: el texto va al lado. */
const PATHS = {
  globe: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c-5 5-5 13 0 18c5-5 5-13 0-18",
  device: "M4 5h16v11H4zM9 20h6M12 16v4",
  tag: "M4 4h8l8 8l-8 8l-8-8zM8 8h.01",
  fingerprint: "M7 20c-2-4-3-12 5-13c6 0 7 5 6 9M10 21c-2-5-1-10 2-10s2 4 3 9",
  key: "M8 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 12h9M18 12v4",
  cursor: "M6 3l13 9l-6 1l-3 6z",
  form: "M5 3h14v18H5zM8 8h8M8 12h8M8 16h4",
  map: "M3 6l6-2l6 2l6-2v14l-6 2l-6-2l-6 2zM9 4v14M15 6v14",
  marker: "M12 21c-5-6-7-9-7-12a7 7 0 0 1 14 0c0 3-2 6-7 12M12 7a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
  person: "M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c1-8 15-8 16 0",
  shield: "M12 3l8 3c0 8-3 12-8 15c-5-3-8-7-8-15z",
} as const;

export type TransparencyIconName = keyof typeof PATHS;

export function TransparencyIcon({ name }: { name: TransparencyIconName }) {
  return (
    <svg className="ds-transparency__icon" data-icon={name} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

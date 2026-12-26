const FORMAT = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Madrid",
});

/** Fecha llana con hora de Madrid, p. ej. «19 dic 2026, 10:44». */
export function formatSummaryDate(isoInstant: string): string {
  return FORMAT.format(new Date(isoInstant)).replace(/\./gu, "");
}

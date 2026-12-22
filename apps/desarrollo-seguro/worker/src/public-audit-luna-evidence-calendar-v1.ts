/**
 * Cálculo de fechas para la retención de evidencias de Luna (LV5b, `public-audit-v2-luna-vision.md`, sección 8.1).
 * Módulo puro, sin estado ni acceso a reloj.
 *
 * Zona horaria: UTC. Todas las fechas son instantes canónicos `AAAA-MM-DDTHH:mm:ss(.sss)Z`.
 *
 * Cómputo de meses (dictamen #13 §3.b, art. 5.1 del Código Civil): el plazo se cuenta de fecha a fecha desde la fecha
 * de origen, sumando directamente el total de meses. Nunca se encadenan sumas mensuales sucesivas, porque producirían
 * desplazamientos acumulativos. Si el día de origen no existe en el mes de destino, el vencimiento cae en su último día
 * (31/01/2027 + 1 mes = 28/02/2027; 29/02/2028 + 12 meses = 28/02/2029).
 */

const CANONICAL_UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export type PublicAuditLunaCalendarErrorCodeV1 = "invalid_instant" | "invalid_months";

export class PublicAuditLunaCalendarErrorV1 extends Error {
  readonly code: PublicAuditLunaCalendarErrorCodeV1;

  constructor(code: PublicAuditLunaCalendarErrorCodeV1) {
    super(code);
    this.name = "PublicAuditLunaCalendarErrorV1";
    this.code = code;
  }
}

/**
 * Devuelve el instante en milisegundos, o `null` si el valor no es un instante UTC canónico que exista en el calendario
 * (rechaza formato no canónico, desfases horarios distintos de Z, horas inexistentes y fechas normalizadas en silencio,
 * como el 30 de febrero).
 */
export function parseCanonicalUtcInstantV1(value: unknown): number | null {
  if (typeof value !== "string" || !CANONICAL_UTC_INSTANT.test(value)) {
    return null;
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) {
    return null;
  }
  return ms;
}

/** Suma `months` meses enteros y no negativos a un instante canónico, de fecha a fecha, en UTC. */
export function addUtcMonthsV1(instant: string, months: number): string {
  if (!Number.isInteger(months) || months < 0) {
    throw new PublicAuditLunaCalendarErrorV1("invalid_months");
  }
  const ms = parseCanonicalUtcInstantV1(instant);
  if (ms === null) {
    throw new PublicAuditLunaCalendarErrorV1("invalid_instant");
  }
  const source = new Date(ms);
  const totalMonths = source.getUTCMonth() + months;
  const year = source.getUTCFullYear() + Math.floor(totalMonths / 12);
  const month = totalMonths % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(source.getUTCDate(), lastDayOfTargetMonth);
  return new Date(
    Date.UTC(
      year,
      month,
      day,
      source.getUTCHours(),
      source.getUTCMinutes(),
      source.getUTCSeconds(),
      source.getUTCMilliseconds(),
    ),
  ).toISOString();
}

/** Devuelve el más tardío de dos instantes canónicos ya validados. */
export function laterUtcInstantV1(first: string, second: string): string {
  const firstMs = parseCanonicalUtcInstantV1(first);
  const secondMs = parseCanonicalUtcInstantV1(second);
  if (firstMs === null || secondMs === null) {
    throw new PublicAuditLunaCalendarErrorV1("invalid_instant");
  }
  return firstMs >= secondMs ? first : second;
}

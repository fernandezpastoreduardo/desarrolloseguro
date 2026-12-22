export type FormattedMetric = {
  /** Cifra con separador decimal español («2,1»). */
  readonly value: string;
  /** Unidad («ms», «s», «MB»); vacía para el CLS, que no tiene unidad. */
  readonly unit: string;
};

const MS_PER_SECOND = 1000;
const BYTES_PER_MEGABYTE = 1_000_000;

const plain = (minimum: number, maximum: number) =>
  new Intl.NumberFormat("es-ES", { minimumFractionDigits: minimum, maximumFractionDigits: maximum, useGrouping: false });
const NO_DECIMALS = plain(0, 0);
const ONE_DECIMAL = plain(1, 1);
const TWO_DECIMALS = plain(2, 2);
const CLS_DECIMALS = plain(2, 3);

/** Tiempo en ms si es menor de 1000 ms (tras redondear); si no, segundos con un decimal. */
export function formatDuration(milliseconds: number): FormattedMetric {
  const rounded = Math.round(milliseconds);
  if (rounded < MS_PER_SECOND) return { value: NO_DECIMALS.format(rounded), unit: "ms" };
  return { value: ONE_DECIMAL.format(milliseconds / MS_PER_SECOND), unit: "s" };
}

/** Peso en MB (1 MB = 1 000 000 bytes): un decimal desde 1 MB y dos por debajo, para no mostrar «0,0 MB». */
export function formatTransfer(bytes: number): FormattedMetric {
  const megabytes = bytes / BYTES_PER_MEGABYTE;
  return { value: (megabytes >= 1 ? ONE_DECIMAL : TWO_DECIMALS).format(megabytes), unit: "MB" };
}

/** CLS sin unidad: dos decimales, tres si hace falta para no confundir un valor pequeño con cero. */
export function formatLayoutShift(value: number): FormattedMetric {
  return { value: CLS_DECIMALS.format(value), unit: "" };
}

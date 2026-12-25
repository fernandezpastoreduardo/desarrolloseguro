/**
 * Límites de Transparencia (spec public-audit-v2-transparency.md): ninguna comprobación puede tumbar ni alargar
 * apreciablemente el análisis. Lo que lanza o no termina a tiempo queda sin dato y sus señales, «no medida».
 */
import type { PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import {
  readPublicAuditV2Transparency,
  type PublicAuditV2TransparencyPageFacts,
} from "./public-audit-v2-transparency-reading.js";

export const PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS = {
  /** Lectura de la carga ya abierta. */
  readMs: 5_000,
  /** Enlace de privacidad, comparación de botones y su única carga adicional. */
  probeMs: 8_000,
  /** Margen antes de abandonar unas comprobaciones que no respetan su propio plazo. */
  probeGraceMs: 2_000,
} as const;

export type PublicAuditV2TransparencyReadFacts =
  Omit<PublicAuditV2TransparencyPageFacts, "observedAt" | "privacyResponse" | "rejectLessVisible" | "privacyProbe">;
type Probed = Pick<PublicAuditV2TransparencyPageFacts, "privacyResponse" | "rejectLessVisible" | "privacyProbe">;

const UNREAD: PublicAuditV2TransparencyReadFacts = {
  pageComplete: false, privacyLink: null, rejectWordingVisible: null, controlNodes: null, tcString: null,
  vendorList: null, firstLayerToggles: null, tcfPresent: null, partnersMentioned: null,
};
const UNPROBED: Probed = { privacyResponse: null, rejectLessVisible: null, privacyProbe: null };

export type PublicAuditV2TransparencyFailure = "timeout" | "error";

/** `null` si el trabajo lanza o no termina en `limitMs`; `onFailure` recibe cuál de las dos cosas pasó. */
export async function withinPublicAuditV2TransparencyLimit<T>(
  work: () => Promise<T>,
  limitMs: number,
  onFailure: (failure: PublicAuditV2TransparencyFailure) => void,
): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([work(), new Promise<null>((resolve) => {
      timer = setTimeout(() => { onFailure("timeout"); resolve(null); }, limitMs);
    })]);
  } catch {
    onFailure("error");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Siempre devuelve una medición: si no se pudo leer o interpretar, con todas las señales sin medir. */
export function publishPublicAuditV2Transparency(
  facts: PublicAuditV2TransparencyReadFacts | null,
  probed: Probed | null,
  observedAt: string,
  onFailure: () => void,
): PublicAuditTransparencyMeasurementV1 {
  try {
    return readPublicAuditV2Transparency({ ...(facts ?? UNREAD), ...(probed ?? UNPROBED), observedAt });
  } catch {
    onFailure();
    return readPublicAuditV2Transparency({ ...UNREAD, ...UNPROBED, observedAt });
  }
}

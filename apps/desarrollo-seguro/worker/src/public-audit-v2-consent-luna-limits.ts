/*
 * Límites del respaldo con Luna y motivo llano de «No evaluado» (spec «Límites del respaldo con Luna y motivo llano»,
 * 2026-12-24). Funciones puras salvo el contador diario, que vive en memoria del proceso (pendiente de persistir).
 */

/** Tope de bytes de la captura con pantalla enviada a Luna por análisis. */
export const CONSENT_LUNA_MAX_SCREENSHOT_BYTES = 262_144;

/** Tope de llamadas a Luna por día UTC, para todo el proceso. */
export const CONSENT_LUNA_DAILY_CALL_CAP = 50;

export type ConsentLunaLimitReason =
  | "luna_analysis_call_limit"
  | "luna_input_too_large"
  | "luna_daily_cap_reached"
  | "luna_full_capture_forbidden";
export type ConsentLunaReservation = { ok: true } | { ok: false; reason: ConsentLunaLimitReason };

/*
 * Alcance de la captura con pantalla que puede enviarse a Luna (dictamen 37, punto 2, 2026-12-24). La captura completa del
 * viewport queda descartada para producción: redimensionarla no basta. Solo el recorte a la región del aviso es admisible,
 * y ese recorte aún no existe (pendiente, no implementado).
 */
export type ConsentLunaCaptureScope = "full_viewport" | "notice_region_crop";

export type ConsentLunaCaptureScopeDecision = { ok: true } | { ok: false; reason: "luna_full_capture_forbidden" };

/** Guardia pura: solo permite el recorte a la región del aviso. Cualquier otro alcance, en particular la captura completa, se rechaza. */
export function consentLunaCaptureScopeAllowed(scope: ConsentLunaCaptureScope): ConsentLunaCaptureScopeDecision {
  return scope === "notice_region_crop" ? { ok: true } : { ok: false, reason: "luna_full_capture_forbidden" };
}

/** Cupo de un análisis: como máximo una llamada, con la captura dentro del tope de bytes y del cupo diario. */
export type ConsentLunaAnalysisBudget = { reserve(screenshotBytes: number): ConsentLunaReservation };

export type ConsentLunaBudget = { forAnalysis(): ConsentLunaAnalysisBudget };

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Presupuesto diario global de un proceso. El orden de comprobación es: una llamada por análisis, tope de bytes (sin
 * consumir cupo) y, por último, el tope diario. Una reserva aceptada consume el cupo diario y el del análisis.
 * Pendiente: persistir el contador para que sea global entre procesos.
 */
export function createConsentLunaBudget(dailyCap: number = CONSENT_LUNA_DAILY_CALL_CAP, now: () => Date = () => new Date()): ConsentLunaBudget {
  let day = "";
  let used = 0;
  const reserveDaily = (): boolean => {
    const today = utcDay(now());
    if (today !== day) {
      day = today;
      used = 0;
    }
    if (used >= dailyCap) return false;
    used += 1;
    return true;
  };
  return {
    forAnalysis() {
      let called = false;
      return {
        reserve(screenshotBytes) {
          if (called) return { ok: false, reason: "luna_analysis_call_limit" };
          if (screenshotBytes > CONSENT_LUNA_MAX_SCREENSHOT_BYTES) return { ok: false, reason: "luna_input_too_large" };
          if (!reserveDaily()) return { ok: false, reason: "luna_daily_cap_reached" };
          called = true;
          return { ok: true };
        },
      };
    },
  };
}

/** Presupuesto diario del proceso. Un único objeto por proceso para que el tope diario sea el del proceso. */
export const processConsentLunaBudget: ConsentLunaBudget = createConsentLunaBudget();

/** Estados tras rechazar que pueden terminar en motivo de «No evaluado». Cerrado: un estado nuevo exige decisión. */
export type RejectMotiveStatus =
  | "control_not_found" | "control_ambiguous" | "capture_failed" | "click_not_applied" | "click_uncertain" | "reading_failed";

export const REJECT_MOTIVE_CODES: Readonly<Record<RejectMotiveStatus, string>> = {
  control_not_found: "reject_control_not_found",
  control_ambiguous: "reject_control_ambiguous",
  capture_failed: "reject_capture_failed",
  click_not_applied: "reject_click_not_applied",
  click_uncertain: "reject_click_uncertain",
  reading_failed: "reject_reading_failed",
};

/**
 * Motivo llano para un estado no aplicado. `text: null` significa «pendiente de texto aprobado»: no se publica texto
 * inventado. Un estado `applied` no produce motivo.
 */
export function rejectMotiveOf(status: string): { code: string; text: null } | null {
  if (!Object.hasOwn(REJECT_MOTIVE_CODES, status)) return null;
  return { code: REJECT_MOTIVE_CODES[status as RejectMotiveStatus], text: null };
}

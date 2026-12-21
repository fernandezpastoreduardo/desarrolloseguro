import type { Page } from "playwright";
import {
  decodeLunaVisionJpegDataUrlV1,
  PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1,
  captureIdsForLunaVisionLoadV1,
  PublicAuditLunaVisionContractError,
  type PublicAuditLunaVisionCaptureIdV1,
  type PublicAuditLunaVisionInstantV1,
  type PublicAuditLunaVisionLoadV1,
} from "@desarrolloseguro/core";
import { BrowserObservationError } from "./public-audit-v2-browser-state-readers.js";
import type { LunaVisionCapturePortV1 } from "./public-audit-luna-vision-capture-port-v1.js";
import {
  LUNA_VISION_CAPTURE_AFTER_LOAD_MS_V1,
  LUNA_VISION_CAPTURE_DOM_CONTENT_LOADED_TIMEOUT_MS_V1,
  LUNA_VISION_CAPTURE_JPEG_QUALITY_V1,
  LUNA_VISION_CAPTURE_OUTPUT_WIDTH_V1,
} from "./public-audit-luna-vision-capture-plan-v1.js";

/**
 * Captura de las tres imágenes de una carga para el reconocimiento visual de Luna (LV2; spec
 * `public-audit-v2-luna-vision.md`, sección 3). Espera cada instante, toma el JPEG del viewport y valida cada imagen con
 * el contrato de entrada de core (firma, dimensiones y tope de 512 KiB). No llama a ningún proveedor.
 *
 * Un instante que no se puede capturar no detiene los demás: queda registrado en `failures` con un código cerrado y el
 * resultado es `incomplete`. Nunca se rellena con una imagen sustituta. Solo la aborción de la señal lanza excepción.
 */

export type LunaVisionCaptureFailureCodeV1 =
  | "dom_content_loaded_not_reached"
  | "load_not_reached"
  | "capture_failed"
  | "capture_rejected";

export type LunaVisionCaptureFailureV1 = {
  captureId: PublicAuditLunaVisionCaptureIdV1;
  failureCode: LunaVisionCaptureFailureCodeV1;
  /** Código cerrado del contrato de core cuando la imagen se rechaza (p. ej. `luna_vision_input_jpeg_size`). */
  contractCode: string | null;
};

export type LunaVisionCapturedImageV1 = {
  captureId: PublicAuditLunaVisionCaptureIdV1;
  /** JPEG en data URL base64, en el formato del contrato de entrada. */
  imageJpeg: string;
};

export type LunaVisionLoadCaptureResultV1 = {
  load: PublicAuditLunaVisionLoadV1;
  status: "complete" | "incomplete";
  /** Imágenes válidas, en orden de instante. */
  captures: LunaVisionCapturedImageV1[];
  failures: LunaVisionCaptureFailureV1[];
};

export type CaptureLunaVisionLoadInput = {
  page: Page;
  load: PublicAuditLunaVisionLoadV1;
  /** `true` si el evento `load` llegó dentro del presupuesto de la observación. */
  loadReached: boolean;
  port: LunaVisionCapturePortV1;
  signal: AbortSignal;
};

export async function captureLunaVisionLoadV1(input: CaptureLunaVisionLoadInput): Promise<LunaVisionLoadCaptureResultV1> {
  const captures: LunaVisionCapturedImageV1[] = [];
  const failures: LunaVisionCaptureFailureV1[] = [];
  for (const instant of PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1) {
    throwIfAborted(input.signal);
    const captureId = `${input.load}_${instant}` as PublicAuditLunaVisionCaptureIdV1;
    const readiness = await waitForInstant(input, instant);
    throwIfAborted(input.signal);
    if (readiness !== null) {
      failures.push({ captureId, failureCode: readiness, contractCode: null });
      continue;
    }
    const outcome = await captureOne(input);
    if (outcome.kind === "failed") {
      failures.push({ captureId, failureCode: outcome.failureCode, contractCode: outcome.contractCode });
    } else {
      captures.push({ captureId, imageJpeg: outcome.imageJpeg });
    }
  }
  const expected = captureIdsForLunaVisionLoadV1(input.load).length;
  return {
    load: input.load,
    status: captures.length === expected ? "complete" : "incomplete",
    captures,
    failures,
  };
}

/** Espera el instante. Devuelve `null` si el documento está listo, o el código de fallo del instante. */
async function waitForInstant(
  input: CaptureLunaVisionLoadInput,
  instant: PublicAuditLunaVisionInstantV1,
): Promise<LunaVisionCaptureFailureCodeV1 | null> {
  const afterLoadMs = LUNA_VISION_CAPTURE_AFTER_LOAD_MS_V1[instant];
  if (afterLoadMs === null) {
    try {
      await input.port.waitForDomContentLoaded(input.page, LUNA_VISION_CAPTURE_DOM_CONTENT_LOADED_TIMEOUT_MS_V1);
      return null;
    } catch {
      return "dom_content_loaded_not_reached";
    }
  }
  if (!input.loadReached) return "load_not_reached";
  const timing = await input.port.readLoadTiming(input.page).catch(() => null);
  if (timing === null || timing.loadEventEndMs === null) return "load_not_reached";
  const waitMs = Math.max(0, timing.loadEventEndMs + afterLoadMs - timing.nowMs);
  try {
    await input.port.delay(waitMs, input.signal);
  } catch {
    // El puerto solo rechaza por aborción: la observación debe terminar como cancelada, no como fallo de captura.
    throwIfAborted(input.signal);
    throw new BrowserObservationError("observation_read_failed");
  }
  return null;
}

type CaptureOutcome =
  | { kind: "captured"; imageJpeg: string }
  | { kind: "failed"; failureCode: LunaVisionCaptureFailureCodeV1; contractCode: string | null };

async function captureOne(input: CaptureLunaVisionLoadInput): Promise<CaptureOutcome> {
  let bytes: Uint8Array;
  try {
    bytes = await input.port.captureViewportJpeg(input.page, {
      outputWidthPx: LUNA_VISION_CAPTURE_OUTPUT_WIDTH_V1,
      quality: LUNA_VISION_CAPTURE_JPEG_QUALITY_V1,
    });
  } catch {
    // Fallo del navegador al capturar: se registra el código; el error bruto no sale del módulo.
    return { kind: "failed", failureCode: "capture_failed", contractCode: null };
  }
  const imageJpeg = `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;
  try {
    decodeLunaVisionJpegDataUrlV1(imageJpeg);
  } catch (error) {
    if (error instanceof PublicAuditLunaVisionContractError) {
      return { kind: "failed", failureCode: "capture_rejected", contractCode: error.code };
    }
    throw error;
  }
  return { kind: "captured", imageJpeg };
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new BrowserObservationError("observation_aborted");
}

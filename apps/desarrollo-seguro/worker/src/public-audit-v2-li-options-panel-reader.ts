import { isHttpUrl } from "./public-audit-v2-browser-urls.js";
import { classifyPublicAuditV2LiControl } from "./public-audit-v2-li-options-semantics.js";
import type {
  PublicAuditV2LiOption,
  PublicAuditV2LiPanelReading,
  PublicAuditV2LiRawControl,
} from "./public-audit-v2-li-options-types.js";

/**
 * Lector del panel visible de opciones LI. No interactúa con la página: solo evalúa un colector de solo lectura en cada
 * frame HTTP(S) y clasifica el resultado. Recibe el navegador a través de puertos estrechos, para poder probarlo con una
 * página falsa. Fail-closed: si un frame falla o devuelve datos mal formados, la lectura entera es «no evaluable».
 */

/** Límite de controles por frame. El colector del navegador aplica el mismo límite; superarlo es un fallo de lectura. */
export const PUBLIC_AUDIT_V2_LI_MAX_RAW_CONTROLS_PER_FRAME = 200;

export type PublicAuditV2LiPanelFrame = {
  url(): string;
  evaluate<R>(pageFunction: () => R): Promise<R>;
};

export type PublicAuditV2LiPanelPage = {
  frames(): readonly PublicAuditV2LiPanelFrame[];
};

export type PublicAuditV2LiPanelCollector = () => readonly PublicAuditV2LiRawControl[];

export async function readPublicAuditV2LiPanel(
  page: PublicAuditV2LiPanelPage,
  collect: PublicAuditV2LiPanelCollector,
): Promise<PublicAuditV2LiPanelReading> {
  const frames = page.frames().filter((frame) => isHttpUrl(frame.url()));
  if (frames.length === 0) return { status: "not_evaluable", reason: "panel_not_found" };

  const controls: PublicAuditV2LiRawControl[] = [];
  for (const frame of frames) {
    let raw: unknown;
    try {
      raw = await frame.evaluate(collect);
    } catch {
      return { status: "not_evaluable", reason: "panel_read_failed" };
    }
    if (!isRawControlList(raw)) return { status: "not_evaluable", reason: "panel_read_failed" };
    controls.push(...raw);
  }
  if (controls.length === 0) return { status: "not_evaluable", reason: "panel_not_found" };

  const options: PublicAuditV2LiOption[] = [];
  let unreadable = false;
  for (const control of controls) {
    const classification = classifyPublicAuditV2LiControl(control);
    if (classification.kind === "unreadable") unreadable = true;
    if (classification.kind === "li_option") {
      options.push({ semantics: classification.semantics, state: classification.state });
    }
  }
  if (unreadable) return { status: "not_evaluable", reason: "state_unreadable" };
  if (options.length === 0) return { status: "not_evaluable", reason: "no_li_options_visible" };
  return { status: "measured", options };
}

/** Valida la forma de la respuesta del navegador. Cualquier desviación cuenta como lectura fallida. */
function isRawControlList(value: unknown): value is PublicAuditV2LiRawControl[] {
  if (!Array.isArray(value) || value.length > PUBLIC_AUDIT_V2_LI_MAX_RAW_CONTROLS_PER_FRAME) return false;
  return value.every((item) => {
    if (typeof item !== "object" || item === null) return false;
    const control = item as Record<string, unknown>;
    return (
      typeof control.label === "string" &&
      typeof control.context === "string" &&
      (control.checked === null || typeof control.checked === "boolean")
    );
  });
}

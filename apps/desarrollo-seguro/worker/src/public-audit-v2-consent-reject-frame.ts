import type { Frame, Locator, Page } from "playwright";
import type { PublicAuditConsentControlActionResultV1 } from "./public-audit-consent-control-action-v1.js";
import { createPublicAuditV2ControlMatcher, selectPublicAuditV2ConsentControlCandidates } from "./public-audit-v2-consent-control-candidates.js";
import type { PublicAuditV2RejectControlMeasure, PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import { NOTICE_COOKIE_TEXT_PATTERN } from "./public-audit-v2-notice-vocabulary.js";

/**
 * Rechazo dentro de un marco (del mismo u otro origen), cuando el documento principal no tiene control. Solo se miran los
 * marcos visibles que mencionan cookies y solo sus botones y enlaces, con la misma lista cerrada y la misma visibilidad
 * mínima. Nunca devuelve texto del marco.
 */
export type PublicAuditV2FrameControl = {
  click(signal: AbortSignal): Promise<PublicAuditConsentControlActionResultV1>;
  /** Texto visible del botón, leído antes de pulsarlo; ausente si no se pudo leer. */
  label?(): Promise<string>;
};

export type PublicAuditV2FrameSearch = {
  controls: PublicAuditV2FrameControl[];
  /** Un marco que no se pudo leer, o con un rechazo sin rol (no se pulsa): la búsqueda no puede concluir. */
  unexamined: boolean;
};

const CONTROLS = "button, a[href], [role=button], [role=link], input[type=button], input[type=submit]";
const MAX_FRAME_CONTROLS = 128;
const MAX_ACTION_TIMEOUT_MS = 5_000;
const MATCHER = createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS);
const NAMES_ONLY = createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, []);

export async function searchPublicAuditV2FrameRejectControls(page: Page): Promise<PublicAuditV2FrameSearch> {
  const search: PublicAuditV2FrameSearch = { controls: [], unexamined: false };
  for (const frame of page.frames()) {
    if (frame.parentFrame() === null || frame.isDetached()) continue;
    try {
      const mentionsCookies = await frame.evaluate(
        (source) => new RegExp(source, "iu").test(document.body?.innerText ?? ""), NOTICE_COOKIE_TEXT_PATTERN.source);
      if (!mentionsCookies) continue;
      if (!await isShown(frame)) continue;
      const found = await rejectControlsOf(frame);
      search.controls.push(...found);
      if (found.length === 0 && await hasRoleLessReject(frame)) search.unexamined = true;
    } catch {
      if (!frame.isDetached()) search.unexamined = true;
    }
  }
  return search;
}

/** El propio marco debe estar a la vista en la página que lo contiene. */
async function isShown(frame: Frame): Promise<boolean> {
  const owner = await frame.frameElement();
  if (!await owner.isVisible()) return false;
  return owner.evaluate((element) => {
    const box = (element as Element).getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top === element;
  });
}

async function rejectControlsOf(frame: Frame): Promise<PublicAuditV2FrameControl[]> {
  const elements = frame.locator(CONTROLS);
  const count = Math.min(await elements.count(), MAX_FRAME_CONTROLS);
  const controls: PublicAuditV2FrameControl[] = [];
  for (let index = 0; index < count; index += 1) {
    const element = elements.nth(index);
    if (await isRejectControl(element)) controls.push(frameControl(element));
  }
  return controls;
}

async function isRejectControl(element: Locator): Promise<boolean> {
  const facts = await element.evaluate((node) => {
    const html = node as HTMLInputElement;
    const box = html.getBoundingClientRect();
    const style = getComputedStyle(html);
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    let opacity = 1;
    for (let a: Element | null = html; a !== null; a = a.parentElement) opacity *= Number(getComputedStyle(a).opacity);
    return {
      name: html.getAttribute("aria-label") || html.innerText || html.value || "",
      domId: html.id || null,
      measure: {
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        opacity,
        visibility: style.visibility,
        centerCovered: !(top !== null && (top === html || html.contains(top))),
      } satisfies PublicAuditV2RejectControlMeasure,
      viewport: { width: innerWidth, height: innerHeight } satisfies PublicAuditV2Viewport,
    };
  });
  const node = { role: "button", text: facts.name.replace(/\s+/gu, " ").trim(), domId: facts.domId, measure: facts.measure };
  return selectPublicAuditV2ConsentControlCandidates([node], MATCHER, facts.viewport).length === 1;
}

/** Un DIV o SPAN con el texto exacto de rechazo: no se pulsa en un marco, pero impide decir que no hay opción. */
async function hasRoleLessReject(frame: Frame): Promise<boolean> {
  const labels = await frame.evaluate(() => Array.from(document.querySelectorAll("div, span"))
    .filter((element) => element.children.length === 0 && (element as HTMLElement).checkVisibility())
    .slice(0, 512)
    .map((element) => (element.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, 80)));
  return labels.some((label) => NAMES_ONLY.names.has(NAMES_ONLY.normalize(label)));
}

function frameControl(element: Locator): PublicAuditV2FrameControl {
  return {
    label: () => element.evaluate((node) => (node as HTMLElement).innerText || (node as HTMLInputElement).value || ""),
    async click(signal) {
      if (signal.aborted) return { status: "not_applied", causeCode: "consent_action_cancelled" };
      try {
        if (!await isRejectControl(element) || !await element.isEnabled()) {
          return { status: "not_applied", causeCode: "consent_control_not_actionable" };
        }
      } catch {
        return { status: "not_applied", causeCode: "consent_control_stale" };
      }
      try {
        await element.click({ timeout: MAX_ACTION_TIMEOUT_MS });
        if (!signal.aborted) return { status: "applied" };
      } catch {
        // El clic pudo llegar: el resultado no se conoce.
      }
      return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
    },
  };
}

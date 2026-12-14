import type { Page } from "playwright";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { PrivacyRequestTimeline } from "./privacy-request-timeline.js";
import {
  clickConsentControl,
  findConsentControl,
  inspectConsentControls,
  inspectVendorToggles,
  type VendorToggleInspection,
} from "./privacy-consent-controls.js";

const CONSENT_SETTLE_MS = 1_000;
const NONESSENTIAL_TRACKING_CATEGORIES = new Set(["analytics", "advertising", "social", "heatmap"]);

export type PrivacyRejectionChoiceEvidence = {
  state: "rejected" | "not_rejected" | "unknown";
  capturedAtMs: number;
  preferencesVisible: boolean;
  visibleToggleCount: number;
  unmatchedToggleCount: number;
  providers: Array<{ provider: string; state: "enabled" | "disabled" | "unknown" }>;
};

export async function capturePersistedChoiceState(
  page: Page,
  gate: PrivacyBrowserRequestGate,
  timeline: PrivacyRequestTimeline,
): Promise<PrivacyRejectionChoiceEvidence> {
  gate.disarmPreferenceWrite();
  timeline.setPhase("cmp_inspection");
  const providers = [...new Set(PRIVACY_KNOWLEDGE_RULES
    .filter(({ category }) => NONESSENTIAL_TRACKING_CATEGORIES.has(category))
    .map(({ provider }) => provider))];
  let controls = await inspectConsentControls(page);
  let preferencesVisible = controls.some(({ kind }) => kind === "save");
  let inspection: VendorToggleInspection = { toggles: [], visibleCount: 0, unmatchedCount: 0 };
  if (preferencesVisible) inspection = await inspectVendorToggles(page, providers);
  else {
    const manage = findConsentControl(controls, "manage");
    if (manage && await clickConsentControl(page, manage)) {
      await page.waitForTimeout(CONSENT_SETTLE_MS);
      controls = await inspectConsentControls(page);
      inspection = await inspectVendorToggles(page, providers);
      preferencesVisible = controls.some(({ kind }) => kind === "save") ||
        (inspection.visibleCount > 0 && inspection.toggles.length > 0);
    }
  }
  const providerStates = inspection.toggles.map(({ provider, enabled }) => ({
    provider,
    state: enabled === null ? "unknown" as const : enabled ? "enabled" as const : "disabled" as const,
  }));
  const hasEnabledProvider = inspection.toggles.some(({ enabled }) => enabled === true);
  const hasUnknownProvider = inspection.toggles.some(({ enabled }) => enabled === null);
  const state = hasEnabledProvider
    ? "not_rejected"
    : !preferencesVisible || inspection.visibleCount === 0 || inspection.toggles.length === 0 ||
        inspection.unmatchedCount > 0 || hasUnknownProvider
      ? "unknown"
      : "rejected";
  return {
    state,
    capturedAtMs: timeline.elapsed(),
    preferencesVisible,
    visibleToggleCount: inspection.visibleCount,
    unmatchedToggleCount: inspection.unmatchedCount,
    providers: providerStates,
  };
}

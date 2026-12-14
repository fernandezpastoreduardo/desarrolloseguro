import type { BrowserContext, Page } from "playwright";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import {
  clickConsentControl,
  findConsentControl,
  inspectConsentControls,
  inspectVendorToggles,
  turnVendorTogglesOff,
} from "./privacy-consent-controls.js";
import { captureStateSnapshot } from "./privacy-browser-state-snapshot.js";
import { limitPhaseSnapshot, type PrivacyBrowserStateSnapshot } from "./privacy-phase-snapshot-policy.js";
import { PrivacyRequestTimeline } from "./privacy-request-timeline.js";

const SETTLE_MS = 1_000;
const MAX_WITHDRAWAL_TOGGLES = 50;

export type PrivacyConsentWithdrawalEvidence = {
  status: "evaluated" | "unknown" | "not_applicable";
  reasonCode: "withdrawal_persisted" | "withdrawal_control_missing" | "unknown_toggle" | "toggle_limit_exceeded" |
    "unsafe_save_control" | "withdrawal_not_persisted" | "withdrawal_observation_failed" | "no_consent_to_withdraw";
  actionsToWithdraw: number | null;
  withdrawalPersistedAfterReload: boolean | null;
  phaseEvidence: {
    beforeWithdrawal: PrivacyBrowserStateSnapshot | null;
    choiceActionAtMs: number | null;
    afterWithdrawal: PrivacyBrowserStateSnapshot | null;
    reloadStartedAtMs: number | null;
    afterReload: PrivacyBrowserStateSnapshot | null;
  };
};

const EMPTY_PHASES: PrivacyConsentWithdrawalEvidence["phaseEvidence"] = {
  beforeWithdrawal: null,
  choiceActionAtMs: null,
  afterWithdrawal: null,
  reloadStartedAtMs: null,
  afterReload: null,
};

/** Withdraws only through recognized, visible CMP controls and verifies granular state after reload. */
export async function observeConsentWithdrawal(
  context: BrowserContext,
  page: Page,
  gate: PrivacyBrowserRequestGate,
  timeline: PrivacyRequestTimeline,
): Promise<PrivacyConsentWithdrawalEvidence> {
  let phases = { ...EMPTY_PHASES };
  let actions = 0;
  try {
    const beforeWithdrawal = limitPhaseSnapshot(await captureStateSnapshot(context, page, timeline.elapsed()));
    phases = { ...phases, beforeWithdrawal };
    const controls = await inspectConsentControls(page);
    const manage = findConsentControl(controls, "manage");
    if (!manage) return unknown("withdrawal_control_missing", actions, phases);
    timeline.setPhase("before_withdrawal");
    if (!await clickConsentControl(page, manage)) return unknown("withdrawal_control_missing", actions, phases);
    actions += 1;
    await page.waitForTimeout(SETTLE_MS);

    const providers = [...new Set(PRIVACY_KNOWLEDGE_RULES.map(({ provider }) => provider))];
    const inspection = await inspectVendorToggles(page, providers);
    if (inspection.visibleCount === 0 || inspection.unmatchedCount > 0) return unknown("unknown_toggle", actions, phases);
    if (inspection.visibleCount > MAX_WITHDRAWAL_TOGGLES) return unknown("toggle_limit_exceeded", actions, phases);
    for (const toggle of inspection.toggles) {
      const result = await turnVendorTogglesOff(page, toggle, () => gate.armPreferenceWrite());
      actions += result.actions;
      if (!result.disabled) return unknown("unknown_toggle", actions, phases);
    }
    if (inspection.toggles.length === 0) return unknown("unknown_toggle", actions, phases);
    const save = findConsentControl(await inspectConsentControls(page), "save");
    if (!save) return unknown("unsafe_save_control", actions, phases);
    const choiceActionAtMs = timeline.setPhase("after_withdrawal");
    if (!await clickConsentControl(page, save, () => gate.armPreferenceWrite())) return unknown("unsafe_save_control", actions, phases);
    actions += 1;
    await page.waitForTimeout(SETTLE_MS);
    phases = { ...phases, choiceActionAtMs, afterWithdrawal: limitPhaseSnapshot(await captureStateSnapshot(context, page, timeline.elapsed())) };

    timeline.setPhase("after_withdrawal_reload");
    phases = { ...phases, reloadStartedAtMs: timeline.elapsed() };
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(SETTLE_MS);
    const afterReload = limitPhaseSnapshot(await captureStateSnapshot(context, page, timeline.elapsed()));
    phases = { ...phases, afterReload };
    const reloadedManage = findConsentControl(await inspectConsentControls(page), "manage");
    if (!reloadedManage || !await clickConsentControl(page, reloadedManage)) return unknown("withdrawal_not_persisted", actions, phases);
    await page.waitForTimeout(SETTLE_MS);
    const reloadedInspection = await inspectVendorToggles(page, providers);
    const persisted = reloadedInspection.visibleCount > 0 && reloadedInspection.unmatchedCount === 0 &&
      reloadedInspection.toggles.length > 0 && reloadedInspection.toggles.every(({ enabled }) => enabled === false);
    return persisted
      ? { status: "evaluated", reasonCode: "withdrawal_persisted", actionsToWithdraw: actions,
        withdrawalPersistedAfterReload: true, phaseEvidence: phases }
      : unknown("withdrawal_not_persisted", actions, phases);
  } catch {
    return unknown("withdrawal_observation_failed", actions, phases);
  }
}

export function withdrawalNotApplicable(): PrivacyConsentWithdrawalEvidence {
  return { status: "not_applicable", reasonCode: "no_consent_to_withdraw", actionsToWithdraw: 0,
    withdrawalPersistedAfterReload: null, phaseEvidence: { ...EMPTY_PHASES } };
}

export function withdrawalUnavailable(): PrivacyConsentWithdrawalEvidence {
  return unknown("withdrawal_observation_failed", 0, { ...EMPTY_PHASES });
}

function unknown(
  reasonCode: Exclude<PrivacyConsentWithdrawalEvidence["reasonCode"], "withdrawal_persisted" | "no_consent_to_withdraw">,
  actionsToWithdraw: number,
  phaseEvidence: PrivacyConsentWithdrawalEvidence["phaseEvidence"],
): PrivacyConsentWithdrawalEvidence {
  return { status: "unknown", reasonCode, actionsToWithdraw, withdrawalPersistedAfterReload: null, phaseEvidence };
}

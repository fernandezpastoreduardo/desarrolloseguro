import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const controls = vi.hoisted(() => ({
  clickConsentControl: vi.fn(),
  findConsentControl: vi.fn(),
  inspectConsentControls: vi.fn(),
  inspectVendorToggles: vi.fn(),
}));

vi.mock("./privacy-consent-controls.js", () => controls);

import { capturePersistedChoiceState } from "./privacy-rejection-persistence-observer.js";

afterEach(() => vi.clearAllMocks());

beforeEach(() => {
  controls.clickConsentControl.mockResolvedValue(true);
  controls.findConsentControl.mockImplementation((items: Array<{ kind: string }>, kind: string) =>
    items.find((item) => item.kind === kind) ?? null);
  controls.inspectConsentControls.mockResolvedValue([{ kind: "save" }]);
  controls.inspectVendorToggles.mockResolvedValue({
    visibleCount: 1,
    unmatchedCount: 0,
    toggles: [{ provider: "Google Analytics", enabled: false }],
  });
});

describe("persisted rejection observer", () => {
  it("disarms writes, records phase and reports rejected when all observed controls are off", async () => {
    const { page, gate, timeline } = runtime();

    await expect(capturePersistedChoiceState(page as never, gate as never, timeline as never)).resolves.toEqual({
      state: "rejected",
      capturedAtMs: 41,
      preferencesVisible: true,
      visibleToggleCount: 1,
      unmatchedToggleCount: 0,
      providers: [{ provider: "Google Analytics", state: "disabled" }],
    });
    expect(gate.disarmPreferenceWrite).toHaveBeenCalledOnce();
    expect(timeline.setPhase).toHaveBeenCalledWith("cmp_inspection");
    expect(controls.inspectVendorToggles).toHaveBeenCalledOnce();
  });

  it("reports not rejected when any provider is still enabled", async () => {
    const current = runtime();
    controls.inspectVendorToggles.mockResolvedValue({
      visibleCount: 2,
      unmatchedCount: 0,
      toggles: [
        { provider: "Google Analytics", enabled: false },
        { provider: "Meta Pixel", enabled: true },
      ],
    });

    const result = await capturePersistedChoiceState(current.page as never, current.gate as never, current.timeline as never);
    expect(result.state).toBe("not_rejected");
    expect(result.providers).toEqual([
      { provider: "Google Analytics", state: "disabled" },
      { provider: "Meta Pixel", state: "enabled" },
    ]);
  });

  it("keeps unknown when controls are missing, ambiguous or unmatched", async () => {
    const current = runtime();
    controls.inspectConsentControls.mockResolvedValue([]);
    controls.inspectVendorToggles.mockResolvedValue({ visibleCount: 0, unmatchedCount: 0, toggles: [] });
    await expect(capturePersistedChoiceState(current.page as never, current.gate as never, current.timeline as never))
      .resolves.toMatchObject({ state: "unknown", preferencesVisible: false });

    controls.inspectConsentControls.mockResolvedValue([{ kind: "save" }]);
    controls.inspectVendorToggles.mockResolvedValue({
      visibleCount: 1,
      unmatchedCount: 1,
      toggles: [{ provider: "Unknown", enabled: false }],
    });
    await expect(capturePersistedChoiceState(current.page as never, current.gate as never, current.timeline as never))
      .resolves.toMatchObject({ state: "unknown", unmatchedToggleCount: 1 });
  });

  it("opens the management panel when save controls are not initially visible", async () => {
    const current = runtime();
    controls.inspectConsentControls
      .mockResolvedValueOnce([{ kind: "manage" }])
      .mockResolvedValueOnce([{ kind: "save" }]);
    controls.inspectVendorToggles.mockResolvedValue({
      visibleCount: 1,
      unmatchedCount: 0,
      toggles: [{ provider: "Google Analytics", enabled: null }],
    });

    const result = await capturePersistedChoiceState(current.page as never, current.gate as never, current.timeline as never);

    expect(result).toMatchObject({ state: "unknown", preferencesVisible: true, providers: [{ state: "unknown" }] });
    expect(controls.clickConsentControl).toHaveBeenCalledWith(current.page, { kind: "manage" });
    expect(current.page.waitForTimeout).toHaveBeenCalledWith(1_000);
    expect(controls.inspectConsentControls).toHaveBeenCalledTimes(2);
  });

  it("does not hide errors from the browser adapter", async () => {
    const current = runtime();
    controls.inspectConsentControls.mockRejectedValue(new Error("inspect_failed"));

    await expect(capturePersistedChoiceState(current.page as never, current.gate as never, current.timeline as never))
      .rejects.toThrow("inspect_failed");
    expect(current.gate.disarmPreferenceWrite).toHaveBeenCalledOnce();
  });
});

function runtime() {
  return {
    page: { waitForTimeout: vi.fn(async () => undefined) },
    gate: { disarmPreferenceWrite: vi.fn() },
    timeline: { setPhase: vi.fn(), elapsed: vi.fn(() => 41) },
  };
}

import { describe, expect, it, vi } from "vitest";
import { chromium } from "playwright";
import { capturePublicAuditConsentEvidenceV2 } from "./public-audit-capture-consent-evidence-v2.js";

const promptId = "123e4567-e89b-42d3-a456-426614174000";

function fixture(fixtureOptions: { box?: { x: number; y: number; width: number; height: number } | null; image?: Uint8Array; buttonCount?: number; disabled?: boolean } = {}) {
  const consent = locator({
    count: async () => 1,
    isVisible: async () => true,
    boundingBox: async () => fixtureOptions.box ?? { x: 10, y: 10, width: 400, height: 200 },
    locator: () => locator({ count: async () => 0 }),
    getByRole: (role: string, roleOptions?: { name?: string }) => role === "button" ? locator({
      count: async () => roleOptions?.name ? (fixtureOptions.buttonCount ?? 1) : 2,
      all: async () => roleOptions?.name ? fixtureOptions.buttonCount === 0 ? [] : [control(roleOptions.name, fixtureOptions.disabled)] : [control("Reject all"), control("Accept all")],
    }) : locator({ count: async () => 0 }),
    evaluate: async () => ({ safe: true, markCount: 1 }),
  });
  const page = {
    viewportSize: () => ({ width: 1000, height: 800 }),
    getByRole: (role: string) => ["dialog", "region"].includes(role) ? locator({
      count: async () => 1,
      all: async () => [consent],
    }) : locator({ count: async () => 0 }),
    locator: () => locator({ count: async () => 0 }),
    screenshot: vi.fn(async () => fixtureOptions.image ?? Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 105, 109, 103])),
  };
  const session = { send: vi.fn(async () => ({ nodes: [] as unknown[] })) };
  const reserve = vi.fn();
  return { page, session, reserve, consent };
}

function locator(overrides: Record<string, unknown> = {}) {
  return {
    count: async () => 0,
    all: async () => [],
    isVisible: async () => false,
    isEnabled: async () => true,
    boundingBox: async () => null,
    locator: () => locator(),
    getByRole: () => locator(),
    evaluate: async () => ({ safe: true, masks: [] }),
    ...overrides,
  } as never;
}

function control(name: string, disabled = false) {
  return locator({ isVisible: async () => true, getAttribute: async (attribute: string) => attribute === "aria-label" ? name : null, innerText: async () => name, isEnabled: async () => !disabled });
}

describe("capturePublicAuditConsentEvidenceV2", () => {
  it("reserves the image quota before taking a clipped screenshot and returns a ready prompt with the image", async () => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" }, properties: [{ name: "disabled", value: { value: false } }] },
    ] });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status, JSON.stringify(result)).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.prompt.imageAvailable).toBe(true);
    expect(result.image).toBeInstanceOf(Uint8Array);
    expect(state.reserve).toHaveBeenCalledWith(512 * 1024);
    expect(state.reserve.mock.invocationCallOrder[0]).toBeLessThan(state.page.screenshot.mock.invocationCallOrder[0]!);
    expect(state.page.screenshot).toHaveBeenCalledWith(expect.objectContaining({ clip: expect.any(Object), fullPage: false }));
  });

  it.each([
    ["accept_all", "Accept all cookies"],
    ["withdraw", "Withdraw consent"],
    ["reject_optional", "Reject optional cookies"],
  ] as const)("captures a consent panel for the requested %s action", async (requiredIntent, actionName) => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: actionName }, properties: [{ name: "disabled", value: { value: false } }] },
    ] });

    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent });

    expect(result.status).toBe("ready");
    if (result.status === "ready") {
      expect(result.prompt.requiredIntent).toBe(requiredIntent);
      expect(result.prompt.controls).toContainEqual(expect.objectContaining({ name: actionName, enabled: true }));
    }
  });

  it.each([
    ["accept_all", "Reject all cookies"],
    ["withdraw", "Manage preferences"],
    ["reject_optional", "Accept optional cookies"],
  ] as const)("does not capture a panel with no enabled control for %s", async (requiredIntent, actionName) => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: actionName }, properties: [{ name: "disabled", value: { value: false } }] },
    ] });

    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent });

    expect(result).toMatchObject({ status: "unavailable", causeCode: "consent_capture_unavailable" });
    expect(state.page.screenshot).not.toHaveBeenCalled();
  });

  it("returns a safe no-image prompt on screenshot failure and does not lose consent context", async () => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" }, properties: [{ name: "disabled", value: { value: false } }] },
    ] });
    state.page.screenshot.mockRejectedValue(new Error("private page error"));
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") return;
    expect(result.prompt?.imageAvailable).toBe(false);
    expect(result.prompt?.controls[0]?.name).toBe("Reject all");
    expect(JSON.stringify(result)).not.toContain("private page error");
  });

  it.each([
    ["generic region alone is not consent", [{ nodeId: "1", role: { value: "region" }, name: { value: "Preferences" }, childIds: ["2"] }, { nodeId: "2", role: { value: "button" }, name: { value: "Continue" } }]],
    ["ambiguous consent dialogs fail closed", [{ nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["3"] }, { nodeId: "2", role: { value: "dialog" }, name: { value: "Privacy consent" }, childIds: ["4"] }, { nodeId: "3", role: { value: "button" }, name: { value: "Reject all" } }, { nodeId: "4", role: { value: "button" }, name: { value: "Reject all" } }]],
  ])("rejects unsafe candidate: %s", async (_label, nodes) => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("unavailable");
    expect(state.page.screenshot).not.toHaveBeenCalled();
  });

  it("falls back to one explicitly named region when no dialog is eligible", async () => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Continue" } },
      { nodeId: "3", role: { value: "region" }, name: { value: "Cookie preferences" }, childIds: ["4"] },
      { nodeId: "4", role: { value: "button" }, name: { value: "Reject all" } },
    ] });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("ready");
  });

  it.each([
    ["extra fields are rejected", [{ nodeId: "1", ignored: false, role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"], rawText: "secret" }, { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } }]],
    ["duplicate AX ids are rejected", [{ nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["1"] }, { nodeId: "1", role: { value: "button" }, name: { value: "Reject all" } }]],
    ["invalid disabled values are rejected", [{ nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] }, { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" }, properties: [{ name: "disabled", value: { value: "false" } }] }]],
    ["unexpected disabled value fields are rejected", [{ nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] }, { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" }, properties: [{ name: "disabled", value: { value: false, secret: "private" } }] }]],
    ["oversized raw source fields are rejected", [{ nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, description: "x".repeat(16_385) }]],
  ])("rejects unsafe AX projection: %s", async (_label, nodes) => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result).toMatchObject({ status: "unavailable", causeCode: "consent_capture_ax_limit" });
    expect(state.page.screenshot).not.toHaveBeenCalled();
  });

  it("fails closed without image when text inspection exceeds its bound", async () => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } },
    ] });
    (state.consent as unknown as { evaluate: () => Promise<unknown> }).evaluate = async () => ({ safe: false, markCount: 0 });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result).toMatchObject({ status: "unavailable", causeCode: "consent_capture_unavailable", prompt: { imageAvailable: false } });
    expect(state.page.screenshot).not.toHaveBeenCalled();
  });

  it("rejects an AX tree above the node cap before projection", async () => {
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes: Array.from({ length: 4_097 }, (_, index) => ({ nodeId: `node-${index}`, role: { value: "generic" }, name: { value: "" } })) });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result).toMatchObject({ status: "unavailable", causeCode: "consent_capture_ax_limit" });
    expect(state.page.screenshot).not.toHaveBeenCalled();
  });

  it("does not request a screenshot if the target is off-screen, too large, or reservation fails", async () => {
    const nodes = [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } },
    ];
    for (const box of [
      { x: -1, y: 0, width: 200, height: 100 },
      { x: 0, y: 0, width: 800, height: 601 },
    ]) {
      const state = fixture({ box });
      state.session.send.mockResolvedValue({ nodes });
      const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
      expect(result.status).toBe("unavailable");
      expect(state.page.screenshot).not.toHaveBeenCalled();
    }
    const state = fixture();
    state.session.send.mockResolvedValue({ nodes });
    state.reserve.mockImplementation(() => { throw new Error("budget full"); });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("unavailable");
    expect(state.page.screenshot).not.toHaveBeenCalled();
  });

  it("rejects an AX/DOM mismatch and a disabled rejection control", async () => {
    for (const options of [{ buttonCount: 0 }, { disabled: true }]) {
      const state = fixture(options);
      state.session.send.mockResolvedValue({ nodes: [
        { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
        { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" }, properties: [{ name: "disabled", value: { value: options.disabled === true } }] },
      ] });
      const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
      expect(result.status).toBe("unavailable");
      expect(state.page.screenshot).not.toHaveBeenCalled();
    }
  });

  it("accepts a fully visible candidate at exactly 60% of the viewport", async () => {
    const state = fixture({ box: { x: 0, y: 0, width: 600, height: 800 } });
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } },
    ] });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("ready");
  });

  it("keeps a visible disabled choice in the prompt with enabled false", async () => {
    const state = fixture();
    (state.consent as unknown as { getByRole: (role: string, options?: { name?: string }) => unknown }).getByRole = (role: string, options?: { name?: string }) => locator({
      count: async () => 1,
      all: async () => [control(options?.name ?? "Reject all", options?.name === "Accept optional")],
    });
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2", "3"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } },
      { nodeId: "3", role: { value: "button" }, name: { value: "Accept optional" }, properties: [{ name: "disabled", value: { value: true } }] },
    ] });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("ready");
    if (result.status === "ready") expect(result.prompt.controls).toContainEqual(expect.objectContaining({ name: "Accept optional", enabled: false }));
  });

  it("wipes and discards an image larger than the fixed image quota", async () => {
    const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...new Uint8Array(512 * 1024)]);
    const state = fixture({ image: bytes });
    state.session.send.mockResolvedValue({ nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } },
    ] });
    const result = await capturePublicAuditConsentEvidenceV2({ ...state, promptId, requiredIntent: "reject_all" });
    expect(result.status).toBe("unavailable");
    expect(bytes.every((byte) => byte === 0)).toBe(true);
  });

  it("captures a local synthetic Chromium consent panel and passes PII masks to Playwright", async ({ skip }) => {
    let browser: Awaited<ReturnType<typeof chromium.launch>>;
    try { browser = await chromium.launch({ headless: true }); }
    catch (error) {
      if (String(error).includes("MachPortRendezvousServer") && String(error).includes("Permission denied")) skip("host sandbox blocks local Chromium process creation");
      throw error;
    }
    try {
      const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
      const screenshot = vi.spyOn(page, "screenshot");
      const session = await page.context().newCDPSession(page);
      const reserve = vi.fn();
      await page.setContent(`<section role="dialog" aria-label="Cookie consent" style="position:fixed;left:20px;top:20px;width:400px;height:200px;background-color:rgba(255,255,255,.7);overflow:hidden"><p>We use cookies to improve your experience.</p><button>Reject all</button></section>`);
      const transparent = await capturePublicAuditConsentEvidenceV2({ page: page as never, session: session as never, promptId, requiredIntent: "reject_all", reserve });
      expect(transparent.status).toBe("unavailable");
      if (transparent.status === "unavailable") expect(transparent.prompt?.imageAvailable).toBe(false);
      expect(screenshot).not.toHaveBeenCalled();

      await page.setContent(`<section role="dialog" aria-label="Cookie consent" style="position:fixed;left:20px;top:20px;width:400px;height:200px;background-color:rgb(255,255,255);backdrop-filter:blur(4px)"><button>Reject all</button></section>`);
      const blurred = await capturePublicAuditConsentEvidenceV2({ page: page as never, session: session as never, promptId, requiredIntent: "reject_all", reserve });
      expect(blurred.status).toBe("unavailable");
      if (blurred.status === "unavailable") expect(blurred.prompt?.imageAvailable).toBe(false);
      expect(screenshot).not.toHaveBeenCalled();

      await page.setContent(`<section role="dialog" aria-label="Cookie consent" style="position:fixed;left:20px;top:20px;width:400px;height:200px;background-color:rgb(255,255,255)"><p>${"x".repeat(2_049)}</p><button>Reject all</button></section>`);
      const tooMuchText = await capturePublicAuditConsentEvidenceV2({ page: page as never, session: session as never, promptId, requiredIntent: "reject_all", reserve });
      expect(tooMuchText.status).toBe("unavailable");
      if (tooMuchText.status === "unavailable") expect(tooMuchText.prompt?.imageAvailable).toBe(false);
      expect(screenshot).not.toHaveBeenCalled();

      await page.setContent(`<style>section::before{content:"generated sensitive text"}</style><section role="dialog" aria-label="Cookie consent" style="position:fixed;left:20px;top:20px;width:400px;height:200px;background-color:rgb(255,255,255)"><button>Reject all</button></section>`);
      const pseudoText = await capturePublicAuditConsentEvidenceV2({ page: page as never, session: session as never, promptId, requiredIntent: "reject_all", reserve });
      expect(pseudoText.status).toBe("unavailable");
      if (pseudoText.status === "unavailable") expect(pseudoText.prompt?.imageAvailable ?? false).toBe(false);
      expect(screenshot).not.toHaveBeenCalled();

      await page.setContent(`<section role="dialog" aria-label="Cookie consent" style="position:fixed;left:20px;top:20px;width:400px;height:200px;background-color:rgb(255,255,255);overflow:hidden"><p>We use cookies to improve your experience.</p><span>Contact jane@example.test</span><input value="private form data"><button>Reject all</button><button disabled>Accept optional</button></section>`);
      const result = await capturePublicAuditConsentEvidenceV2({
        page: page as never,
        session: session as never,
        promptId,
        requiredIntent: "reject_all",
        reserve,
      });
      expect(result.status, JSON.stringify(result)).toBe("ready");
      expect(reserve).toHaveBeenCalledWith(512 * 1024);
      expect(screenshot).toHaveBeenCalledOnce();
      const screenshotOptions = screenshot.mock.calls[0]?.[0];
      expect(screenshotOptions?.mask?.length).toBeGreaterThan(1);
      expect(await page.locator("[data-public-audit-mask]").count()).toBe(0);
      if (result.status === "ready") {
        expect(result.prompt.imageAvailable).toBe(true);
        expect(result.prompt.controls).toContainEqual(expect.objectContaining({ name: "Accept optional", enabled: false }));
        expect(result.image[0]).toBe(137);
        const piiBox = await page.locator("span").boundingBox();
        expect(piiBox).not.toBeNull();
        const pixel = await page.evaluate(async ({ png, x, y }) => new Promise<number[]>((resolve, reject) => {
          const image = new Image();
          image.onerror = () => reject(new Error("synthetic_png_decode_failed"));
          image.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const context = canvas.getContext("2d");
            if (!context) { reject(new Error("synthetic_canvas_unavailable")); return; }
            context.drawImage(image, 0, 0);
            resolve(Array.from(context.getImageData(x, y, 1, 1).data));
          };
          image.src = `data:image/png;base64,${png}`;
        }), { png: Buffer.from(result.image).toString("base64"), x: Math.floor(piiBox!.x - 20 + piiBox!.width / 2), y: Math.floor(piiBox!.y - 20 + piiBox!.height / 2) });
        expect(pixel).toEqual([0, 0, 0, 255]);
      }
      await session.detach();
    } finally {
      await browser.close();
    }
  }, 30_000);
});

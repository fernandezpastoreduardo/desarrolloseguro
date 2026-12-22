import type { Browser, BrowserContext } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_STAGE_LOAD_VIEWPORT,
  OBSERVATION_CONTEXT_OPTIONS,
  createGatedObservationContext,
} from "./public-audit-v2-browser-context.js";

vi.mock("./privacy-browser-request-recorder.js", () => ({
  installRequestGate: vi.fn(async () => undefined),
}));

const gate = {} as never;
const ledger = {} as never;

function fakeBrowser() {
  const context = { close: vi.fn(async () => undefined) } as unknown as BrowserContext;
  const newContext = vi.fn(async (...args: unknown[]) => { void args; return context; });
  return { browser: { newContext } as unknown as Browser, newContext };
}

describe("createGatedObservationContext viewport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("the consent-stage viewport is 1350x940", () => {
    expect(CONSENT_STAGE_LOAD_VIEWPORT).toEqual({ width: 1350, height: 940 });
  });

  it("without a viewport the context options are exactly the observation defaults (no viewport key)", async () => {
    const { browser, newContext } = fakeBrowser();
    await createGatedObservationContext(browser, { gate, ledger, onBlocked: () => undefined });
    expect(newContext).toHaveBeenCalledWith({ ...OBSERVATION_CONTEXT_OPTIONS });
    expect(newContext.mock.calls[0]?.[0]).not.toHaveProperty("viewport");
  });

  it("with a viewport the context is created with it and keeps the security options", async () => {
    const { browser, newContext } = fakeBrowser();
    await createGatedObservationContext(browser, {
      viewport: CONSENT_STAGE_LOAD_VIEWPORT,
      gate,
      ledger,
      onBlocked: () => undefined,
    });
    expect(newContext).toHaveBeenCalledWith({ ...OBSERVATION_CONTEXT_OPTIONS, viewport: { width: 1350, height: 940 } });
  });
});

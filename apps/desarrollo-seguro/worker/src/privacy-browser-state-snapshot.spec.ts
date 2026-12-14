import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrowserContext, Page } from "playwright";
import {
  captureCookies,
  capturePolicyLinkStateSnapshot,
  captureStateSnapshot,
  captureStorageKeys,
  MAX_RECORDED_NAMES,
} from "./privacy-browser-state-snapshot.js";
import { MAX_PHASE_SNAPSHOT_NAMES } from "./privacy-phase-snapshot-policy.js";

const originalGlobals = new Map<string, PropertyDescriptor | undefined>();

function setGlobal(name: string, value: unknown): void {
  if (!originalGlobals.has(name)) originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, { configurable: true, value });
}

afterEach(() => {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  originalGlobals.clear();
});

function storage(values: string[]) {
  return {
    get length() { return values.length; },
    key(index: number) { return values[index] ?? null; },
  };
}

function installBrowserGlobals(overrides: Record<string, unknown> = {}) {
  setGlobal("localStorage", storage(["local-key"]));
  setGlobal("sessionStorage", storage(["session-key"]));
  setGlobal("indexedDB", { databases: async () => [{ name: "database-key" }] });
  setGlobal("caches", { keys: async () => ["cache-key"] });
  setGlobal("window", { name: "secret-window-name" });
  for (const [name, value] of Object.entries(overrides)) setGlobal(name, value);
}

function makePage(frameSpecs: Array<{ url: string; result?: unknown; error?: Error }>) {
  const frames = frameSpecs.map(({ url, result, error }) => ({
    url: () => url,
    evaluate: vi.fn(async (operation: () => Promise<unknown>) => {
      if (error) throw error;
      if (result !== undefined) return result;
      return operation();
    }),
  }));
  return { page: { frames: () => frames } as unknown as Page, frames };
}

describe("privacy browser state snapshots", () => {
  it("captures cookie metadata only and reports read failures as incomplete", async () => {
    const context = { cookies: vi.fn(async () => [{ name: "session", value: "secret", domain: ".Example.com", secure: true, httpOnly: true }]) } as unknown as BrowserContext;
    await expect(captureCookies(context)).resolves.toEqual({
      items: [{ name: "session", domain: "example.com", secure: true, httpOnly: true }],
      complete: true,
    });
    const failed = { cookies: vi.fn(async () => { throw new Error("private"); }) } as unknown as BrowserContext;
    await expect(captureCookies(failed)).resolves.toEqual({ items: [], complete: false });
  });

  it("reads the supported storage APIs without returning stored values", async () => {
    installBrowserGlobals();
    const { page } = makePage([{ url: "https://www.example.com/" }]);

    const result = await captureStorageKeys(page);
    expect(result).toEqual({
      items: [
        { name: "local-key", domain: "www.example.com", kind: "local" },
        { name: "session-key", domain: "www.example.com", kind: "session" },
        { name: "database-key", domain: "www.example.com", kind: "indexeddb" },
        { name: "cache-key", domain: "www.example.com", kind: "cache" },
        { name: "window.name", domain: "www.example.com", kind: "window-name" },
      ], complete: true,
    });
    expect(JSON.stringify(result)).not.toContain("secret-window-name");
    expect(JSON.stringify(result)).not.toContain("secret-storage-value");
  });

  it("skips non-HTTP frames without lowering coverage and marks failed HTTP frames incomplete", async () => {
    installBrowserGlobals();
    const { page, frames } = makePage([
      { url: "about:blank", error: new Error("must be skipped") },
      { url: "https://example.com/", error: new Error("frame read failed") },
    ]);
    await expect(captureStorageKeys(page)).resolves.toEqual({ items: [], complete: false });
    expect(frames[0].evaluate).not.toHaveBeenCalled();
  });

  it("honors the inventory limit and computes completeness before filtering names", async () => {
    const cookies = Array.from({ length: MAX_RECORDED_NAMES + 1 }, (_, index) => ({
      name: index === 0 ? "contains spaces" : `cookie-${index}`,
      value: "never returned",
      domain: "example.com",
      secure: false,
      httpOnly: false,
    }));
    const context = { cookies: async () => cookies } as unknown as BrowserContext;
    const { page } = makePage([]);
    const snapshot = await captureStateSnapshot(context, page, 123, MAX_PHASE_SNAPSHOT_NAMES);
    expect(snapshot.capturedAtMs).toBe(123);
    expect(snapshot.cookies).toHaveLength(MAX_PHASE_SNAPSHOT_NAMES - 1);
    expect(snapshot.cookieReadComplete).toBe(false);
  });

  it("keeps policy-link cookie attributes and the phase capture time", async () => {
    const context = { cookies: async () => [{ name: "prefs", value: "secret", domain: "..example.com", secure: true, httpOnly: false, sameSite: "Lax", expires: 2_000 }] } as unknown as BrowserContext;
    const { page } = makePage([]);
    await expect(capturePolicyLinkStateSnapshot(context, page, 45)).resolves.toMatchObject({
      capturedAtMs: 45,
      cookies: [{ name: "prefs", domain: "example.com", sameSite: "Lax", expiresAtUnixSeconds: 2_000 }],
      cookieReadComplete: true,
      storageReadComplete: true,
    });
  });
});

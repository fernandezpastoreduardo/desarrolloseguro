import type { BrowserContext, Page } from "playwright";
import { describe, expect, it } from "vitest";
import { readStableBrowserState } from "./public-audit-v2-browser-stable-state.js";

/** Página y contexto sintéticos: la clave aparece a partir de la lectura número `appearsAtRead`. */
function fakeBrowser(appearsAtRead: number | null) {
  let reads = 0;
  const frame = {
    url: () => "https://example.org/",
    evaluate: async () => {
      reads += 1;
      return { localKeys: appearsAtRead !== null && reads >= appearsAtRead ? ["grumphya-theme"] : [], sessionKeys: [], indexedDbNames: [] };
    },
  };
  const page = { frames: () => [frame], mainFrame: () => frame } as unknown as Page;
  const context = { cookies: async () => [] } as unknown as BrowserContext;
  return { page, context, readCount: () => reads };
}

const options = (overrides: Partial<{ intervalMs: number; maxWaitMs: number }> = {}) => ({
  intervalMs: 5, maxWaitMs: 200, signal: new AbortController().signal, ...overrides,
});

describe("readStableBrowserState", () => {
  it("returns after four equal reads when nothing changes", async () => {
    const { page, context, readCount } = fakeBrowser(null);
    const state = await readStableBrowserState(page, context, { discardedEntries: 0, unreadEntries: 0 }, options());
    expect(state).toMatchObject({ stable: true, webStorage: [] });
    expect(readCount()).toBe(4);
  });

  it("waits for a key written late and returns it once the state stops changing", async () => {
    const { page, context } = fakeBrowser(3);
    const state = await readStableBrowserState(page, context, { discardedEntries: 0, unreadEntries: 0 }, options());
    expect(state.stable).toBe(true);
    expect(state.webStorage.map((entry) => entry.keyName)).toEqual(["grumphya-theme"]);
  });

  it("gives up at the maximum wait and says the state was still changing", async () => {
    let n = 0;
    const frame = { url: () => "https://example.org/", evaluate: async () => ({ localKeys: [`k${n++}`], sessionKeys: [], indexedDbNames: [] }) };
    const page = { frames: () => [frame], mainFrame: () => frame } as unknown as Page;
    const context = { cookies: async () => [] } as unknown as BrowserContext;
    const state = await readStableBrowserState(page, context, { discardedEntries: 0, unreadEntries: 0 }, options({ maxWaitMs: 30 }));
    expect(state.stable).toBe(false);
  });
});

import type { BrowserContext, Page } from "playwright";
import type { FirstEntryPolicyLinkVisit } from "@desarrolloseguro/core";
import { MAX_PHASE_SNAPSHOT_NAMES, type PrivacyBrowserStateSnapshot } from "./privacy-phase-snapshot-policy.js";
import {
  projectOrdinaryCookies,
  projectPolicyLinkCookies,
  projectStorageFrames,
  type RawStorageFrame,
} from "./privacy-browser-snapshot-projection.js";
import type { PrivacyBrowserFlowObservation } from "./privacy-browser-observer.js";
import { safeHostname } from "./privacy-browser-hostname.js";

export const MAX_RECORDED_NAMES = 200;

export async function captureStateSnapshot(
  context: BrowserContext,
  page: Page,
  capturedAtMs: number,
  maxNames = MAX_PHASE_SNAPSHOT_NAMES,
): Promise<PrivacyBrowserStateSnapshot> {
  const [cookies, storage] = await Promise.all([captureCookies(context, maxNames), captureStorageKeys(page, maxNames)]);
  return {
    capturedAtMs,
    cookies: cookies.items,
    storageKeys: storage.items,
    cookieReadComplete: cookies.complete,
    storageReadComplete: storage.complete,
  };
}

export async function capturePolicyLinkStateSnapshot(
  context: BrowserContext,
  page: Page,
  capturedAtMs: number,
): Promise<NonNullable<FirstEntryPolicyLinkVisit["afterNavigation"]>> {
  let cookies: NonNullable<FirstEntryPolicyLinkVisit["afterNavigation"]>["cookies"] = [];
  let cookieReadComplete: boolean;
  try {
    const captured = await context.cookies();
    const projection = projectPolicyLinkCookies(captured, MAX_RECORDED_NAMES);
    cookieReadComplete = projection.complete;
    cookies = projection.items;
  } catch {
    cookieReadComplete = false;
  }
  const storage = await captureStorageKeys(page, MAX_RECORDED_NAMES);
  return {
    capturedAtMs,
    cookies,
    storageKeys: storage.items,
    cookieReadComplete,
    storageReadComplete: storage.complete,
  };
}

export async function captureCookies(
  context: BrowserContext,
  maxNames = MAX_RECORDED_NAMES,
): Promise<{ items: PrivacyBrowserFlowObservation["cookiesAfterChoice"]; complete: boolean }> {
  try {
    return projectOrdinaryCookies(await context.cookies(), maxNames);
  } catch {
    return { items: [], complete: false };
  }
}

export async function captureStorageKeys(
  page: Page,
  maxNames = MAX_RECORDED_NAMES,
): Promise<{ items: PrivacyBrowserFlowObservation["storageKeysAfterChoice"]; complete: boolean }> {
  const frames: RawStorageFrame[] = [];
  let initialComplete = true;
  for (const frame of page.frames()) {
    const domain = safeHostname(frame.url());
    if (!domain) continue;
    try {
      const result = await frame.evaluate(async () => {
        const entries: Array<{ name: string; kind: "local" | "session" | "indexeddb" | "cache" | "window-name" }> = [];
        let frameComplete = true;
        try {
          for (let index = 0; index < localStorage.length; index += 1) {
            const name = localStorage.key(index);
            if (name) entries.push({ name, kind: "local" });
          }
          for (let index = 0; index < sessionStorage.length; index += 1) {
            const name = sessionStorage.key(index);
            if (name) entries.push({ name, kind: "session" });
          }
        } catch {
          frameComplete = false;
        }
        try {
          if (typeof indexedDB.databases !== "function") frameComplete = false;
          else for (const database of await indexedDB.databases()) {
            if (database.name) entries.push({ name: database.name, kind: "indexeddb" });
          }
        } catch {
          frameComplete = false;
        }
        try {
          if (typeof caches?.keys !== "function") frameComplete = false;
          else for (const cacheName of await caches.keys()) entries.push({ name: cacheName, kind: "cache" });
        } catch {
          frameComplete = false;
        }
        if (window.name) entries.push({ name: "window.name", kind: "window-name" });
        return { entries, complete: frameComplete };
      });
      frames.push({ domain, entries: result.entries, complete: result.complete });
    } catch {
      initialComplete = false;
    }
  }
  return projectStorageFrames(frames, maxNames, initialComplete);
}

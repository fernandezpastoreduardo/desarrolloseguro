import { describe, expect, it } from "vitest";
import {
  limitPhaseSnapshot,
  MAX_PHASE_SNAPSHOT_NAMES,
  type PrivacyBrowserStateSnapshot,
} from "./privacy-phase-snapshot-policy.js";

function makeSnapshot(overrides: Partial<PrivacyBrowserStateSnapshot> = {}): PrivacyBrowserStateSnapshot {
  return {
    capturedAtMs: 42,
    cookies: [],
    storageKeys: [],
    cookieReadComplete: true,
    storageReadComplete: true,
    ...overrides,
  };
}

describe("limitPhaseSnapshot", () => {
  it("preserves arrays at and below the phase cap and keeps completeness", () => {
    for (const count of [0, MAX_PHASE_SNAPSHOT_NAMES - 1, MAX_PHASE_SNAPSHOT_NAMES]) {
      const cookies = Array.from({ length: count }, (_, index) => ({
        name: `cookie-${index}`,
        domain: "example.test",
        secure: true,
        httpOnly: false,
      }));
      const storageKeys = Array.from({ length: count }, (_, index) => ({
        name: `storage-${index}`,
        domain: "example.test",
        kind: "local" as const,
      }));
      const snapshot = makeSnapshot({ cookies, storageKeys });
      const inputBefore = { ...snapshot, cookies: [...cookies], storageKeys: [...storageKeys] };
      const result = limitPhaseSnapshot(snapshot);

      expect(result.cookies).toEqual(cookies);
      expect(result.storageKeys).toEqual(storageKeys);
      expect(result.cookieReadComplete).toBe(true);
      expect(result.storageReadComplete).toBe(true);
      expect(result.capturedAtMs).toBe(42);
      expect(result).not.toBe(snapshot);
      expect(snapshot).toEqual(inputBefore);
      expect(snapshot.cookies).toBe(cookies);
      expect(snapshot.storageKeys).toBe(storageKeys);
    }
  });

  it("truncates each collection independently and marks only its overflowing read incomplete", () => {
    const cookies = Array.from({ length: MAX_PHASE_SNAPSHOT_NAMES + 1 }, (_, index) => ({
      name: `cookie-${index}`,
      domain: "example.test",
      secure: false,
      httpOnly: true,
    }));
    const storageKeys = [{ name: "session-key", domain: "example.test", kind: "session" as const }];
    const result = limitPhaseSnapshot(makeSnapshot({ cookies, storageKeys }));

    expect(result.cookies).toEqual(cookies.slice(0, MAX_PHASE_SNAPSHOT_NAMES));
    expect(result.storageKeys).toEqual(storageKeys);
    expect(result.cookieReadComplete).toBe(false);
    expect(result.storageReadComplete).toBe(true);
  });

  it("marks an independently overflowing storage-key read incomplete without mutating its input", () => {
    const cookies = [{ name: "session", domain: "example.test", secure: true, httpOnly: true }];
    const storageKeys = Array.from({ length: MAX_PHASE_SNAPSHOT_NAMES + 1 }, (_, index) => ({
      name: `storage-${index}`,
      domain: "example.test",
      kind: "indexeddb" as const,
    }));
    const snapshot = makeSnapshot({ cookies, storageKeys });
    const inputBefore = { ...snapshot, cookies: [...cookies], storageKeys: [...storageKeys] };
    const result = limitPhaseSnapshot(snapshot);

    expect(result.cookies).toEqual(cookies);
    expect(result.storageKeys).toEqual(storageKeys.slice(0, MAX_PHASE_SNAPSHOT_NAMES));
    expect(result.cookieReadComplete).toBe(true);
    expect(result.storageReadComplete).toBe(false);
    expect(snapshot).toEqual(inputBefore);
    expect(snapshot.cookies).toBe(cookies);
    expect(snapshot.storageKeys).toBe(storageKeys);
  });

  it("preserves incomplete source flags even when the arrays fit", () => {
    const result = limitPhaseSnapshot(makeSnapshot({ cookieReadComplete: false, storageReadComplete: false }));
    expect(result.cookieReadComplete).toBe(false);
    expect(result.storageReadComplete).toBe(false);
  });
});

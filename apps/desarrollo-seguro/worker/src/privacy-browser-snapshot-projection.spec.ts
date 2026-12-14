import { describe, expect, it } from "vitest";
import {
  projectOrdinaryCookies,
  projectPolicyLinkCookies,
  projectStorageFrames,
  safePrivacySnapshotName,
} from "./privacy-browser-snapshot-projection.js";

describe("privacy browser snapshot projection", () => {
  it("sanitizes only approved names without changing valid values", () => {
    expect(safePrivacySnapshotName("_ga:session+v1@example.test")).toBe("_ga:session+v1@example.test");
    expect(safePrivacySnapshotName("cookie value")).toBe("");
    expect(safePrivacySnapshotName("x".repeat(101))).toBe("");
  });

  it("normalizes ordinary cookie domains by removing one leading dot", () => {
    const result = projectOrdinaryCookies([
      { name: "_ga", domain: ".Example.COM", secure: true, httpOnly: false },
      { name: "", domain: "example.com", secure: false, httpOnly: false },
      { name: "valid", domain: "..example.com", secure: false, httpOnly: false },
    ], 10);

    expect(result).toEqual({
      items: [
        { name: "_ga", domain: "example.com", secure: true, httpOnly: false },
        { name: "valid", domain: ".example.com", secure: false, httpOnly: false },
      ],
      complete: true,
    });
  });

  it("uses the raw cookie count for completeness before filtering and truncation", () => {
    const result = projectOrdinaryCookies([
      { name: "bad name", domain: ".example.com", secure: false, httpOnly: false },
      { name: "cookie-2", domain: ".example.com", secure: false, httpOnly: false },
      { name: "cookie-3", domain: ".example.com", secure: false, httpOnly: false },
    ], 2);

    expect(result.items).toEqual([
      { name: "cookie-2", domain: "example.com", secure: false, httpOnly: false },
    ]);
    expect(result.complete).toBe(false);
  });

  it("preserves policy-cookie metadata, removes every leading dot, and filters empty sanitized values", () => {
    const result = projectPolicyLinkCookies([
      { name: "policy", domain: "...Example.COM", secure: true, httpOnly: true, sameSite: "Strict", expires: 42 },
      { name: "legacy", domain: ".example.com", secure: false, httpOnly: false, sameSite: "", expires: -1 },
      { name: "bad name", domain: ".example.com", secure: false, httpOnly: false },
      { name: "valid", domain: "bad domain", secure: false, httpOnly: false },
    ], 10);

    expect(result).toEqual({
      items: [
        { name: "policy", domain: "example.com", secure: true, httpOnly: true, sameSite: "Strict", expiresAtUnixSeconds: 42 },
        { name: "legacy", domain: "example.com", secure: false, httpOnly: false, sameSite: "unspecified", expiresAtUnixSeconds: null },
      ],
      complete: true,
    });
  });

  it("keeps storage frame order and duplicates while omitting invalid names and domains", () => {
    const result = projectStorageFrames([
      { domain: "example.com", complete: true, entries: [
        { name: "same", kind: "local" },
        { name: "same", kind: "session" },
        { name: "bad name", kind: "cache" },
      ] },
      { domain: "invalid domain", complete: true, entries: [{ name: "hidden", kind: "indexeddb" }] },
    ], 10);

    expect(result).toEqual({
      items: [
        { name: "same", domain: "example.com", kind: "local" },
        { name: "same", domain: "example.com", kind: "session" },
      ],
      complete: true,
    });
  });

  it("marks storage incomplete on frame read errors or overflow and limits the returned inventory", () => {
    const entries = Array.from({ length: 3 }, (_, index) => ({ name: `key-${index}`, kind: "local" as const }));
    expect(projectStorageFrames([{ domain: "example.com", complete: false, entries: [] }], 2).complete).toBe(false);
    expect(projectStorageFrames([{ domain: "example.com", complete: true, entries }], 2)).toEqual({
      items: entries.slice(0, 2).map(({ name, kind }) => ({ name, domain: "example.com", kind })),
      complete: false,
    });
  });
});

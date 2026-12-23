import type { Cookie, Frame, Page } from "playwright";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectCookies, readWebStorage, BrowserObservationError } from "./public-audit-v2-browser-state-readers.js";
import { MAX_COOKIES, MAX_STORAGE_KEYS } from "./public-audit-v2-browser-observation-types.js";

function cookie(overrides: Partial<Cookie> & { name: string; domain: string }): Cookie {
  return {
    value: "secret-value-must-not-leave",
    path: "/",
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: "Lax",
    ...overrides,
  } as Cookie;
}

type StorageStats = { keyCalls: number; lengthReads: number };

/** Almacenamiento simulado: `length` y `key(i)` cuentan las llamadas para comprobar que el recorrido está acotado. */
function fakeStorage(keys: string[], stats: StorageStats) {
  return {
    get length(): number {
      stats.lengthReads += 1;
      return keys.length;
    },
    key(index: number): string | null {
      stats.keyCalls += 1;
      return keys[index] ?? null;
    },
  };
}

/**
 * Frame de prueba: ejecuta la función real que viaja a la página, con `localStorage`, `sessionStorage` e `indexedDB`
 * simulados como globales. Así se prueba el código de página y no una respuesta fija.
 */
function frame(url: string, storage: { localKeys?: string[]; sessionKeys?: string[]; indexedDbNames?: Array<string | null> } | Error, stats: StorageStats = { keyCalls: 0, lengthReads: 0 }): Frame {
  return {
    url: () => url,
    evaluate: async (fn: (arg: number) => unknown, arg: number) => {
      if (storage instanceof Error) throw storage;
      vi.stubGlobal("localStorage", fakeStorage(storage.localKeys ?? [], stats));
      vi.stubGlobal("sessionStorage", fakeStorage(storage.sessionKeys ?? [], stats));
      vi.stubGlobal("indexedDB", {
        databases: async () => (storage.indexedDbNames ?? []).map((name) => ({ name })),
      });
      return fn(arg);
    },
  } as unknown as Frame;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function page(frames: Frame[]): Page {
  return { frames: () => frames } as unknown as Page;
}

describe("projectCookies", () => {
  it("projects only metadata and never carries the cookie value", () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const [projected] = projectCookies([cookie({ name: "sid", domain: ".Example.ORG", secure: true, httpOnly: true, sameSite: "Strict", expires: 2_000_000_000 })], counter);

    expect(projected).toEqual({
      name: "sid", domain: "example.org", secure: true, httpOnly: true, sameSite: "strict", session: false, setBy: "unknown",
    });
    expect(JSON.stringify(projected)).not.toContain("secret-value-must-not-leave");
    expect(counter.discardedEntries).toBe(0);
  });

  it.each([
    ["Strict", "strict"],
    ["Lax", "lax"],
    ["None", "none"],
    [undefined, "unspecified"],
  ])("maps sameSite %j to %j", (sameSite, expected) => {
    const [projected] = projectCookies([cookie({ name: "a", domain: "example.org", sameSite: sameSite as Cookie["sameSite"] })], { discardedEntries: 0, unreadEntries: 0 });
    expect(projected?.sameSite).toBe(expected);
  });

  it.each([
    [-1, true],
    [undefined, true],
    [1_900_000_000, false],
  ])("marks expires %j as session=%s", (expires, session) => {
    const [projected] = projectCookies([cookie({ name: "a", domain: "example.org", expires: expires as number })], { discardedEntries: 0, unreadEntries: 0 });
    expect(projected?.session).toBe(session);
  });

  it("keeps the first of several entries with the same name and hostname and counts the rest as discarded", () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const projected = projectCookies([
      cookie({ name: "uid", domain: "example.org", path: "/a" }),
      cookie({ name: "uid", domain: ".example.org", path: "/b", secure: true }),
      cookie({ name: "uid", domain: "other.example.org" }),
    ], counter);

    expect(projected.map(({ domain, secure }) => ({ domain, secure }))).toEqual([
      { domain: "example.org", secure: false },
      { domain: "other.example.org", secure: false },
    ]);
    expect(counter.discardedEntries).toBe(1);
    // Un duplicado no pierde identidad: no es una entrada ilegible (spec 21).
    expect(counter.unreadEntries).toBe(0);
  });

  it("discards and counts an entry whose domain cannot be normalised as a hostname", () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const projected = projectCookies([cookie({ name: "bad", domain: "." }), cookie({ name: "ok", domain: "example.org" })], counter);

    expect(projected.map(({ name }) => name)).toEqual(["ok"]);
    expect(counter.discardedEntries).toBe(1);
    expect(counter.unreadEntries).toBe(1);
  });

  it("accepts exactly MAX_COOKIES entries and fails closed with a budget error beyond that", () => {
    const within = Array.from({ length: MAX_COOKIES }, (_, index) => cookie({ name: `c${index}`, domain: "example.org" }));
    expect(projectCookies(within, { discardedEntries: 0, unreadEntries: 0 })).toHaveLength(MAX_COOKIES);

    const beyond = [...within, cookie({ name: "overflow", domain: "example.org" })];
    expect(() => projectCookies(beyond, { discardedEntries: 0, unreadEntries: 0 })).toThrow(BrowserObservationError);
    try {
      projectCookies(beyond, { discardedEntries: 0, unreadEntries: 0 });
    } catch (error) {
      expect(error).toMatchObject({ failureCode: "request_budget_exceeded" });
    }
  });
});

describe("readWebStorage", () => {
  it("reads only key names and database names, per http(s) frame, with the frame hostname", async () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const entries = await readWebStorage(page([
      frame("https://www.example.org/home", { localKeys: ["theme"], sessionKeys: ["cart"], indexedDbNames: ["metrics-db"] }),
    ]), counter);

    expect(entries).toEqual([
      { storageKind: "local_storage", keyName: "theme", hostname: "www.example.org" },
      { storageKind: "session_storage", keyName: "cart", hostname: "www.example.org" },
      { storageKind: "indexed_db", keyName: "metrics-db", hostname: "www.example.org" },
    ]);
    expect(counter.discardedEntries).toBe(0);
  });

  it("ignores frames that are not http(s), such as about:blank or file:", async () => {
    const entries = await readWebStorage(page([
      frame("about:blank", { localKeys: ["ignored"] }),
      frame("file:///tmp/local.html", { localKeys: ["ignored"] }),
    ]), { discardedEntries: 0, unreadEntries: 0 });

    expect(entries).toEqual([]);
  });

  it("deduplicates the same key on the same host and counts the repeat as discarded", async () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const entries = await readWebStorage(page([
      frame("https://example.org/", { localKeys: ["k"] }),
      frame("https://example.org/other", { localKeys: ["k"] }),
      frame("https://sub.example.org/", { localKeys: ["k"] }),
    ]), counter);

    expect(entries.map(({ hostname }) => hostname)).toEqual(["example.org", "sub.example.org"]);
    expect(counter.discardedEntries).toBe(1);
    expect(counter.unreadEntries).toBe(0);
  });

  it("discards null or empty indexedDB database names without dropping the other databases", async () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const entries = await readWebStorage(page([
      frame("https://example.org/", { indexedDbNames: [null, "", "real-db"] }),
    ]), counter);

    expect(entries).toEqual([{ storageKind: "indexed_db", keyName: "real-db", hostname: "example.org" }]);
    expect(counter.discardedEntries).toBe(2);
    expect(counter.unreadEntries).toBe(2);
  });

  it("ignores a frame that cannot expose its storage and keeps reading the remaining frames", async () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const entries = await readWebStorage(page([
      frame("https://blocked.example.org/", new Error("sandboxed frame")),
      frame("https://example.org/", { localKeys: ["visible"] }),
    ]), counter);

    expect(entries).toEqual([{ storageKind: "local_storage", keyName: "visible", hostname: "example.org" }]);
    expect(counter.discardedEntries).toBe(1);
    expect(counter.unreadEntries).toBe(1);
  });

  it("fails closed with a budget error beyond MAX_STORAGE_KEYS", async () => {
    const keys = Array.from({ length: MAX_STORAGE_KEYS + 1 }, (_, index) => `key-${index}`);
    await expect(readWebStorage(page([frame("https://example.org/", { localKeys: keys })]), { discardedEntries: 0, unreadEntries: 0 }))
      .rejects.toMatchObject({ failureCode: "request_budget_exceeded" });
  });

  it("accepts exactly MAX_STORAGE_KEYS keys in total across local and session storage", async () => {
    const half = Math.floor(MAX_STORAGE_KEYS / 2);
    const localKeys = Array.from({ length: half }, (_, index) => `local-${index}`);
    const sessionKeys = Array.from({ length: MAX_STORAGE_KEYS - half }, (_, index) => `session-${index}`);
    const entries = await readWebStorage(page([frame("https://example.org/", { localKeys, sessionKeys })]), { discardedEntries: 0, unreadEntries: 0 });

    expect(entries).toHaveLength(MAX_STORAGE_KEYS);
  });

  it("stops enumerating a huge localStorage at MAX_STORAGE_KEYS + 1 keys and fails closed without materialising the rest", async () => {
    const total = 50_000;
    const localKeys = Array.from({ length: total }, (_, index) => `key-${index}`);
    const stats = { keyCalls: 0, lengthReads: 0 };

    await expect(readWebStorage(page([frame("https://example.org/", { localKeys }, stats)]), { discardedEntries: 0, unreadEntries: 0 }))
      .rejects.toMatchObject({ failureCode: "request_budget_exceeded" });
    expect(stats.keyCalls).toBe(MAX_STORAGE_KEYS + 1);
    expect(stats.lengthReads).toBe(2); // una lectura de longitud por almacenamiento (local y session), nunca por clave
  });

  it("stops enumerating a huge sessionStorage at the same cap when localStorage is empty", async () => {
    const sessionKeys = Array.from({ length: 50_000 }, (_, index) => `session-${index}`);
    const stats = { keyCalls: 0, lengthReads: 0 };

    await expect(readWebStorage(page([frame("https://example.org/", { sessionKeys }, stats)]), { discardedEntries: 0, unreadEntries: 0 }))
      .rejects.toMatchObject({ failureCode: "request_budget_exceeded" });
    expect(stats.keyCalls).toBe(MAX_STORAGE_KEYS + 1);
  });

  it("reads a small storage with one key() call per key and one length read", async () => {
    const stats = { keyCalls: 0, lengthReads: 0 };
    const entries = await readWebStorage(page([frame("https://example.org/", { localKeys: ["a", "b"] }, stats)]), { discardedEntries: 0, unreadEntries: 0 });

    expect(entries.map(({ keyName }) => keyName)).toEqual(["a", "b"]);
    expect(stats.keyCalls).toBe(2);
    expect(stats.lengthReads).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import {
  MAX_STORED_VALUE_CHARS,
  MAX_STORED_VALUES,
  collectStorageValues,
  selectStoredIdentifierValues,
} from "./public-audit-v2-cookieless-stored-values.js";

const BOUNDS = { minLength: 8, maxChars: MAX_STORED_VALUE_CHARS, maxValues: MAX_STORED_VALUES };
const VALID = "identifier-value-1234";

/** Storage sintético: solo implementa la interfaz que usa la lectura; `reads` cuenta las llamadas a `key`. */
function fakeStorage(entries: Record<string, string>, options: { length?: number; failingKeys?: Set<string> } = {}) {
  const keys = Object.keys(entries);
  const counter = { reads: 0 };
  const storage = {
    get length() {
      return options.length ?? keys.length;
    },
    key(index: number) {
      counter.reads += 1;
      return keys[index] ?? null;
    },
    getItem(key: string) {
      if (options.failingKeys?.has(key)) throw new Error("getter_throws");
      return entries[key] ?? null;
    },
  };
  return { storage: storage as unknown as Storage, counter };
}

function withWindow<T>(local: Storage, session: Storage, run: () => T): T {
  const previous = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: local, sessionStorage: session };
  try {
    return run();
  } finally {
    (globalThis as { window?: unknown }).window = previous;
  }
}

describe("collectStorageValues (storage hostil)", () => {
  it("reads eligible values from both storages within the bounds", () => {
    const local = fakeStorage({ a: VALID, short: "abc", long: "x".repeat(MAX_STORED_VALUE_CHARS + 1) });
    const session = fakeStorage({ s: "session-identifier-99" });
    const result = withWindow(local.storage, session.storage, () => collectStorageValues(BOUNDS));
    expect(result).toEqual({ local: [VALID], session: ["session-identifier-99"] });
  });

  it("does not scan more than maxValues * 4 indexes even when length is enormous", () => {
    const entries: Record<string, string> = {};
    for (let index = 0; index < 50; index += 1) entries[`k${index}`] = "tiny";
    const local = fakeStorage(entries, { length: Number.MAX_SAFE_INTEGER });
    const session = fakeStorage({});
    withWindow(local.storage, session.storage, () => collectStorageValues(BOUNDS));
    expect(local.counter.reads).toBe(MAX_STORED_VALUES * 4);
  });

  it("treats a non-finite or unsafe length as empty instead of looping", () => {
    const local = fakeStorage({ a: VALID }, { length: Number.POSITIVE_INFINITY });
    const session = fakeStorage({}, { length: Number.NaN });
    const result = withWindow(local.storage, session.storage, () => collectStorageValues(BOUNDS));
    expect(result).toEqual({ local: [], session: [] });
    expect(local.counter.reads).toBe(0);
  });

  it("skips a key whose getter throws and keeps reading the rest", () => {
    const local = fakeStorage({ bad: VALID, good: "good-identifier-5678" }, { failingKeys: new Set(["bad"]) });
    const session = fakeStorage({});
    const result = withWindow(local.storage, session.storage, () => collectStorageValues(BOUNDS));
    expect(result.local).toEqual(["good-identifier-5678"]);
  });

  it("selects no more than maxValues values from a hostile storage with many valid entries", () => {
    const entries: Record<string, string> = {};
    for (let index = 0; index < 200; index += 1) entries[`k${index}`] = `value-number-${index}`;
    const local = fakeStorage(entries);
    const session = fakeStorage({});
    const result = withWindow(local.storage, session.storage, () => collectStorageValues(BOUNDS));
    expect(result.local).toHaveLength(MAX_STORED_VALUES);
    expect(selectStoredIdentifierValues([result.local, result.session])).toHaveLength(MAX_STORED_VALUES);
  });
});

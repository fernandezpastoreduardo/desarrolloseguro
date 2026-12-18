import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import {
  MIN_IDENTIFIER_VALUE_LENGTH,
  createIdentifierFingerprinter,
  extractIdentifierFingerprints,
  fingerprintStoredValues,
  hasRepeatedIdentifierAbsentFromCleanContext,
  hasStoredValueMatch,
} from "./public-audit-v2-identifier-fingerprints.js";

const BASE = "https://tracker.example.org/p";
const VALUE = "abcdefgh12345";

describe("createIdentifierFingerprinter", () => {
  it("is deterministic within the same fingerprinter and ignores surrounding spaces", () => {
    const fp = createIdentifierFingerprinter();
    expect(fp.fingerprint(VALUE)).toBe(fp.fingerprint(VALUE));
    expect(fp.fingerprint(`  ${VALUE}  `)).toBe(fp.fingerprint(VALUE));
    expect(fp.fingerprint(VALUE)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("produces different fingerprints for the same value in different fingerprinters (different salt)", () => {
    const first = createIdentifierFingerprinter();
    const second = createIdentifierFingerprinter();
    expect(first.fingerprint(VALUE)).not.toBe(second.fingerprint(VALUE));
  });

  it("does not expose the value or the salt through JSON, String or inspection", () => {
    const fp = createIdentifierFingerprinter();
    const serialized = [JSON.stringify(fp), String(fp), inspect(fp, { showHidden: true, depth: 5 }), JSON.stringify({ fp })];
    for (const text of serialized) {
      expect(text).not.toContain(VALUE);
      expect(text).not.toMatch(/[0-9a-f]{64}/);
    }
    expect(Object.keys(fp)).toEqual(["fingerprint", "toJSON", "toString"]);
  });
});

describe("extractIdentifierFingerprints", () => {
  const fp = createIdentifierFingerprinter();

  it("returns the group and fingerprint of each counting parameter, never names or values", () => {
    const result = extractIdentifierFingerprints(
      `${BASE}?gclid=${VALUE}&uid=user-123456&sid=session-7890`,
      fp,
    );
    expect(result).toEqual([
      { paramGroup: "click", fingerprint: fp.fingerprint(VALUE) },
      { paramGroup: "user_or_client", fingerprint: fp.fingerprint("user-123456") },
      { paramGroup: "session", fingerprint: fp.fingerprint("session-7890") },
    ]);
    expect(JSON.stringify(result)).not.toContain(VALUE);
  });

  it("discards empty, blank and short values", () => {
    const short = "x".repeat(MIN_IDENTIFIER_VALUE_LENGTH - 1);
    expect(extractIdentifierFingerprints(`${BASE}?gclid=`, fp)).toEqual([]);
    expect(extractIdentifierFingerprints(`${BASE}?gclid=%20%20%20`, fp)).toEqual([]);
    expect(extractIdentifierFingerprints(`${BASE}?cid=1`, fp)).toEqual([]);
    expect(extractIdentifierFingerprints(`${BASE}?uid=${short}`, fp)).toEqual([]);
  });

  it("counts a value of exactly the minimum length", () => {
    const exact = "x".repeat(MIN_IDENTIFIER_VALUE_LENGTH);
    expect(extractIdentifierFingerprints(`${BASE}?uid=${exact}`, fp)).toHaveLength(1);
  });

  it("recognises parameter names regardless of letter case", () => {
    const result = extractIdentifierFingerprints(`${BASE}?GCLID=${VALUE}&Client_Id=${VALUE}`, fp);
    expect(result.map((item) => item.paramGroup)).toEqual(["click", "user_or_client"]);
  });

  it("ignores ambiguous names and unrelated parameters", () => {
    expect(extractIdentifierFingerprints(`${BASE}?id=${VALUE}&vid=${VALUE}&cd=${VALUE}&q=${VALUE}`, fp)).toEqual([]);
  });

  it("returns an empty array for a URL without parameters", () => {
    expect(extractIdentifierFingerprints(BASE, fp)).toEqual([]);
  });
});

describe("hasRepeatedIdentifierAbsentFromCleanContext", () => {
  it("is true when a fingerprint repeats across both loads and is absent from the clean context", () => {
    expect(hasRepeatedIdentifierAbsentFromCleanContext(["a", "b"], ["b", "c"], ["x"])).toBe(true);
  });

  it("is false when the repeated fingerprint also appears in the clean context", () => {
    expect(hasRepeatedIdentifierAbsentFromCleanContext(["a"], ["a"], ["a"])).toBe(false);
  });

  it("is false when no fingerprint repeats across the two loads", () => {
    expect(hasRepeatedIdentifierAbsentFromCleanContext(["a"], ["b"], [])).toBe(false);
  });

  it("is false for empty sets", () => {
    expect(hasRepeatedIdentifierAbsentFromCleanContext([], [], [])).toBe(false);
    expect(hasRepeatedIdentifierAbsentFromCleanContext(["a"], [], [])).toBe(false);
    expect(hasRepeatedIdentifierAbsentFromCleanContext([], ["a"], [])).toBe(false);
  });
});

describe("hasStoredValueMatch", () => {
  it("is true when a request fingerprint matches a stored value fingerprint", () => {
    expect(hasStoredValueMatch(["a", "b"], ["c", "b"])).toBe(true);
  });

  it("is false when no fingerprint matches", () => {
    expect(hasStoredValueMatch(["a"], ["b"])).toBe(false);
  });

  it("is false for empty sets", () => {
    expect(hasStoredValueMatch([], ["b"])).toBe(false);
    expect(hasStoredValueMatch(["a"], [])).toBe(false);
  });
});

describe("fingerprintStoredValues", () => {
  const fp = createIdentifierFingerprinter();

  it("fingerprints stored values with the same normalisation and minimum length as requests", () => {
    const stored = fingerprintStoredValues([`  ${VALUE} `, "short", ""], fp);
    expect(stored).toEqual([fp.fingerprint(VALUE)]);
  });

  it("matches a request fingerprint when the stored value is the same identifier", () => {
    const requestFingerprints = extractIdentifierFingerprints(`${BASE}?uid=${VALUE}`, fp).map((item) => item.fingerprint);
    const stored = fingerprintStoredValues([VALUE], fp);
    expect(hasStoredValueMatch(requestFingerprints, stored)).toBe(true);
  });

  it("does not match when stored values are different identifiers", () => {
    const requestFingerprints = extractIdentifierFingerprints(`${BASE}?uid=${VALUE}`, fp).map((item) => item.fingerprint);
    const stored = fingerprintStoredValues(["otro-valor-largo-999"], fp);
    expect(hasStoredValueMatch(requestFingerprints, stored)).toBe(false);
  });
});

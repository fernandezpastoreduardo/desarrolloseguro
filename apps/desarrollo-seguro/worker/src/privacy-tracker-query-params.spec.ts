import { describe, expect, it } from "vitest";
import {
  TRACKER_CAPTURE_ENABLED_BY_DEFAULT,
  TRACKER_QUERY_PARAM_NAMES,
  isTrackerQueryParamName,
  presentTrackerQueryParams,
} from "./privacy-tracker-query-params.js";

describe("presentTrackerQueryParams", () => {
  it("returns allowlisted names with non-empty values, in allowlist order, without values", () => {
    expect(presentTrackerQueryParams("https://data.adobedc.net/b/ss/rsid/1/x?vid=3&aid=2&mid=secret-value"))
      .toEqual(["mid", "aid", "vid"]);
    expect(presentTrackerQueryParams("https://c.bing.com/c.gif?vid=abc&Red3=1")).toEqual(["vid", "Red3"]);
  });

  it("ignores empty, blank, case-different, similar and non-allowlisted names", () => {
    expect(presentTrackerQueryParams("https://a.example/x?mid=&aid=%20&MID=1&midx=1&email=user@example.com")).toEqual([]);
  });

  it("returns an empty list for invalid or non-http URLs and never throws", () => {
    for (const input of ["", "not a url", "javascript:alert(1)?mid=1", "data:text/plain,mid=1"]) {
      expect(() => presentTrackerQueryParams(input)).not.toThrow();
      expect(presentTrackerQueryParams(input)).toEqual([]);
    }
  });

  it("keeps the capture flag off by default and the allowlist fixed", () => {
    expect(TRACKER_CAPTURE_ENABLED_BY_DEFAULT).toBe(false);
    expect([...TRACKER_QUERY_PARAM_NAMES]).toEqual(["mid", "aid", "vid", "Red3"]);
    expect(isTrackerQueryParamName("mid")).toBe(true);
    expect(isTrackerQueryParamName("MID")).toBe(false);
    expect(isTrackerQueryParamName(1)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  PUBLISHED_CONSENT_STAGE_STATUSES_V2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { CONSENT_STAGE_MOTIVES, CONSENT_STAGE_STATUSES } from "./public-audit-v2-consent-stage-types.js";

describe("consent stage vocabulary parity between worker and published DTO", () => {
  it("keeps the published motives and statuses identical to the worker decision lists (T1-AC4)", () => {
    expect([...PUBLISHED_CONSENT_STAGE_MOTIVES_V2]).toEqual([...CONSENT_STAGE_MOTIVES]);
    expect([...PUBLISHED_CONSENT_STAGE_STATUSES_V2]).toEqual([...CONSENT_STAGE_STATUSES]);
  });
});

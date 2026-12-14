import { describe, expect, it } from "vitest";
import {
  readBearerToken,
  readIssueBody,
  readRevokeBody,
  readVerifyBody,
} from "./report-badge-request-policy.js";

const IDENTITY = {
  hostname: "grumphya.com",
  reportId: "8d140e17-68d6-489a-b451-7e87408187ae",
};
const TOKEN = "A".repeat(43);

describe("report badge request policy", () => {
  describe("readIssueBody", () => {
    it("returns only the identity fields accepted by the endpoint", () => {
      expect(readIssueBody({ ...IDENTITY, extra: "ignored" })).toEqual(IDENTITY);
    });

    it.each([
      null,
      undefined,
      [],
      "body",
      { hostname: "grumphya.com" },
      { ...IDENTITY, reportId: 7 },
    ])("rejects malformed issue bodies with the existing error", (body) => {
      expect(() => readIssueBody(body)).toThrow("invalid_report_badge_request");
    });
  });

  describe("readVerifyBody", () => {
    it("returns only the token and identity fields accepted by the endpoint", () => {
      expect(readVerifyBody({ token: TOKEN, ...IDENTITY, extra: "ignored" })).toEqual({
        token: TOKEN,
        ...IDENTITY,
      });
    });

    it.each([
      null,
      [],
      { ...IDENTITY },
      { token: TOKEN, hostname: "grumphya.com" },
      { token: 4, ...IDENTITY },
      { token: TOKEN, hostname: 4, reportId: IDENTITY.reportId },
      { token: TOKEN, hostname: IDENTITY.hostname, reportId: 4 },
    ])("rejects malformed verification bodies with the existing error", (body) => {
      expect(() => readVerifyBody(body)).toThrow("invalid_report_badge_verification");
    });
  });

  describe("readRevokeBody", () => {
    it("returns only the token and identity fields accepted by the endpoint", () => {
      expect(readRevokeBody({ token: TOKEN, ...IDENTITY, extra: "ignored" })).toEqual({
        token: TOKEN,
        ...IDENTITY,
      });
    });

    it.each([
      null,
      [],
      { ...IDENTITY },
      { token: TOKEN, hostname: "grumphya.com" },
      { token: 4, ...IDENTITY },
      { token: TOKEN, hostname: 4, reportId: IDENTITY.reportId },
      { token: TOKEN, hostname: IDENTITY.hostname, reportId: 4 },
    ])("rejects malformed revocation bodies with the existing error", (body) => {
      expect(() => readRevokeBody(body)).toThrow("invalid_report_badge_revocation");
    });
  });

  describe("readBearerToken", () => {
    it("removes only the exact literal Bearer prefix", () => {
      expect(readBearerToken("Bearer token with spaces ")).toBe("token with spaces ");
      expect(readBearerToken("Bearer ")).toBe("");
    });

    it.each([undefined, "bearer token", "Bearer\ttoken", " Bearer token", "Basic token"])(
      "does not accept a non-matching prefix: %s",
      (value) => {
        expect(readBearerToken(value)).toBeUndefined();
      },
    );
  });
});

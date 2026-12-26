import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import {
  GUARDS_METADATA,
  HEADERS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from "@nestjs/common/constants";
import { describe, expect, it } from "vitest";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditV2ReadController } from "./public-audit-v2-read.controller.js";

describe("PublicAuditV2ReadController", () => {
  it("uses the existing public rate limit guard", () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, PublicAuditV2ReadController))
      .toContain(PublicScanRateLimitGuard);
  });

  it.each([
    [PublicAuditV2ReadController.prototype.getReport, "reports/:reportId"],
    [PublicAuditV2ReadController.prototype.getHistory, "domains/:hostname/history"],
  ])("exposes %s as GET with no-store", (handler, path) => {
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toEqual([
      { name: "Cache-Control", value: "no-store" },
    ]);
  });

  it("registers no admission or mutation handler", () => {
    const handlers = Object.getOwnPropertyNames(PublicAuditV2ReadController.prototype)
      .filter((name) => name !== "constructor");
    expect(handlers).toEqual(["getReport", "getReportSummary", "getHistory"]);
    for (const name of handlers) {
      const handler = (PublicAuditV2ReadController.prototype as unknown as Record<string, object>)[name];
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    }
  });
});

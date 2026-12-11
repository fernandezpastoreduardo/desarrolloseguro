import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import { HEADERS_METADATA, GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { describe, expect, it } from "vitest";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditController } from "./public-audit.controller.js";

describe("PublicAuditController routes", () => {
  it("uses a dedicated route namespace and the established public rate guard", () => {
    expect(Reflect.getMetadata(PATH_METADATA, PublicAuditController)).toBe("public-audit");
    expect(Reflect.getMetadata(GUARDS_METADATA, PublicAuditController)).toContain(PublicScanRateLimitGuard);
  });

  it.each([
    [PublicAuditController.prototype.getAnalysis, "domains/:hostname/analyses/:jobId"],
    [PublicAuditController.prototype.getReport, "reports/:reportId"],
    [PublicAuditController.prototype.getHistory, "domains/:hostname/history"],
  ])("exposes non-cacheable GET %s", (handler, route) => {
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(route);
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toEqual([
      { name: "Cache-Control", value: "no-store" },
    ]);
  });
});

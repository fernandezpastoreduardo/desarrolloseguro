import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import { GUARDS_METADATA, HEADERS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { describe, expect, it } from "vitest";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditV2AdmissionController } from "./public-audit-v2-admission.controller.js";

const proto = PublicAuditV2AdmissionController.prototype;

describe("PublicAuditV2AdmissionController", () => {
  it("lives under public-audit-v2 and uses the public rate limit guard", () => {
    expect(Reflect.getMetadata(PATH_METADATA, PublicAuditV2AdmissionController)).toBe("public-audit-v2");
    expect(Reflect.getMetadata(GUARDS_METADATA, PublicAuditV2AdmissionController)).toContain(PublicScanRateLimitGuard);
  });

  it("exposes exactly one POST (202, no-store) and one GET (no-store)", () => {
    expect(Object.getOwnPropertyNames(proto).filter((n) => n !== "constructor")).toEqual(["requestAnalysis", "getJob"]);
    expect(Reflect.getMetadata(PATH_METADATA, proto.requestAnalysis)).toBe("domains/:hostname/analysis-requests");
    expect(Reflect.getMetadata(METHOD_METADATA, proto.requestAnalysis)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, proto.requestAnalysis)).toBe(202);
    expect(Reflect.getMetadata(PATH_METADATA, proto.getJob)).toBe("domains/:hostname/jobs/:jobId");
    expect(Reflect.getMetadata(METHOD_METADATA, proto.getJob)).toBe(RequestMethod.GET);
    for (const handler of [proto.requestAnalysis, proto.getJob]) {
      expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toEqual([{ name: "Cache-Control", value: "no-store" }]);
    }
  });
});

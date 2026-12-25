import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, Post, UseGuards } from "@nestjs/common";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicScanJsonBodyGuard } from "../public-scan/public-scan-json-body.guard.js";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";

@Controller("public-audit-v2")
@UseGuards(PublicScanRateLimitGuard)
export class PublicAuditV2AdmissionController {
  constructor(private readonly admission: PublicAuditV2AdmissionService) {}

  @Post("domains/:hostname/analysis-requests")
  @UseGuards(PublicScanJsonBodyGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Header("Cache-Control", "no-store")
  requestAnalysis(@Param("hostname") hostname: string, @Body() body: unknown) {
    return this.admission.requestAnalysis(hostname, body);
  }

  @Get("domains/:hostname/jobs/:jobId")
  @Header("Cache-Control", "no-store")
  getJob(@Param("hostname") hostname: string, @Param("jobId") jobId: string) {
    return this.admission.getJob(hostname, jobId);
  }
}

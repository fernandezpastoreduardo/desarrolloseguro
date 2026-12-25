import { Controller, Get, Header, Param, UseGuards } from "@nestjs/common";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";

@Controller("public-audit-v2")
@UseGuards(PublicScanRateLimitGuard)
export class PublicAuditV2ReadController {
  constructor(private readonly reports: PublicAuditV2ReadService) {}

  @Get("reports/:reportId")
  @Header("Cache-Control", "no-store")
  getReport(@Param("reportId") reportId: string) {
    return this.reports.getReport(reportId);
  }

  @Get("reports/:reportId/summary")
  @Header("Cache-Control", "no-store")
  getReportSummary(@Param("reportId") reportId: string) {
    return this.reports.getReportSummary(reportId);
  }

  @Get("domains/:hostname/history")
  @Header("Cache-Control", "no-store")
  getHistory(@Param("hostname") hostname: string) {
    return this.reports.getHistory(hostname);
  }
}

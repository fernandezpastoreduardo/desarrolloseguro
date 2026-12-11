import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditService } from "./public-audit.service.js";

const NO_STORE = "no-store";

@Controller("public-audit")
@UseGuards(PublicScanRateLimitGuard)
export class PublicAuditController {
  constructor(private readonly audits: PublicAuditService) {}

  @Post("domains/:hostname/analysis-requests")
  @HttpCode(HttpStatus.ACCEPTED)
  @Header("Cache-Control", NO_STORE)
  requestAnalysis(
    @Param("hostname") hostname: string,
    @Body() body: unknown,
  ): ReturnType<PublicAuditService["requestAnalysis"]> {
    return this.audits.requestAnalysis(hostname, body);
  }

  @Get("domains/:hostname/analyses/:jobId")
  @Header("Cache-Control", NO_STORE)
  getAnalysis(
    @Param("hostname") hostname: string,
    @Param("jobId") jobId: string,
  ): ReturnType<PublicAuditService["getAnalysis"]> {
    return this.audits.getAnalysis(hostname, jobId);
  }

  @Get("reports/:reportId")
  @Header("Cache-Control", NO_STORE)
  getReport(
    @Param("reportId") reportId: string,
  ): ReturnType<PublicAuditService["getReport"]> {
    return this.audits.getReport(reportId);
  }

  @Get("domains/:hostname/history")
  @Header("Cache-Control", NO_STORE)
  getHistory(
    @Param("hostname") hostname: string,
  ): ReturnType<PublicAuditService["getHistory"]> {
    return this.audits.getHistory(hostname);
  }
}

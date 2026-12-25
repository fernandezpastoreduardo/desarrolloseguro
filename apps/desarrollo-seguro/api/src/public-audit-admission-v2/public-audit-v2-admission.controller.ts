import { Body, Controller, Get, Header, HttpCode, HttpException, HttpStatus, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import { PublicScanRateLimitGuard, resolveRateLimitOrigin, type RequestContext } from "../public-scan/public-scan-rate-limit.js";
import { PublicScanJsonBodyGuard } from "../public-scan/public-scan-json-body.guard.js";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";
import { PublicAuditV2OriginQuota } from "./public-audit-v2-origin-quota.js";

@Controller("public-audit-v2")
@UseGuards(PublicScanRateLimitGuard)
export class PublicAuditV2AdmissionController {
  constructor(
    private readonly admission: PublicAuditV2AdmissionService,
    private readonly quota: PublicAuditV2OriginQuota,
  ) {}

  @Post("domains/:hostname/analysis-requests")
  @UseGuards(PublicScanJsonBodyGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Header("Cache-Control", "no-store")
  async requestAnalysis(
    @Param("hostname") hostname: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
    @Res({ passthrough: true }) response: { setHeader(name: string, value: string): unknown },
  ) {
    const origin = resolveRateLimitOrigin(request);
    const retryAfter = this.quota.retryAfterSeconds(origin);
    if (retryAfter !== null) {
      response.setHeader("Retry-After", String(retryAfter));
      throw new HttpException("rate_limited", HttpStatus.TOO_MANY_REQUESTS);
    }
    const result = await this.admission.requestAnalysis(hostname, body);
    if (result.state === "queued") this.quota.record(origin, result.jobId);
    return result;
  }

  @Get("domains/:hostname/jobs/:jobId")
  @Header("Cache-Control", "no-store")
  getJob(@Param("hostname") hostname: string, @Param("jobId") jobId: string) {
    return this.admission.getJob(hostname, jobId);
  }
}

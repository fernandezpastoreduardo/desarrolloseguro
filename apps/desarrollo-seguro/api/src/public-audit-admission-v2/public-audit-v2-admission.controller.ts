import { Body, Controller, Get, Header, HttpCode, HttpException, HttpStatus, Param, Post, Req, UseGuards } from "@nestjs/common";
import { PublicScanRateLimitGuard, resolveRateLimitOrigin, type RequestContext } from "../public-scan/public-scan-rate-limit.js";
import { PublicScanJsonBodyGuard } from "../public-scan/public-scan-json-body.guard.js";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";
import { MAX_PENDING_PER_ORIGIN, PublicAuditV2PendingQuota } from "./public-audit-v2-pending-quota.js";

@Controller("public-audit-v2")
@UseGuards(PublicScanRateLimitGuard)
export class PublicAuditV2AdmissionController {
  constructor(
    private readonly admission: PublicAuditV2AdmissionService,
    private readonly quota: PublicAuditV2PendingQuota,
  ) {}

  @Post("domains/:hostname/analysis-requests")
  @UseGuards(PublicScanJsonBodyGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  @Header("Cache-Control", "no-store")
  async requestAnalysis(
    @Param("hostname") hostname: string,
    @Body() body: unknown,
    @Req() request: RequestContext,
      ) {
    const origin = resolveRateLimitOrigin(request);
    const pending = await this.quota.countPending(origin);
    if (pending >= MAX_PENDING_PER_ORIGIN) {
      // Sin Retry-After: no se promete un plazo; se libera cuando termine uno de los pendientes.
      throw new HttpException({ message: "too_many_pending_analyses", pending }, HttpStatus.TOO_MANY_REQUESTS);
    }
    const result = await this.admission.requestAnalysis(hostname, body);
    if (result.state === "queued" || result.state === "running") this.quota.record(origin, result.hostname, result.jobId);
    return result;
  }

  @Get("domains/:hostname/jobs/:jobId")
  @Header("Cache-Control", "no-store")
  getJob(@Param("hostname") hostname: string, @Param("jobId") jobId: string) {
    return this.admission.getJob(hostname, jobId);
  }
}

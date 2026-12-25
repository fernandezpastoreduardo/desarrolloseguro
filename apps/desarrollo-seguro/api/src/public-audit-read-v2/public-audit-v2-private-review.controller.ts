import { Controller, Get, Header, Param, UseGuards } from "@nestjs/common";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditV2PrivateReviewService } from "./public-audit-v2-private-review.service.js";

/** Solo se registra con la bandera encendida (development-security-api.module.ts). */
@Controller("public-audit-v2")
@UseGuards(PublicScanRateLimitGuard)
export class PublicAuditV2PrivateReviewController {
  constructor(private readonly reviews: PublicAuditV2PrivateReviewService) {}

  @Get("reports/:reportId/private-review")
  @Header("Cache-Control", "no-store")
  getPrivateReview(@Param("reportId") reportId: string) {
    return this.reviews.getPrivateReview(reportId);
  }
}

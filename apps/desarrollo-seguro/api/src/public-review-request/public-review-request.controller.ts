import { Body, Controller, Header, HttpCode, HttpStatus, Inject, Post, UseGuards } from "@nestjs/common";
import { PublicReviewRequestRateLimitGuard } from "./public-review-request-rate-limit.guard.js";
import { PublicReviewRequestService } from "./public-review-request.service.js";

/** Ruta solo registrada con DS_PUBLIC_REVIEW_REQUEST_ENABLED=true; con la bandera apagada responde 404. */
@Controller("public-audit-v2")
@UseGuards(PublicReviewRequestRateLimitGuard)
export class PublicReviewRequestController {
  constructor(@Inject(PublicReviewRequestService) private readonly service: PublicReviewRequestService) {}

  @Post("review-requests")
  @HttpCode(HttpStatus.ACCEPTED)
  @Header("Cache-Control", "no-store")
  submit(@Body() body: unknown) {
    return this.service.submit(body);
  }
}

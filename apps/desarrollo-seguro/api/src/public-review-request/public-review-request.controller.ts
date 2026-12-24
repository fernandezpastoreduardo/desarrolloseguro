import { Body, ConflictException, Controller, Header, HttpCode, HttpStatus, Inject, Post, UseGuards } from "@nestjs/common";
import { PUBLIC_REVIEW_REQUEST_ENABLED } from "./public-review-request-config.js";
import { PublicReviewRequestRateLimitGuard } from "./public-review-request-rate-limit.guard.js";
import { PublicReviewRequestService } from "./public-review-request.service.js";

/**
 * Siempre registrada. Con la bandera apagada responde 409 «deshabilitado» sin tocar el servicio (que no existe
 * en ese modo: no hay almacén, cola ni configuración de correo).
 */
@Controller("public-audit-v2")
@UseGuards(PublicReviewRequestRateLimitGuard)
export class PublicReviewRequestController {
  constructor(
    @Inject(PUBLIC_REVIEW_REQUEST_ENABLED) private readonly enabled: boolean,
    @Inject(PublicReviewRequestService) private readonly service: PublicReviewRequestService | null,
  ) {}

  @Post("review-requests")
  @HttpCode(HttpStatus.ACCEPTED)
  @Header("Cache-Control", "no-store")
  submit(@Body() body: unknown) {
    if (!this.enabled) throw new ConflictException("deshabilitado");
    if (this.service === null) throw new Error("public_review_request_service_missing");
    return this.service.submit(body);
  }
}

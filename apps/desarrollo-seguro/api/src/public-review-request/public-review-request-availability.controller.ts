import { Controller, Get, Header } from "@nestjs/common";

/**
 * La web pregunta aquí si debe mostrar el formulario. Como la ruta de envío, solo se registra con
 * DS_PUBLIC_REVIEW_REQUEST_ENABLED=true; no consume el límite de envíos.
 */
@Controller("public-audit-v2")
export class PublicReviewRequestAvailabilityController {
  @Get("review-requests/availability")
  @Header("Cache-Control", "no-store")
  read() {
    return { enabled: true as const };
  }
}

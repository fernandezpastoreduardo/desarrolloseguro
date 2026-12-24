import { Controller, Get, Header, Inject } from "@nestjs/common";
import { PUBLIC_REVIEW_REQUEST_ENABLED } from "./public-review-request-config.js";

/**
 * La web pregunta aquí si debe mostrar el formulario. Siempre registrada: responde 200 {enabled:false} con la
 * bandera apagada, para que la consola no anote un 404 en cada informe. No consume el límite de envíos.
 */
@Controller("public-audit-v2")
export class PublicReviewRequestAvailabilityController {
  constructor(@Inject(PUBLIC_REVIEW_REQUEST_ENABLED) private readonly enabled: boolean) {}

  @Get("review-requests/availability")
  @Header("Cache-Control", "no-store")
  read() {
    return { enabled: this.enabled };
  }
}

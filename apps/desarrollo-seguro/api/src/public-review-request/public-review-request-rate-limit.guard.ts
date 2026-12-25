import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from "@nestjs/common";
import { PUBLIC_REVIEW_REQUEST_ENABLED } from "./public-review-request-config.js";
import { PublicReviewRequestRateLimiter } from "./public-review-request-rate-limiter.js";

const UNKNOWN_CLIENT = "unknown";

type RequestContext = {
  ip?: unknown;
  socket?: { remoteAddress?: unknown };
};

type ResponseContext = {
  setHeader?: (name: string, value: string) => unknown;
};

/** Aplica el límite de envíos antes de validar el cuerpo. Responde 429 con Retry-After. */
@Injectable()
export class PublicReviewRequestRateLimitGuard implements CanActivate {
  constructor(
    @Inject(PUBLIC_REVIEW_REQUEST_ENABLED) private readonly enabled: boolean,
    @Inject(PublicReviewRequestRateLimiter) private readonly limiter: PublicReviewRequestRateLimiter,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    // Con la bandera apagada el controlador rechaza con 409 sin gastar el límite de envíos.
    if (!this.enabled) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<RequestContext>();
    const response = http.getResponse<ResponseContext>();
    const decision = this.limiter.consume(clientKey(request), Date.now());
    if (decision.allowed) return true;
    response.setHeader?.("Retry-After", String(decision.retryAfterSeconds));
    throw new HttpException("rate_limited", HttpStatus.TOO_MANY_REQUESTS);
  }
}

function clientKey(request: RequestContext): string {
  if (typeof request.ip === "string" && request.ip.trim() !== "") return request.ip;
  const remote = request.socket?.remoteAddress;
  if (typeof remote === "string" && remote.trim() !== "") return remote;
  return UNKNOWN_CLIENT;
}

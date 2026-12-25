import type { OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import type { PublicReviewRequestKick } from "../public-review-request/public-review-request.service.js";
import type { ReviewMailDispatcher } from "./review-mail-dispatcher.js";
import { REVIEW_MAIL_TICK_MS } from "./review-mail-policy.js";

/**
 * Ejecuta el despachador de correo: una pasada en cada solicitud nueva y una periódica para los reintentos.
 * Los registros solo llevan códigos y el identificador de la solicitud, nunca dominio, correo ni motivo.
 */
export class ReviewMailScheduler implements OnApplicationBootstrap, OnApplicationShutdown, PublicReviewRequestKick {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly dispatcher: ReviewMailDispatcher,
    private readonly tickMs: number = REVIEW_MAIL_TICK_MS,
    private readonly log: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => this.tick(), this.tickMs);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  kick(): void {
    this.tick();
  }

  private tick(): void {
    this.dispatcher.drainOnce().catch((error: unknown) => {
      this.log(`review_mail_drain_failed category=${safeCategory(error)}`);
    });
  }
}

function safeCategory(error: unknown): string {
  if (error instanceof Error && /^[a-z][a-z0-9_]*$/u.test(error.message)) return error.message;
  return "unknown";
}

import type { ReviewRequestType } from "../public-review-request/public-review-request-validation.js";
import type { BuiltReviewMail } from "./review-mail-message.js";
import { ReviewMailHeaderError } from "./review-mail-message.js";
import { ReviewMailSendError } from "./review-mail-smtp-client.js";

/** Entrada de la cola ya reclamada con arrendamiento. `attempts` incluye este intento. */
export type ClaimedReviewMail = {
  requestId: string;
  hostname: string;
  reportId: string;
  requestType: ReviewRequestType;
  contactEmail: string;
  reason: string;
  receivedAt: Date;
  attempts: number;
};

export type ReviewMailSettlement = {
  status: "sent" | "retryable" | "dead";
  nextAttemptAt: Date | null;
  errorCode: string | null;
};

export interface ReviewMailOutbox {
  claimDue(limit: number, leaseSeconds: number): Promise<ClaimedReviewMail[]>;
  settle(requestId: string, settlement: ReviewMailSettlement): Promise<void>;
}

export interface ReviewMailTransport {
  send(mail: BuiltReviewMail): Promise<void>;
}

export type ReviewMailDrainReport = { sent: number; retryable: number; dead: number };

export type ReviewMailDispatchEvent =
  | { kind: "sent"; requestId: string }
  | { kind: "retryable"; requestId: string; code: string }
  | { kind: "dead"; requestId: string; code: string };

export type ReviewMailDispatcherOptions = {
  outbox: ReviewMailOutbox;
  transport: ReviewMailTransport;
  buildMail: (row: ClaimedReviewMail) => BuiltReviewMail;
  /** Esperas tras el intento n (índice n-1), en minutos. */
  retryDelaysMinutes: readonly number[];
  maxAttempts: number;
  leaseSeconds: number;
  batchSize: number;
  now?: () => Date;
  onEvent?: (event: ReviewMailDispatchEvent) => void;
};

type Delivery = { settlement: ReviewMailSettlement; event: ReviewMailDispatchEvent };

const HEADER_REJECTED = "review_mail_header_rejected";

/**
 * Envía las entradas pendientes. Cada entrada se resuelve en `sent`, `retryable` (con su siguiente intento) o
 * `dead` (sin reintento). Una entrada `dead` nunca borra la solicitud. Los errores no clasificados se propagan
 * sin registrar un resultado: el arrendamiento caduca y la entrada se reintenta en la siguiente pasada.
 */
export class ReviewMailDispatcher {
  private draining = false;

  constructor(private readonly options: ReviewMailDispatcherOptions) {}

  async drainOnce(): Promise<ReviewMailDrainReport> {
    if (this.draining) return { sent: 0, retryable: 0, dead: 0 };
    this.draining = true;
    try {
      return await this.drain();
    } finally {
      this.draining = false;
    }
  }

  private async drain(): Promise<ReviewMailDrainReport> {
    const report: ReviewMailDrainReport = { sent: 0, retryable: 0, dead: 0 };
    const rows = await this.options.outbox.claimDue(this.options.batchSize, this.options.leaseSeconds);
    for (const row of rows) {
      const { settlement, event } = await this.deliver(row);
      await this.options.outbox.settle(row.requestId, settlement);
      report[event.kind] += 1;
      this.options.onEvent?.(event);
    }
    return report;
  }

  private async deliver(row: ClaimedReviewMail): Promise<Delivery> {
    let mail: BuiltReviewMail;
    try {
      mail = this.options.buildMail(row);
    } catch (error) {
      if (error instanceof ReviewMailHeaderError) return this.dead(row.requestId, HEADER_REJECTED);
      throw error;
    }

    try {
      await this.options.transport.send(mail);
      return {
        settlement: { status: "sent", nextAttemptAt: null, errorCode: null },
        event: { kind: "sent", requestId: row.requestId },
      };
    } catch (error) {
      if (!(error instanceof ReviewMailSendError)) throw error;
      if (!error.retryable || row.attempts >= this.options.maxAttempts) {
        return this.dead(row.requestId, error.code);
      }
      const delayMinutes = this.options.retryDelaysMinutes[row.attempts - 1];
      if (delayMinutes === undefined) {
        throw new Error("review_mail_retry_schedule_incomplete", { cause: error });
      }
      return {
        settlement: {
          status: "retryable",
          nextAttemptAt: new Date(this.now().getTime() + delayMinutes * 60_000),
          errorCode: error.code,
        },
        event: { kind: "retryable", requestId: row.requestId, code: error.code },
      };
    }
  }

  private dead(requestId: string, code: string): Delivery {
    return {
      settlement: { status: "dead", nextAttemptAt: null, errorCode: code },
      event: { kind: "dead", requestId, code },
    };
  }

  private now(): Date {
    return this.options.now?.() ?? new Date();
  }
}

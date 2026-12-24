import { buildReviewRequestMail } from "./review-mail-message.js";
import type { ReviewMailConfig } from "./review-mail-config.js";
import { ReviewMailDispatcher, type ReviewMailDispatchEvent, type ReviewMailOutbox } from "./review-mail-dispatcher.js";
import {
  REVIEW_MAIL_BATCH_SIZE,
  REVIEW_MAIL_LEASE_SECONDS,
  REVIEW_MAIL_MAX_ATTEMPTS,
  REVIEW_MAIL_RETRY_DELAYS_MINUTES,
} from "./review-mail-policy.js";
import { ReviewMailSmtpClient, type ReviewMailSmtpOptions } from "./review-mail-smtp-client.js";

/** Une configuración SMTP, cola y mensaje en un despachador listo para ejecutarse. */
export function createReviewMailDispatcher(
  config: ReviewMailConfig,
  outbox: ReviewMailOutbox,
  transportOptions: ReviewMailSmtpOptions = {},
): ReviewMailDispatcher {
  return new ReviewMailDispatcher({
    outbox,
    transport: new ReviewMailSmtpClient(config, transportOptions),
    buildMail: (row) =>
      buildReviewRequestMail({
        requestId: row.requestId,
        hostname: row.hostname,
        contactEmail: row.contactEmail,
        reason: row.reason,
        requestType: row.requestType,
        receivedAt: row.receivedAt,
        mailFrom: config.mailFrom,
        mailTo: config.mailTo,
      }),
    retryDelaysMinutes: REVIEW_MAIL_RETRY_DELAYS_MINUTES,
    maxAttempts: REVIEW_MAIL_MAX_ATTEMPTS,
    leaseSeconds: REVIEW_MAIL_LEASE_SECONDS,
    batchSize: REVIEW_MAIL_BATCH_SIZE,
    onEvent: logReviewMailEvent,
  });
}

/** Registro seguro: solo el identificador de la solicitud y un código cerrado. Sin dominio, correo ni motivo. */
export function logReviewMailEvent(event: ReviewMailDispatchEvent): void {
  if (event.kind === "sent") {
    process.stderr.write(`review_mail_event kind=sent request=${event.requestId}\n`);
    return;
  }
  process.stderr.write(`review_mail_event kind=${event.kind} request=${event.requestId} code=${event.code}\n`);
}

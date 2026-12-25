import { randomUUID } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import {
  PublicReviewRequestValidationError,
  validatePublicReviewRequest,
  type ReviewRequestType,
} from "./public-review-request-validation.js";

export type StoredPublicReviewRequest = {
  requestId: string;
  receivedAt: Date;
  hostname: string;
  reportId: string;
  reason: string;
  contactEmail: string;
  requestType: ReviewRequestType;
  requesterName: string | null;
  identityVerificationProvided: boolean;
  evidence: string | null;
};

/** Guarda la solicitud y su entrada de envío en una sola operación atómica. */
export interface PublicReviewRequestStore {
  insert(record: StoredPublicReviewRequest): Promise<void>;
}

/** Pide a la cola de correo que intente el envío ya. No espera el resultado. */
export interface PublicReviewRequestKick {
  kick(): void;
}

export type PublicReviewRequestReceipt = { requestId: string; status: "received" };

/**
 * Orden de operaciones (spec §16.5): validar → guardar solicitud y entrada de envío → responder (acuse solo
 * después del commit) → intentar el envío desde la cola.
 */
export class PublicReviewRequestService {
  constructor(
    private readonly store: PublicReviewRequestStore,
    private readonly queue: PublicReviewRequestKick,
    private readonly clock: () => Date = () => new Date(),
    private readonly newRequestId: () => string = randomUUID,
  ) {}

  async submit(body: unknown): Promise<PublicReviewRequestReceipt> {
    let request: ReturnType<typeof validatePublicReviewRequest>;
    try {
      request = validatePublicReviewRequest(body);
    } catch (error) {
      if (error instanceof PublicReviewRequestValidationError) throw new BadRequestException(error.code);
      throw error;
    }

    const record: StoredPublicReviewRequest = {
      requestId: this.newRequestId(),
      receivedAt: this.clock(),
      hostname: request.hostname,
      reportId: request.reportId,
      reason: request.reason,
      contactEmail: request.contactEmail,
      requestType: request.requestType,
      requesterName: request.requesterName,
      identityVerificationProvided: request.identityVerificationProvided,
      evidence: request.evidence,
    };
    await this.store.insert(record);
    this.queue.kick();
    return { requestId: record.requestId, status: "received" };
  }
}

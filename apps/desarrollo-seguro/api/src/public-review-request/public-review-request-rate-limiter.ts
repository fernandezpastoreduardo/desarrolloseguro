import { Injectable } from "@nestjs/common";

/*
 * Límite de envíos por cliente. Valores propuestos en la implementación inicial (no fijados por el abogado ni por
 * el desarrollador): cinco solicitudes por hora y cliente. Memoria de un solo proceso.
 */
export const PUBLIC_REVIEW_REQUEST_LIMIT = 5;
export const PUBLIC_REVIEW_REQUEST_WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_CLIENTS = 10_000;

type Window = { startedAt: number; count: number };

export type ReviewRequestRateDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

@Injectable()
export class PublicReviewRequestRateLimiter {
  private readonly windows = new Map<string, Window>();

  consume(clientKey: string, now: number): ReviewRequestRateDecision {
    const current = this.windows.get(clientKey);
    if (current === undefined || now - current.startedAt >= PUBLIC_REVIEW_REQUEST_WINDOW_MS) {
      if (!this.windows.has(clientKey) && this.windows.size >= MAX_TRACKED_CLIENTS) this.prune(now);
      if (!this.windows.has(clientKey) && this.windows.size >= MAX_TRACKED_CLIENTS) {
        return { allowed: false, retryAfterSeconds: retryAfter(PUBLIC_REVIEW_REQUEST_WINDOW_MS) };
      }
      this.windows.set(clientKey, { startedAt: now, count: 1 });
      return { allowed: true };
    }
    if (current.count >= PUBLIC_REVIEW_REQUEST_LIMIT) {
      const remainingMs = current.startedAt + PUBLIC_REVIEW_REQUEST_WINDOW_MS - now;
      return { allowed: false, retryAfterSeconds: retryAfter(remainingMs) };
    }
    current.count += 1;
    return { allowed: true };
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (now - window.startedAt >= PUBLIC_REVIEW_REQUEST_WINDOW_MS) this.windows.delete(key);
    }
  }
}

function retryAfter(remainingMs: number): number {
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

import { createHmac, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";

const WINDOW_MS = 10 * 60_000;
const MAX_QUEUED_PER_ORIGIN = 3;
const MAX_TRACKED_ORIGINS = 10_000;

/**
 * Cupo de la cola por origen: un origen no puede tener más de 3 análisis recién encolados (10 minutos) y así no llena
 * la cola de 10 él solo. Estado solo en memoria; la clave del origen es un HMAC con una clave aleatoria del proceso,
 * de modo que no se guarda ninguna dirección ni nada que sobreviva a un reinicio.
 */
@Injectable()
export class PublicAuditV2OriginQuota {
  private readonly secret = randomBytes(32);
  private readonly queued = new Map<string, Map<string, number>>();

  /** Segundos que debe esperar el origen, o null si puede encolar. */
  retryAfterSeconds(origin: string, now = Date.now()): number | null {
    const jobs = this.live(this.key(origin), now);
    if (jobs.size < MAX_QUEUED_PER_ORIGIN) return null;
    const oldest = Math.min(...jobs.values());
    return Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
  }

  record(origin: string, jobId: string, now = Date.now()): void {
    const key = this.key(origin);
    if (!this.queued.has(key) && this.queued.size >= MAX_TRACKED_ORIGINS) this.prune(now);
    if (!this.queued.has(key) && this.queued.size >= MAX_TRACKED_ORIGINS) return;
    const jobs = this.live(key, now);
    if (!jobs.has(jobId)) jobs.set(jobId, now);
    this.queued.set(key, jobs);
  }

  private key(origin: string): string {
    return createHmac("sha256", this.secret).update(origin).digest("hex").slice(0, 24);
  }

  private live(key: string, now: number): Map<string, number> {
    const jobs = this.queued.get(key) ?? new Map<string, number>();
    for (const [jobId, at] of jobs) if (now - at >= WINDOW_MS) jobs.delete(jobId);
    return jobs;
  }

  private prune(now: number): void {
    for (const key of [...this.queued.keys()]) {
      if (this.live(key, now).size === 0) this.queued.delete(key);
    }
  }
}

import { createHmac, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { PUBLIC_AUDIT_V2_JOB_READER, type PublicAuditV2JobReader } from "./public-audit-v2-admission.tokens.js";

export const MAX_PENDING_PER_ORIGIN = 4;
const MAX_TRACKED_ORIGINS = 10_000;
const PENDING_STATES = new Set(["queued", "running"]);

type Tracked = { hostname: string; jobId: string };

/**
 * Análisis pendientes a la vez por origen: como mucho 4 en cola o en curso, para que un origen no llene la cola de 10.
 * Al terminar uno (cualquier estado final) se libera el hueco; no hay ventana de tiempo. Estado solo en memoria: por
 * origen (HMAC con una clave aleatoria del proceso, sin guardar ninguna dirección) solo los jobId pendientes. Para saber
 * si siguen pendientes se usa la lectura de estado que ya tiene `ds_api`.
 */
@Injectable()
export class PublicAuditV2PendingQuota {
  private readonly secret = randomBytes(32);
  private readonly pending = new Map<string, Tracked[]>();

  constructor(@Inject(PUBLIC_AUDIT_V2_JOB_READER) private readonly jobs: PublicAuditV2JobReader) {}

  /** Cuántos análisis de este origen siguen en cola o en curso (descarta los terminados). */
  async countPending(origin: string): Promise<number> {
    const key = this.key(origin);
    const tracked = this.pending.get(key) ?? [];
    const alive: Tracked[] = [];
    for (const job of tracked) {
      let state: unknown = "queued"; // si la lectura falla no se libera el hueco: se prefiere proteger la cola
      try {
        const row = await this.jobs.readJob(job.hostname, job.jobId);
        state = row === null ? null : (row as { state?: unknown }).state;
      } catch {
        // se conserva
      }
      if (typeof state === "string" && PENDING_STATES.has(state)) alive.push(job);
    }
    if (alive.length === 0) this.pending.delete(key);
    else this.pending.set(key, alive);
    return alive.length;
  }

  record(origin: string, hostname: string, jobId: string): void {
    const key = this.key(origin);
    if (!this.pending.has(key) && this.pending.size >= MAX_TRACKED_ORIGINS) return;
    const tracked = this.pending.get(key) ?? [];
    if (!tracked.some((job) => job.jobId === jobId)) tracked.push({ hostname, jobId });
    this.pending.set(key, tracked);
  }

  private key(origin: string): string {
    return createHmac("sha256", this.secret).update(origin).digest("hex").slice(0, 24);
  }
}

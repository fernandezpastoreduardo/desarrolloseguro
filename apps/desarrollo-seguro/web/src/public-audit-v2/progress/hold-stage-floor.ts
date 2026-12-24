import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";

type Progress = NonNullable<PublicAuditV2Job["progress"]>;

/** Mayor avance visto de un trabajo; es la memoria del avance monótono. */
export type StageFloor = { jobId: string; progress: Progress } | null;

export type HeldJob = { floor: StageFloor; job: PublicAuditV2Job };

const indexOf = (progress: Progress): number => PUBLIC_AUDIT_V2_STAGES.indexOf(progress.stage);

/**
 * Aplica el avance monótono: el servidor publica solo la última etapa y puede retroceder de índice. Un avance con
 * índice menor que el máximo visto se sustituye por ese máximo; uno del mismo índice actualiza el código. Devuelve
 * la misma referencia de `floor` si no cambia, para poder usarlo como estado de React. Puro: no guarda nada.
 */
export function holdStageFloor(floor: StageFloor, job: PublicAuditV2Job): HeldJob {
  const current = floor !== null && floor.jobId === job.jobId ? floor : null;
  if (job.progress === null) {
    // Un trabajo en marcha no pierde el avance ya visto, ni uno fallido el fallo de fase que ya se publicó.
    const keeps = job.state === "running" || (job.state === "failed" && current?.progress.code === "failed");
    if (keeps && current !== null) return { floor: current, job: { ...job, progress: current.progress } };
    return { floor: current, job };
  }
  if (current === null || indexOf(job.progress) > indexOf(current.progress)) {
    return { floor: { jobId: job.jobId, progress: job.progress }, job };
  }
  if (indexOf(job.progress) === indexOf(current.progress)) {
    const same = job.progress.code === current.progress.code;
    return { floor: same ? current : { jobId: job.jobId, progress: job.progress }, job };
  }
  return { floor: current, job: { ...job, progress: current.progress } };
}

export const PUBLIC_AUDIT_V2_REQUEST_QUEUE = Symbol("PUBLIC_AUDIT_V2_REQUEST_QUEUE");
export const PUBLIC_AUDIT_V2_JOB_READER = Symbol("PUBLIC_AUDIT_V2_JOB_READER");

export type PublicAuditV2Admission = {
  // complete/incomplete: informe publicado hace menos de 10 min para el dominio (FLW2-T6); devuelve ese trabajo.
  outcome: "queued" | "running" | "complete" | "incomplete" | "capacity_reached";
  jobId?: string;
};

export type PublicAuditV2RequestQueue = {
  enqueue(hostname: string, targetUrl: string): Promise<PublicAuditV2Admission>;
};

export type PublicAuditV2JobReader = {
  readJob(hostname: string, jobId: string): Promise<unknown | null>;
};

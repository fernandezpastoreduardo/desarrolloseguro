import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core";
import {
  parsePublicAuditV2JobSnapshot,
  toPublicAuditV2JobResponse,
  type PublicAuditV2JobResponse,
} from "./public-audit-v2-job-snapshot.js";
import { validatePublicAuditV2TargetUrl } from "./public-audit-v2-target-url.js";
import {
  PUBLIC_AUDIT_V2_JOB_READER,
  PUBLIC_AUDIT_V2_REQUEST_QUEUE,
  type PublicAuditV2JobReader,
  type PublicAuditV2RequestQueue,
} from "./public-audit-v2-admission.tokens.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const STORAGE_UNAVAILABLE = "development_security_unavailable";

export type PublicAuditV2AnalysisRequest = {
  hostname: string;
  targetUrl: string;
  state: "queued" | "running" | "complete" | "incomplete";
  jobId: string;
};

@Injectable()
export class PublicAuditV2AdmissionService {
  constructor(
    @Inject(PUBLIC_AUDIT_V2_REQUEST_QUEUE) private readonly queue: PublicAuditV2RequestQueue,
    @Inject(PUBLIC_AUDIT_V2_JOB_READER) private readonly jobs: PublicAuditV2JobReader,
  ) {}

  async requestAnalysis(hostInput: unknown, body: unknown): Promise<PublicAuditV2AnalysisRequest> {
    const hostname = normalizeRequestHostname(hostInput);
    if (!isAnalysisRequestBody(body)) throw new BadRequestException("analysis_authorization_required");
    const targetUrl = validatePublicAuditV2TargetUrl(body.targetUrl, hostname);
    try {
      const admission = await this.queue.enqueue(hostname, targetUrl);
      if (admission.outcome === "capacity_reached") {
        throw new ServiceUnavailableException("public_audit_v2_capacity_reached");
      }
      if (typeof admission.jobId !== "string" || !UUID.test(admission.jobId)) {
        throw new Error("public_audit_v2_admission_response_invalid");
      }
      return { hostname, targetUrl, state: admission.outcome, jobId: admission.jobId };
    } catch (error) {
      throw mapAdmissionError(error);
    }
  }

  async getJob(hostInput: unknown, jobIdInput: unknown): Promise<PublicAuditV2JobResponse> {
    const hostname = normalizeRequestHostname(hostInput);
    if (typeof jobIdInput !== "string" || !UUID.test(jobIdInput)) {
      throw new BadRequestException("invalid_public_audit_v2_job_id");
    }
    try {
      const row = await this.jobs.readJob(hostname, jobIdInput);
      if (row === null) throw new NotFoundException("public_audit_v2_job_not_found");
      return toPublicAuditV2JobResponse(parsePublicAuditV2JobSnapshot(row, hostname, jobIdInput));
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }
}

function mapAdmissionError(error: unknown): Error {
  if (error instanceof ServiceUnavailableException) return error;
  const code = error instanceof Error ? error.message : "";
  if (code === "invalid_public_audit_admission") return new BadRequestException(code);
  if (code === "hostname_reserved_suffix") return new BadRequestException(code);
  if (code === "public_audit_domain_unavailable") return new ConflictException(code);
  return new ServiceUnavailableException(STORAGE_UNAVAILABLE);
}

/**
 * Política única V2 (core `normalizePublicAuditHostname`). Un «%» y un nombre o sufijo reservado se rechazan
 * con su código propio; el resto de entradas inválidas conserva `invalid_hostname`.
 */
function normalizeRequestHostname(input: unknown): string {
  try {
    return normalizePublicAuditHostname(input);
  } catch (error) {
    if (error instanceof Error && error.message === "hostname_percent_encoding") {
      throw new BadRequestException("hostname_percent_encoding");
    }
    if (error instanceof Error && error.message === "hostname_reserved_suffix") {
      throw new BadRequestException("hostname_reserved_suffix");
    }
    throw new BadRequestException("invalid_hostname");
  }
}

/**
 * Cuerpo: `targetUrl`. La confirmación `authorized: true` de clientes anteriores se acepta y no se exige; cualquier
 * otro valor o campo se rechaza.
 */
function isAnalysisRequestBody(input: unknown): input is { targetUrl: unknown } {
  return typeof input === "object" && input !== null && !Array.isArray(input) && "targetUrl" in input &&
    Object.entries(input).every(([key, value]) => key === "targetUrl" || (key === "authorized" && value === true));
}

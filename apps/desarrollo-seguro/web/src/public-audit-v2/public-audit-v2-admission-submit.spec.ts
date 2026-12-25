import { describe, expect, it, vi } from "vitest";
import { HOSTNAME_PERCENT_ENCODING_MESSAGE, HOSTNAME_RESERVED_SUFFIX_MESSAGE } from "@desarrolloseguro/core/public-audit-hostname";
import { PublicAuditV2AdmissionApiError } from "./public-audit-v2-admission-api.js";
import { describeAdmissionError, submitAnalysisRequest } from "./public-audit-v2-admission-submit.js";

const JOB = "11111111-1111-4111-8111-111111111111";

describe("submitAnalysisRequest", () => {
  it("returns the progress URL of the admitted job", async () => {
    const requestAnalysis = vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" });
    await expect(submitAnalysisRequest({ requestAnalysis }, "example.org"))
      .resolves.toEqual({ ok: true, href: `/app/v2/?audit-job=${JOB}&audit-host=example.org` });
    expect(requestAnalysis).toHaveBeenCalledWith("example.org");
  });

  it("marks the link when the API returns an already finished report", async () => {
    const requestAnalysis = vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "complete" });
    await expect(submitAnalysisRequest({ requestAnalysis }, "example.org"))
      .resolves.toEqual({ ok: true, href: `/app/v2/?audit-job=${JOB}&audit-host=example.org&audit-reused=1` });
  });

  it("reports an admission failure with a safe message", async () => {
    const requestAnalysis = vi.fn().mockRejectedValue(new PublicAuditV2AdmissionApiError("capacity", 503));
    await expect(submitAnalysisRequest({ requestAnalysis }, "example.org")).resolves.toEqual({
      ok: false, message: "Hay demasiados análisis en cola. Inténtalo de nuevo en unos minutos.",
    });
  });
});

describe("describeAdmissionError", () => {
  it("explains plainly that the origin has analyses in progress, without promising minutes", () => {
    expect(describeAdmissionError(new PublicAuditV2AdmissionApiError("too_many_pending", 429, undefined, 4)))
      .toBe("Ya tienes 4 análisis en marcha. Podrás pedir otro cuando termine uno de ellos.");
    expect(describeAdmissionError(new PublicAuditV2AdmissionApiError("too_many_pending", 429)))
      .toBe("Ya tienes varios análisis en marcha. Podrás pedir otro cuando termine uno de ellos.");
  });

  it("never echoes unknown error content", () => {
    expect(describeAdmissionError(new Error("secret stack"))).toBe("No se pudo solicitar el análisis. Inténtalo de nuevo.");
    expect(describeAdmissionError(new PublicAuditV2AdmissionApiError("unavailable", 404))).toBe("El análisis V2 todavía no está disponible.");
  });

  it("shows the approved text for a percent sign (T6, aprobado por el abogado)", () => {
    expect(describeAdmissionError(new PublicAuditV2AdmissionApiError("hostname_percent_encoding"))).toBe(HOSTNAME_PERCENT_ENCODING_MESSAGE);
  });

  it("shows the reserved suffix text (H6, provisional and pending lawyer review)", () => {
    expect(describeAdmissionError(new PublicAuditV2AdmissionApiError("hostname_reserved_suffix"))).toBe(HOSTNAME_RESERVED_SUFFIX_MESSAGE);
  });
});

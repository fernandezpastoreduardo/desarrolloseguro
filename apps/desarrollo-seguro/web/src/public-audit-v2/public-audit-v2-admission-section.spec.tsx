import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError } from "./public-audit-v2-admission-api.js";
import { PublicAuditV2AdmissionSection } from "./public-audit-v2-admission-section.js";

afterEach(cleanup);
const JOB = "11111111-1111-4111-8111-111111111111";
const type = () => {
  fireEvent.change(screen.getByLabelText("Dominio a analizar"), { target: { value: "example.org" } });
};
const ask = () => {
  type();
  fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
};

describe("PublicAuditV2AdmissionSection", () => {
  it("navigates to the progress view when the request is admitted", async () => {
    const requestAnalysis = vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" });
    const navigate = vi.fn();
    render(<PublicAuditV2AdmissionSection api={{ requestAnalysis }} navigate={navigate} />);
    ask();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(`/app/v2/?audit-job=${JOB}&audit-host=example.org`));
    expect(requestAnalysis).toHaveBeenCalledWith("example.org");
  });

  it("starts the analysis when Enter is pressed in the domain field, without a checkbox", async () => {
    const requestAnalysis = vi.fn().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" });
    const navigate = vi.fn();
    render(<PublicAuditV2AdmissionSection api={{ requestAnalysis }} navigate={navigate} />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    type();
    fireEvent.submit(screen.getByLabelText("Dominio a analizar").closest("form")!);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(`/app/v2/?audit-job=${JOB}&audit-host=example.org`));
    expect(requestAnalysis).toHaveBeenCalledWith("example.org");
  });

  it("tells the user the feature is not available yet instead of failing silently", async () => {
    const requestAnalysis = vi.fn().mockRejectedValue(new PublicAuditV2AdmissionApiError("unavailable", 404));
    const navigate = vi.fn();
    render(<PublicAuditV2AdmissionSection api={{ requestAnalysis }} navigate={navigate} />);
    ask();
    expect(await screen.findByRole("alert")).toHaveTextContent("El análisis V2 todavía no está disponible.");
    expect(navigate).not.toHaveBeenCalled();
  });
});

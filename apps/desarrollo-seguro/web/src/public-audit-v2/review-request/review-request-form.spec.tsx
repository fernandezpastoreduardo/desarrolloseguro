import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { publishReviewRequestCopy } from "../copy/review-request-copy.js";
import type { ReviewRequestApi } from "./review-request-api.js";
import { ReviewRequestGate } from "./review-request-gate.js";

afterEach(cleanup);

const COPY = publishReviewRequestCopy({
  heading: null,
  rightsChannel: "canal@example.com",
  submit: "Prueba: enviar",
  factualErrorOption: "Prueba: error",
  otherReviewOption: "Prueba: otra",
  sendFailed: "Prueba: fallo",
})!;
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";

function api(overrides: Partial<ReviewRequestApi> = {}): ReviewRequestApi {
  return { isEnabled: vi.fn().mockResolvedValue(true), submit: vi.fn().mockResolvedValue(true), ...overrides };
}
const view = (client: ReviewRequestApi, copy = COPY) =>
  render(<ReviewRequestGate reportId={REPORT_ID} hostname="example.org" api={client} copy={copy} />);
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Prueba: enviar" }));
async function fill() {
  await screen.findByLabelText("Motivo de la solicitud");
  change("Tipo de solicitud", "factual_error");
  change("Motivo de la solicitud", "Dato incorrecto.");
  change("Correo de contacto", "persona@example.com");
}

describe("ReviewRequestGate", () => {
  it("shows nothing and asks nothing while the texts are not approved", () => {
    const client = api();
    const { container } = view(client, null as never);
    expect(container).toBeEmptyDOMElement();
    expect(client.isEnabled).not.toHaveBeenCalled();
  });

  it("shows nothing when the backend is off", async () => {
    const client = api({ isEnabled: vi.fn().mockResolvedValue(false) });
    const { container } = view(client);
    await waitFor(() => expect(client.isEnabled).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("offers the approved fields with no checkbox, and the notice and policy before sending", async () => {
    view(api());
    expect(await screen.findByLabelText("Dominio o informe afectado")).toHaveValue("example.org");
    expect(screen.getByLabelText("Evidencia adicional, opcional")).not.toBeRequired();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("option").map((option) => option.getAttribute("value"))).toEqual(["", "factual_error", "other_review"]);
    expect(screen.getByText(COPY.notice)).toBeVisible();
    expect(screen.getByText(COPY.policy)).toBeVisible();
  });

  it("sends the trimmed request and replaces the form with the focused acknowledgement", async () => {
    const client = api();
    view(client);
    await fill();
    send();
    const acknowledgement = await screen.findByRole("status");
    expect(acknowledgement).toHaveTextContent(COPY.acknowledgement);
    expect(acknowledgement).toHaveFocus();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(client.submit).toHaveBeenCalledWith({
      hostname: "example.org",
      reportReference: REPORT_ID,
      requestType: "factual_error",
      reason: "Dato incorrecto.",
      contactEmail: "persona@example.com",
    });
  });

  it("does not truncate a long reason: it marks it, counts it and does not send", async () => {
    const client = api();
    view(client);
    await fill();
    const reason = screen.getByLabelText("Motivo de la solicitud");
    change("Motivo de la solicitud", "a".repeat(2001));
    expect(reason).toHaveValue("a".repeat(2001));
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("2001 / 2000")).toBeVisible();
    send();
    expect(client.submit).not.toHaveBeenCalled();
    expect(reason).toHaveFocus();
  });

  it("announces a failed send and keeps what was typed", async () => {
    view(api({ submit: vi.fn().mockResolvedValue(false) }));
    await fill();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Prueba: fallo");
    expect(screen.getByLabelText("Motivo de la solicitud")).toHaveValue("Dato incorrecto.");
  });
});

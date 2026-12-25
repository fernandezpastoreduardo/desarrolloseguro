import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REVIEW_REQUEST_COPY as COPY } from "../copy/review-request-copy.js";
import { createReviewRequestApi, type ReviewRequestApi } from "./review-request-api.js";
import { ReviewRequestGate } from "./review-request-gate.js";

afterEach(cleanup);

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";

function api(overrides: Partial<ReviewRequestApi> = {}): ReviewRequestApi {
  return { isEnabled: vi.fn().mockResolvedValue(true), submit: vi.fn().mockResolvedValue("received"), ...overrides };
}
const view = (client: ReviewRequestApi) =>
  render(<ReviewRequestGate reportId={REPORT_ID} hostname="example.org" api={client} />);
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => fireEvent.click(screen.getByRole("button", { name: COPY.submit }));
async function fill() {
  await screen.findByLabelText("Motivo de la solicitud");
  fireEvent.click(screen.getByRole("radio", { name: COPY.factualErrorOption }));
  change("Motivo de la solicitud", "Dato incorrecto.");
  change("Correo de contacto", "persona@example.com");
}

/**
 * Anota si el elemento ya tenía el foco al entrar en el DOM. El observador corre como microtarea tras el
 * pintado, antes que cualquier tarea diferida: el resultado no depende del reloj ni de la carga.
 */
function watchFocusOnArrival(selector: string): boolean[] {
  const focused: boolean[] = [];
  const observer = new MutationObserver(() => {
    const element = document.querySelector(selector);
    if (element === null) return;
    focused.push(document.activeElement === element);
    observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return focused;
}

describe("ReviewRequestGate", () => {
  it("with the backend flag off paints nothing and asks only once whether it is on", async () => {
    // Con la bandera apagada la ruta no existe: la API responde 404.
    const fetchImpl = vi.fn().mockResolvedValue(new Response("{}", { status: 404 }));
    const { container } = view(createReviewRequestApi(fetchImpl));
    await waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    await new Promise((done) => setTimeout(done, 20));
    expect(container).toBeEmptyDOMElement();
    expect(fetchImpl.mock.calls.map(([url, init]) => `${(init as RequestInit).method} ${String(url)}`)).toEqual([
      "GET /api/desarrollo-seguro/v1/public-audit-v2/review-requests/availability",
    ]);
  });

  it("paints nothing before the backend has answered", () => {
    const { container } = view(api({ isEnabled: vi.fn().mockReturnValue(new Promise<boolean>(() => undefined)) }));
    expect(container).toBeEmptyDOMElement();
  });

  it("offers the approved fields with no checkbox, and the notice and policy before sending", async () => {
    view(api());
    expect(await screen.findByRole("region", { name: COPY.heading })).toBeVisible();
    expect(screen.getByLabelText("Dominio o informe afectado")).toHaveValue("example.org");
    expect(screen.getByLabelText("Evidencia adicional, opcional")).not.toBeRequired();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual(["factual_error", "other_review"]);
    expect(screen.getByText(COPY.notice)).toBeVisible();
    expect(screen.getByText(COPY.policy)).toBeVisible();
  });

  it("sends the trimmed request and replaces the form with the focused acknowledgement", async () => {
    const client = api();
    view(client);
    await fill();
    const focusOnArrival = watchFocusOnArrival('[role="status"]');
    send();
    const acknowledgement = await screen.findByRole("status");
    expect(acknowledgement).toHaveTextContent(COPY.acknowledgement);
    expect(focusOnArrival, "el acuse entró en la página sin el foco: el foco se aplica en una tarea posterior al pintado").toEqual([true]);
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

  it("shows the dictamen 40 literals for the title, the options, the button and both outcomes", async () => {
    const submit = vi.fn().mockResolvedValueOnce("failed").mockResolvedValue("received");
    view(api({ submit }));
    await fill();
    expect(screen.getByRole("region", { name: "Solicitar la revisión o retirada de un informe" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Tipo de solicitud" })).toBeVisible();
    expect(screen.getAllByRole("radio").map((radio) => radio.closest("label")?.textContent)).toEqual(["Solicitar corrección por error factual", "Solicitar otra revisión"]);
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    expect((await screen.findByRole("alert")).textContent).toBe("No se pudo enviar la solicitud. Inténtalo de nuevo más tarde o escribe a contacto@desarrolloseguro.org.");
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    expect((await screen.findByRole("status")).textContent).toBe("Solicitud enviada. Se revisará conforme a la información recibida y se comunicará el resultado cuando finalice la comprobación. Si la solicitud constituye un ejercicio de derechos de protección de datos, se aplicarán los plazos previstos por la normativa aplicable.");
  });

  it("shows the server rejection and the send limit literals, each with its own text", async () => {
    view(api({ submit: vi.fn().mockResolvedValue("rejected") }));
    await fill();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(COPY.serverRejected);
  });

  it("shows the send limit literal when the server limits the sends", async () => {
    view(api({ submit: vi.fn().mockResolvedValue("limited") }));
    await fill();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(COPY.sendLimited);
  });

  it("announces a failed send and keeps what was typed", async () => {
    view(api({ submit: vi.fn().mockResolvedValue("failed") }));
    await fill();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(COPY.sendFailed);
    expect(screen.getByLabelText("Motivo de la solicitud")).toHaveValue("Dato incorrecto.");
  });
});

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { presentProgress } from "./progress-presenter.js";
import { PublicAuditV2ProgressPage } from "./progress-page.js";

type Progress = NonNullable<PublicAuditV2Job["progress"]>;
const target = { jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org" };
const job = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: target.jobId, hostname: target.hostname, state: "running", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: "2026-12-15T10:00:05.000Z", finishedAt: null, progress: null, errorCode: null, failureCategory: null,
  failureStage: null, reportId: null, ...patch,
});
const statuses = (stage: Progress["stage"], code: Progress["code"]) =>
  presentProgress(job({ progress: { stage, code } }), new Date(0)).steps.map((step) => step.statusLabel);

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("pasos reales del progreso", () => {
  it("son cuatro, sin «Análisis»: la API nunca lo pone en curso", () => {
    expect(presentProgress(job(), new Date(0)).steps.map((step) => step.name))
      .toEqual(["Conexión", "Captura", "Consentimiento", "Informe"]);
  });

  it("cada fase de la API señala exactamente un paso actual", () => {
    for (const stage of PUBLIC_AUDIT_V2_STAGES) {
      expect(statuses(stage, "started").filter((label) => label === "En curso"), stage).toHaveLength(1);
    }
  });

  it.each([
    ["target_resolution", "completed", ["En curso", "Pendiente", "Pendiente", "Pendiente"]],
    ["navigation", "partial", ["En curso", "Pendiente", "Pendiente", "Pendiente"]],
    ["deterministic_checks", "completed", ["Superado", "En curso", "Pendiente", "Pendiente"]],
    ["consent", "partial", ["Superado", "Superado", "Incompleto", "Pendiente"]],
    ["luna_analysis", "unavailable", ["Superado", "Superado", "Superado", "En curso"]],
    ["navigation", "failed", ["No se completó", "Pendiente", "Pendiente", "Pendiente"]],
  ] as const)("%s %s", (stage, code, expected) => {
    expect(statuses(stage, code)).toEqual(expected);
  });

  it("un paso que no se ha completado no sigue animado como si estuviera en curso", () => {
    const view = presentProgress(job({ progress: { stage: "consent", code: "failed" } }), new Date(0));
    expect(view.motion).toEqual({ kind: "none" });
  });

  const follow = async (first: Progress) => {
    vi.useFakeTimers();
    const loadJob = vi.fn()
      .mockResolvedValueOnce(job({ progress: first }))
      .mockResolvedValue(job({ state: "failed", finishedAt: "2026-12-15T10:01:00.000Z" }));
    render(<PublicAuditV2ProgressPage target={target} api={{ loadJob }} options={{ intervalMs: 1000 }} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    return within(screen.getByRole("list", { name: "Pasos del análisis" }));
  };

  it("el paso que falló lo dice en lenguaje llano y lo conserva al fallar el trabajo", async () => {
    const list = await follow({ stage: "consent", code: "failed" });
    const step = list.getByText(/Consentimiento/u).closest("li") as HTMLElement;
    expect(within(step).getByText("No se completó")).toBeInTheDocument();
    expect(within(step).getByText("Este paso no se ha podido completar.")).toBeInTheDocument();
    expect(step).toHaveAttribute("aria-current", "step");
  });

  it("sin un fallo publicado no atribuye el fallo a ningún paso", async () => {
    const list = await follow({ stage: "consent", code: "started" });
    expect(list.getAllByText("Sin información")).toHaveLength(4);
    expect(list.queryByText("Este paso no se ha podido completar.")).not.toBeInTheDocument();
  });
});

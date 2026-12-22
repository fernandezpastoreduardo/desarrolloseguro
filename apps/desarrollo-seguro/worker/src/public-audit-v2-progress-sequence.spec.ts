import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_V2_PROGRESS_STAGES } from "@desarrolloseguro/core";
import {
  createPublicAuditV2ProgressSequence,
  failOpenProgressPhase,
  PublicAuditV2ProgressSequenceError,
} from "./public-audit-v2-progress-sequence.js";

function sequence() {
  const sink = vi.fn();
  return { sink, progress: createPublicAuditV2ProgressSequence(sink) };
}

describe("emisor de progreso V2", () => {
  it("publica cada evento en el orden de emisión, con la fase y el código tal cual", () => {
    const { progress, sink } = sequence();
    progress.emit("target_resolution", "started");
    progress.emit("target_resolution", "completed");
    expect(sink.mock.calls.map(([event]) => event)).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
    ]);
    expect(progress.openStage()).toBeUndefined();
  });

  it("no abre una fase antes de cerrar la anterior ni salta fases", () => {
    const { progress } = sequence();
    expect(() => progress.emit("navigation", "started")).toThrow(PublicAuditV2ProgressSequenceError);
    progress.emit("target_resolution", "started");
    expect(() => progress.emit("navigation", "started")).toThrow(PublicAuditV2ProgressSequenceError);
  });

  it("nunca retrocede: una fase cerrada no vuelve a abrirse ni recibir resultado", () => {
    const { progress } = sequence();
    progress.emit("target_resolution", "started");
    progress.emit("target_resolution", "completed");
    expect(() => progress.emit("target_resolution", "started")).toThrow(PublicAuditV2ProgressSequenceError);
    expect(() => progress.emit("target_resolution", "completed")).toThrow(PublicAuditV2ProgressSequenceError);
  });

  it("exige started antes de un resultado y un único resultado por fase", () => {
    const { progress } = sequence();
    expect(() => progress.emit("target_resolution", "completed")).toThrow(PublicAuditV2ProgressSequenceError);
    expect(() => progress.emit("target_resolution", "failed")).toThrow(PublicAuditV2ProgressSequenceError);
    progress.emit("target_resolution", "started");
    progress.emit("target_resolution", "partial");
    expect(() => progress.emit("target_resolution", "failed")).toThrow(PublicAuditV2ProgressSequenceError);
  });

  it("acepta unavailable sin started solo para la fase siguiente pendiente", () => {
    const { progress, sink } = sequence();
    expect(() => progress.emit("capture", "unavailable")).toThrow(PublicAuditV2ProgressSequenceError);
    progress.emit("target_resolution", "started");
    progress.emit("target_resolution", "completed");
    progress.emit("navigation", "unavailable");
    expect(sink).toHaveBeenLastCalledWith({ stage: "navigation", code: "unavailable" });
  });

  it("rechaza códigos y fases fuera del vocabulario cerrado", () => {
    const { progress } = sequence();
    expect(() => progress.emit("persistence" as never, "started")).toThrow("public_audit_v2_progress_stage_unknown");
    expect(() => progress.emit("target_resolution", "done" as never)).toThrow(PublicAuditV2ProgressSequenceError);
  });

  it("failOpenProgressPhase cierra la fase abierta con failed y no hace nada si no hay ninguna", () => {
    const { progress, sink } = sequence();
    failOpenProgressPhase(progress);
    expect(sink).not.toHaveBeenCalled();
    progress.emit("target_resolution", "started");
    failOpenProgressPhase(progress);
    expect(sink).toHaveBeenLastCalledWith({ stage: "target_resolution", code: "failed" });
    expect(progress.openStage()).toBeUndefined();
  });

  it("contrato: un recorrido completo cubre las siete fases en el orden canónico y termina completo", () => {
    const { progress, sink } = sequence();
    for (const stage of PUBLIC_AUDIT_V2_PROGRESS_STAGES) {
      progress.emit(stage, "started");
      progress.emit(stage, "completed");
    }
    expect(progress.isComplete()).toBe(true);
    expect(sink.mock.calls.map(([event]) => event.stage)).toEqual(
      PUBLIC_AUDIT_V2_PROGRESS_STAGES.flatMap((stage) => [stage, stage]),
    );
  });
});

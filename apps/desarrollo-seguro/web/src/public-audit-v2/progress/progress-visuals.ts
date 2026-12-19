import type { PictogramName } from "../ui/pictogram-shapes.js";
import type { ProgressStep, ProgressStepStatus } from "./progress-presenter.js";
import type { ProgressGlyphName } from "./progress-glyph.js";

type Stage = ProgressStep["stage"];

export const STAGE_GLYPHS: Readonly<Record<Stage, ProgressGlyphName>> = {
  target_resolution: "globe",
  navigation: "window",
  capture: "wave",
  consent: "cookie",
  deterministic_checks: "gauge",
  luna_analysis: "eye",
  assembly: "doc",
};

export const STAGE_PICTOGRAMS: Readonly<Record<Stage, PictogramName>> = {
  target_resolution: "globe",
  navigation: "request",
  capture: "wire",
  consent: "cookie",
  deterministic_checks: "gauge",
  luna_analysis: "think",
  assembly: "assemble",
};

/** Agrupa los estados del contrato en los seis aspectos visuales de la lámina. */
export type StepTone = "done" | "now" | "partial" | "unavailable" | "failed" | "pending";

export function stepTone(status: ProgressStepStatus): StepTone {
  switch (status) {
    case "passed":
    case "completed": return "done";
    case "started": return "now";
    case "partial": return "partial";
    case "unavailable": return "unavailable";
    case "failed": return "failed";
    default: return "pending";
  }
}

export const TONE_GLYPHS: Readonly<Record<StepTone, ProgressGlyphName>> = {
  done: "check", now: "clock", partial: "warn", unavailable: "dash", failed: "x", pending: "dash",
};

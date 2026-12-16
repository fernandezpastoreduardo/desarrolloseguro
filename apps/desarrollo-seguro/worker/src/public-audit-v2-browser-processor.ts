import { randomUUID } from "node:crypto";
import type { PublicAuditCaptureCaptureCauseV2 } from "@desarrolloseguro/core";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type {
  PublicAuditV2BrowserFailureCode,
  PublicAuditV2BrowserObservation,
} from "./public-audit-v2-browser-observation-types.js";
import { assembleIncompleteProcessorResultV2 } from "./public-audit-v2-incomplete-result.js";
import {
  createPublicAuditV2NetworkStage,
  type PublicAuditTransportRunnerV2,
  type PublicAuditV2NetworkMeasurement,
} from "./public-audit-v2-network-stage.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";
import {
  annotateBrowserObservationWithRecognition,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

export type PublicAuditV2BrowserProcessorDependencies = {
  runner: PublicAuditTransportRunnerV2;
  /**
   * Observation runner, injected and mandatory. Production wiring (image, coordinator, per-hop SSRF) is pending a
   * decision of the developer; this processor is not registered by default.
   */
  observeBeforeChoice(targetUrl: string, signal: AbortSignal): Promise<PublicAuditV2BrowserObservation>;
  catalog: PublicAuditTrackerCatalogV2;
  onProgress(progress: { stage: string; code: string }): void;
  now?: () => Date;
  createId?: () => string;
};

/**
 * V2 processor with the browser observation before any choice (E4-2b). The network baseline is measured first and
 * reused unchanged; the browser facts are attached only when the browser observation completed and the network
 * baseline has its checkpoint. Otherwise the report is the network report, and the capture stage publishes the closed
 * cause of the browser observation (the internal failure code is not published).
 */
export function createPublicAuditV2BrowserProcessor(dependencies: PublicAuditV2BrowserProcessorDependencies) {
  const createId = dependencies.createId ?? randomUUID;
  const network = createPublicAuditV2NetworkStage({
    runner: dependencies.runner,
    onProgress: dependencies.onProgress,
    now: dependencies.now ?? (() => new Date()),
    createId,
  });
  return {
    async execute(claim: PublicAuditProcessorClaimV2, signal: AbortSignal): Promise<PublicAuditProcessorResultV2> {
      const measurement = await network.measure(claim, signal);
      if ("outcome" in measurement) return measurement;
      try {
        const browser = await withBrowserObservation(dependencies, claim, signal, measurement);
        dependencies.onProgress({ stage: "capture", code: browser.progressCode });
        const result = assembleIncompleteProcessorResultV2({
          measurement, capture: browser.capture, targetUrl: claim.targetUrl, captureCauseCode: browser.captureCauseCode, createId,
        });
        dependencies.onProgress({ stage: "assembly", code: "completed" });
        return result;
      } catch {
        return { outcome: "failed", analysisId: claim.analysisId, failureCode: "report_validation_failed", stage: "assembly" };
      }
    },
  };
}

type BrowserOutcome = {
  capture: PublicAuditBaselineCaptureInputV2;
  /** Closed capture cause published on the capture stage when the browser evidence did not reach the report. */
  captureCauseCode?: PublicAuditCaptureCaptureCauseV2;
  progressCode: "completed" | "partial" | "failed";
};

/** Maps the closed browser failure to the closed capture cause already published by the timeline. */
const BROWSER_FAILURE_CAPTURE_CAUSE: Record<PublicAuditV2BrowserFailureCode, PublicAuditCaptureCaptureCauseV2> = {
  invalid_target: "capture_protocol_failed",
  invalid_proxy: "capture_protocol_failed",
  browser_launch_failed: "capture_protocol_failed",
  navigation_failed: "capture_protocol_failed",
  navigation_timeout: "capture_timeout",
  request_budget_exceeded: "capture_budget_exceeded",
  observation_aborted: "capture_observation_incomplete",
  observation_read_failed: "capture_observation_incomplete",
};

/**
 * Attaches the annotated browser facts only when the observation completed and the network baseline has its
 * checkpoint. Any other outcome keeps the network capture and publishes its closed capture cause: nothing is invented.
 */
async function withBrowserObservation(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  claim: PublicAuditProcessorClaimV2,
  signal: AbortSignal,
  measurement: PublicAuditV2NetworkMeasurement,
): Promise<BrowserOutcome> {
  const observation = await observeOrNull(dependencies, claim.targetUrl, signal);
  if (observation === null || observation.status !== "observed") {
    return {
      capture: measurement.capture, progressCode: "failed",
      captureCauseCode: observation === null ? "capture_observation_incomplete" : BROWSER_FAILURE_CAPTURE_CAUSE[observation.failureCode!],
    };
  }
  if (!networkAttempted(measurement.capture)) {
    return { capture: measurement.capture, progressCode: "partial", captureCauseCode: "capture_observation_incomplete" };
  }
  const browser = annotateBrowserObservationWithRecognition(observation, claim.hostname, dependencies.catalog);
  return { capture: { ...measurement.capture, browser }, progressCode: "completed" };
}

/** A runner that breaks its own never-throws contract is treated as an observation that did not complete. */
async function observeOrNull(
  dependencies: PublicAuditV2BrowserProcessorDependencies,
  targetUrl: string,
  signal: AbortSignal,
): Promise<PublicAuditV2BrowserObservation | null> {
  try {
    return await dependencies.observeBeforeChoice(targetUrl, signal);
  } catch {
    return null;
  }
}

/** Mirrors the bundle rule: the checkpoint `initial` exists only when at least one network source answered. */
function networkAttempted(capture: PublicAuditBaselineCaptureInputV2): boolean {
  return [capture.dns, capture.tls, capture.http, capture.headers].some(({ state }) => state === "observed");
}

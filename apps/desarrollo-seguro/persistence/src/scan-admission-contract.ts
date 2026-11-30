import type { ScanTrigger } from "./scan-job-lease-contract.js";

export type ScanEnrollment = "monitored" | "on_demand";

export type EnsureScanInput = {
  hostname: string;
  profileVersion: string;
  trigger: ScanTrigger;
};

export type EnsureScanResult =
  | { kind: "cached"; reportId: string }
  | { kind: "queued" | "running"; jobId: string }
  | { kind: "rate_limited" | "capacity_reached" | "unavailable" };

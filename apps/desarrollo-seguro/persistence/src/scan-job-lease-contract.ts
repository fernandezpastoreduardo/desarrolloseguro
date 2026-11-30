export type ScanTrigger = "scheduled" | "requested";
export type ScanFailureDisposition = "retrying" | "failed";

export type ClaimedScanJob = {
  id: string;
  hostname: string;
  profileVersion: string;
  trigger: ScanTrigger;
  attempts: number;
  leaseToken: string;
  leaseUntil: Date;
  targetUrl: string | null;
};

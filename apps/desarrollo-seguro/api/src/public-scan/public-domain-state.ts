export type PublicDomainState =
  | "fresh"
  | "updating"
  | "stale"
  | "failed"
  | "not_scanned"
  | "unavailable";

export type PublicDomainStateReport = {
  completedAt: Date;
  expiresAt: Date;
};

export type PublicDomainStateFailure = {
  failedAt: Date;
};

/** Resolves the public lifecycle state using an explicitly supplied clock time. */
export function getPublicState(
  optedOut: boolean,
  isUpdating: boolean,
  report: PublicDomainStateReport | null,
  lastFailure: PublicDomainStateFailure | null,
  now: Date,
): PublicDomainState {
  if (optedOut) return "unavailable";
  if (isUpdating) return "updating";
  if (lastFailure && (!report || lastFailure.failedAt > report.completedAt)) {
    return "failed";
  }
  if (!report) return "not_scanned";
  return report.expiresAt.getTime() > now.getTime() ? "fresh" : "stale";
}

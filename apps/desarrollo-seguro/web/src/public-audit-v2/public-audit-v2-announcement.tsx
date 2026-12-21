export function PublicAuditV2Announcement({ message }: { message: string }) {
  return <p role="status" aria-live="polite" className="ds-audit-v2__announcement">{message}</p>;
}

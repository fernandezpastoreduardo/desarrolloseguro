import { normalizeHostname } from "@desarrolloseguro/core";

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type PublicAuditCaptureRendezvousStateV1 =
  | "active"
  | "bridge_active"
  | "bridge_complete"
  | "aborted"
  | "expired";

export type PublicAuditCaptureRendezvousContextV1 = Readonly<{
  analysisId: string;
  hostname: string;
  genericRequestId: string;
  state: PublicAuditCaptureRendezvousStateV1;
  genericRequestComplete: boolean;
  signal: AbortSignal;
  deadlineAt: number;
}>;

export type PublicAuditCaptureRendezvousRegistrationV1 = {
  getContext(): PublicAuditCaptureRendezvousContextV1;
  markGenericTerminal(): void;
  abort(): Promise<void>;
};

export type PublicAuditCaptureBridgeSessionV1 = {
  getContext(): PublicAuditCaptureRendezvousContextV1;
  signal: AbortSignal;
  setCleanup(cleanup: () => void | Promise<void>): void;
  complete(): Promise<void>;
};

export type PublicAuditCaptureRendezvousInputV1 = {
  analysisId: string;
  hostname: string;
  genericRequestId: string;
  signal: AbortSignal;
  deadlineAt: number;
};

type Entry = {
  analysisId: string;
  hostname: string;
  genericRequestId: string;
  deadlineAt: number;
  controller: AbortController;
  genericRequestComplete: boolean;
  bridgeTerminal: boolean;
  bridgeActive: boolean;
  bridgeSeen: boolean;
  aborted: boolean;
  expired: boolean;
  removed: boolean;
  bridgeSession?: BridgeSessionState;
  deadlineTimer?: ReturnType<typeof setTimeout>;
  externalSignal: AbortSignal;
  onExternalAbort: () => void;
};

type BridgeSessionState = {
  cleanup?: () => void | Promise<void>;
  cleanupPromise?: Promise<void>;
  completionPromise?: Promise<void>;
};

/** Holds the single active public request until both protocol sides are terminal. */
export class PublicAuditCaptureRendezvousRegistryV1 {
  private active: Entry | undefined;

  register(input: PublicAuditCaptureRendezvousInputV1): PublicAuditCaptureRendezvousRegistrationV1 | null {
    let hostname: string;
    try {
      hostname = normalizeHostname(input.hostname);
    } catch {
      return null;
    }
    const now = Date.now();
    if (
      !CANONICAL_UUID.test(input.analysisId) ||
      !CANONICAL_UUID.test(input.genericRequestId) ||
      hostname !== input.hostname ||
      !Number.isSafeInteger(input.deadlineAt) ||
      input.deadlineAt <= now ||
      input.signal.aborted ||
      this.active
    ) return null;

    const controller = new AbortController();
    const entry: Entry = {
      analysisId: input.analysisId,
      hostname,
      genericRequestId: input.genericRequestId,
      deadlineAt: input.deadlineAt,
      controller,
      genericRequestComplete: false,
      bridgeTerminal: false,
      bridgeActive: false,
      bridgeSeen: false,
      aborted: false,
      expired: false,
      removed: false,
      externalSignal: input.signal,
      onExternalAbort: () => undefined,
    };
    const onExternalAbort = () => { void this.abortEntry(entry); };
    entry.onExternalAbort = onExternalAbort;
    this.scheduleDeadline(entry);
    input.signal.addEventListener("abort", onExternalAbort, { once: true });
    this.active = entry;

    return {
      getContext: () => this.context(entry),
      markGenericTerminal: () => this.markGenericRequestTerminal(entry),
      abort: () => this.abortEntry(entry),
    };
  }

  /** Checks an exact active identity pair without reserving its bridge connection. */
  isActivePublicAudit(analysisId: string, hostname: string): boolean {
    const entry = this.active;
    return Boolean(
      entry &&
      entry.analysisId === analysisId &&
      entry.hostname === hostname &&
      !entry.aborted &&
      !entry.expired &&
      !entry.bridgeTerminal &&
      Date.now() < entry.deadlineAt,
    );
  }

  /** Reserves one sequential bridge connection for the exact active analysis and hostname. */
  acceptBridge(analysisId: string, hostname: string): PublicAuditCaptureBridgeSessionV1 | null {
    const entry = this.active;
    if (
      !entry ||
      entry.analysisId !== analysisId ||
      entry.hostname !== hostname ||
      entry.aborted ||
      entry.expired ||
      entry.bridgeActive ||
      entry.bridgeTerminal ||
      Date.now() >= entry.deadlineAt
    ) return null;

    entry.bridgeActive = true;
    entry.bridgeSeen = true;
    const bridgeSession: BridgeSessionState = {};
    entry.bridgeSession = bridgeSession;
    let completePromise: Promise<void> | undefined;
    let cleanupAssigned = false;
    return {
      getContext: () => this.context(entry),
      signal: entry.controller.signal,
      setCleanup: (cleanup) => {
        if (
          cleanupAssigned ||
          entry.bridgeTerminal ||
          entry.aborted ||
          entry.expired ||
          entry.removed ||
          completePromise
        ) throw new Error("public_audit_bridge_cleanup_invalid");
        cleanupAssigned = true;
        bridgeSession.cleanup = cleanup;
      },
      complete: () => {
        if (completePromise) return completePromise;
        completePromise = this.completeBridgeSession(entry, bridgeSession);
        return completePromise;
      },
    };
  }

  /** Marks the generic request terminal without releasing an unfinished bridge. */
  markGenericTerminal(analysisId: string, genericRequestId: string): boolean {
    const entry = this.find(analysisId, genericRequestId);
    if (!entry || entry.aborted || entry.expired) return false;
    this.markGenericRequestTerminal(entry);
    return true;
  }

  /** Marks the bridge side terminal after its active session cleanup finishes. */
  async markBridgeTerminal(analysisId: string, genericRequestId: string): Promise<boolean> {
    const entry = this.find(analysisId, genericRequestId);
    if (!entry || !entry.bridgeSeen || entry.bridgeActive || entry.aborted || entry.expired) return false;
    entry.bridgeTerminal = true;
    this.removeIfTerminal(entry);
    return true;
  }

  /** Cancels the rendezvous and waits for an active bridge cleanup to settle. */
  async abort(analysisId: string, genericRequestId: string): Promise<boolean> {
    const entry = this.find(analysisId, genericRequestId);
    if (!entry) return false;
    await this.abortEntry(entry);
    return true;
  }

  private context(entry: Entry): PublicAuditCaptureRendezvousContextV1 {
    const state: PublicAuditCaptureRendezvousStateV1 = entry.expired
      ? "expired"
      : entry.aborted
        ? "aborted"
        : entry.bridgeTerminal
          ? "bridge_complete"
          : entry.bridgeActive
            ? "bridge_active"
            : "active";
    return {
      analysisId: entry.analysisId,
      hostname: entry.hostname,
      genericRequestId: entry.genericRequestId,
      state,
      genericRequestComplete: entry.genericRequestComplete,
      signal: entry.controller.signal,
      deadlineAt: entry.deadlineAt,
    };
  }

  private find(analysisId: string, genericRequestId: string): Entry | undefined {
    const entry = this.active;
    return entry?.analysisId === analysisId && entry.genericRequestId === genericRequestId
      ? entry
      : undefined;
  }

  private markGenericRequestTerminal(entry: Entry): void {
    if (entry.genericRequestComplete || entry.aborted || entry.expired) return;
    entry.genericRequestComplete = true;
    this.removeIfTerminal(entry);
  }

  private async completeBridgeSession(entry: Entry, bridgeSession: BridgeSessionState): Promise<void> {
    if (bridgeSession.completionPromise) return bridgeSession.completionPromise;
    bridgeSession.completionPromise = (async () => {
      try {
        await this.runCleanup(bridgeSession);
        entry.bridgeActive = false;
        if (entry.bridgeSession === bridgeSession) entry.bridgeSession = undefined;
      } catch {
        entry.aborted = true;
        entry.controller.abort();
        this.remove(entry);
        throw new Error("public_audit_bridge_cleanup_failed");
      }
    })();
    return bridgeSession.completionPromise;
  }

  private async abortEntry(entry: Entry): Promise<void> {
    if (entry.removed) return;
    const expired = entry.expired;
    entry.aborted = !expired;
    entry.controller.abort();
    clearTimeout(entry.deadlineTimer);
    entry.externalSignal.removeEventListener("abort", entry.onExternalAbort);
    const bridgeSession = entry.bridgeSession;
    if (entry.bridgeActive && bridgeSession) {
      await this.completeBridgeSession(entry, bridgeSession).catch(() => undefined);
      this.remove(entry);
    } else {
      this.remove(entry);
    }
  }

  private runCleanup(bridgeSession: BridgeSessionState): Promise<void> {
    if (!bridgeSession.cleanupPromise) {
      bridgeSession.cleanupPromise = Promise.resolve().then(() => bridgeSession.cleanup?.()).then(() => undefined);
    }
    return bridgeSession.cleanupPromise;
  }

  private scheduleDeadline(entry: Entry): void {
    const remainingMs = entry.deadlineAt - Date.now();
    if (remainingMs <= 0) {
      entry.expired = true;
      void this.abortEntry(entry);
      return;
    }
    entry.deadlineTimer = setTimeout(
      () => this.scheduleDeadline(entry),
      Math.min(remainingMs, 2_147_483_647),
    );
  }

  private removeIfTerminal(entry: Entry): void {
    if (entry.genericRequestComplete && entry.bridgeTerminal && !entry.bridgeActive) this.remove(entry);
  }

  private remove(entry: Entry): void {
    if (entry.removed) return;
    entry.removed = true;
    clearTimeout(entry.deadlineTimer);
    entry.externalSignal.removeEventListener("abort", entry.onExternalAbort);
    if (this.active === entry) this.active = undefined;
  }
}

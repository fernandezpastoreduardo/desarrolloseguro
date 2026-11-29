import type { DomainStatus } from "./public-scan-contract.js";

export type PublicScanPollingOptions = {
  readStatus: (signal: AbortSignal) => Promise<DomainStatus>;
  onStatus: (status: DomainStatus) => boolean;
  onLimit: () => void;
  onError: (error: unknown) => void;
  intervalMs: number;
  maxPolls: number;
  initialPollCount?: number;
  onPollCount?: (pollCount: number) => void;
};

export function startPublicScanPolling(options: PublicScanPollingOptions): () => void {
  const controller = new AbortController();
  let timer: number | undefined;
  let pollCount = options.initialPollCount ?? 0;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    controller.abort();
    if (timer !== undefined) window.clearTimeout(timer);
  };

  const schedule = () => {
    if (stopped) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      void poll();
    }, options.intervalMs);
  };

  const poll = async () => {
    if (stopped) return;
    pollCount += 1;
    options.onPollCount?.(pollCount);
    try {
      const status = await options.readStatus(controller.signal);
      if (stopped) return;
      if (!options.onStatus(status)) {
        stop();
        return;
      }
      if (pollCount >= options.maxPolls) {
        options.onLimit();
        stop();
        return;
      }
      schedule();
    } catch (error) {
      if (!stopped) {
        options.onError(error);
        stop();
      }
    }
  };

  schedule();
  return stop;
}

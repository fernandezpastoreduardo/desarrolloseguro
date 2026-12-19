import { describe, expect, it } from "vitest";
import {
  applyPerformanceThrottling,
  toCdpNetworkConditions,
  type PerformanceCdpCommand,
  type PerformanceCdpSender,
} from "./public-audit-v2-performance-collector-throttling.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";

function recordingSender(): { sender: PerformanceCdpSender; calls: Array<{ method: PerformanceCdpCommand; params?: Record<string, unknown> }> } {
  const calls: Array<{ method: PerformanceCdpCommand; params?: Record<string, unknown> }> = [];
  return {
    calls,
    sender: {
      send: async (method, params) => {
        calls.push({ method, params });
        return {};
      },
    },
  };
}

describe("perfiles de rendimiento V2 como datos (P1 y P2)", () => {
  it("móvil: viewport 412 × 823 y limitación de referencia de Lighthouse", () => {
    const mobile = PERFORMANCE_COLLECTOR_PROFILES.mobile;
    expect(mobile.viewport).toEqual({ width: 412, height: 823 });
    expect(mobile.isMobile).toBe(true);
    expect(mobile.throttlingLabel).toBe("mobile_slow_4g_cpu4x");
    expect(mobile.network).toEqual({ latencyMs: 150, downloadKbps: 1638.4, uploadKbps: 750 });
    expect(mobile.cpu).toEqual({ rate: 4 });
  });

  it("escritorio: viewport 1350 × 940 y sin limitación", () => {
    const desktop = PERFORMANCE_COLLECTOR_PROFILES.desktop;
    expect(desktop.viewport).toEqual({ width: 1350, height: 940 });
    expect(desktop.isMobile).toBe(false);
    expect(desktop.throttlingLabel).toBe("none");
    expect(desktop.network).toBeNull();
    expect(desktop.cpu).toBeNull();
  });

  it("los perfiles están congelados para que ningún llamador los altere", () => {
    expect(Object.isFrozen(PERFORMANCE_COLLECTOR_PROFILES)).toBe(true);
    expect(Object.isFrozen(PERFORMANCE_COLLECTOR_PROFILES.mobile.network)).toBe(true);
  });
});

describe("limitación CDP (P1, punto b)", () => {
  it("convierte kbps a bytes por segundo como exige CDP", () => {
    expect(toCdpNetworkConditions({ latencyMs: 150, downloadKbps: 1638.4, uploadKbps: 750 })).toEqual({
      offline: false,
      latency: 150,
      downloadThroughput: 209715.2,
      uploadThroughput: 96000,
    });
  });

  it("el móvil activa red y CPU antes de navegar, con los valores de P1", async () => {
    const { sender, calls } = recordingSender();
    await applyPerformanceThrottling(sender, PERFORMANCE_COLLECTOR_PROFILES.mobile);
    expect(calls).toEqual([
      { method: "Network.enable", params: undefined },
      {
        method: "Network.emulateNetworkConditions",
        params: { offline: false, latency: 150, downloadThroughput: 209715.2, uploadThroughput: 96000 },
      },
      { method: "Emulation.setCPUThrottlingRate", params: { rate: 4 } },
    ]);
  });

  it("el escritorio no envía ningún comando de limitación", async () => {
    const { sender, calls } = recordingSender();
    await applyPerformanceThrottling(sender, PERFORMANCE_COLLECTOR_PROFILES.desktop);
    expect(calls).toEqual([]);
  });

  it("un error de CDP se propaga al llamador", async () => {
    const sender: PerformanceCdpSender = {
      send: async () => {
        throw new Error("protocol_error");
      },
    };
    await expect(applyPerformanceThrottling(sender, PERFORMANCE_COLLECTOR_PROFILES.mobile)).rejects.toThrow("protocol_error");
  });
});

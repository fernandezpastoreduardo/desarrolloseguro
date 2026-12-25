import { describe, expect, it, vi } from "vitest";
import { repeatOnHostNetworkChange, repeatOnReportedHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";

describe("repeat a real-Chromium scenario on a host network change", () => {
  it("repeats only when the host network changed under Chromium", async () => {
    const scenario = vi.fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("page.goto: net::ERR_NETWORK_CHANGED at https://scan-fixture.example.net/"))
      .mockResolvedValue(undefined);
    const report = vi.fn<(line: string) => void>();
    await repeatOnHostNetworkChange(scenario, report);
    expect(scenario).toHaveBeenCalledTimes(2);
    expect(report.mock.calls).toEqual([["fixture_host_network_changed: intento 1 anulado por net::ERR_NETWORK_CHANGED"]]);

    const otherFailure = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("page.goto: net::ERR_CONNECTION_REFUSED"));
    await expect(repeatOnHostNetworkChange(otherFailure, report)).rejects.toThrow("net::ERR_CONNECTION_REFUSED");
    expect(otherFailure).toHaveBeenCalledOnce();
  });

  it("gives up with a precise error when the host network keeps changing", async () => {
    const scenario = vi.fn<() => Promise<void>>().mockRejectedValue(new Error("page.goto: net::ERR_NETWORK_CHANGED"));
    await expect(repeatOnHostNetworkChange(scenario, () => undefined))
      .rejects.toThrow("fixture_host_network_unstable: net::ERR_NETWORK_CHANGED en los 3 intentos");
    expect(scenario).toHaveBeenCalledTimes(3);
  });
});

describe("repeat a scenario whose code under test translates the network failure", () => {
  it("repeats only when the code declared a network change, and leaves other failures as they are", async () => {
    let attempts = 0;
    const report = vi.fn<(line: string) => void>();
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      attempts += 1;
      if (attempts === 1) {
        onNetworkFailure("network_changed");
        throw new Error("capture_navigation_failed");
      }
    }, report);
    expect(attempts).toBe(2);
    expect(report).toHaveBeenCalledOnce();

    const other = vi.fn(async (onNetworkFailure: (cause: "connection_refused") => void) => {
      onNetworkFailure("connection_refused");
      throw new Error("capture_network_failed");
    });
    await expect(repeatOnReportedHostNetworkChange(other, report)).rejects.toThrow("capture_network_failed");
    expect(other).toHaveBeenCalledOnce();
  });
});

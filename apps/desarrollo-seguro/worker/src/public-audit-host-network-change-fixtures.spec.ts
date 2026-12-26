import { describe, expect, it, vi } from "vitest";
import { repeatOnHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";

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

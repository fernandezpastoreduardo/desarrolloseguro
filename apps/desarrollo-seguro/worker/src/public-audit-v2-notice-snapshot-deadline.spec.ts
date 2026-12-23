import { describe, expect, it } from "vitest";
import { withDeadline } from "./public-audit-v2-notice-snapshot-capture.js";

describe("withDeadline (lecturas pequeñas de la captura del aviso)", () => {
  it("resolves with the work value when it settles before the deadline", async () => {
    await expect(withDeadline(Promise.resolve(true), 1_000)).resolves.toBe(true);
  });

  it("rejects with the closed read failure when the work does not settle before the deadline", async () => {
    const pending = new Promise<boolean>(() => undefined);
    await expect(withDeadline(pending, 5)).rejects.toThrow("observation_read_failed");
  });

  it("propagates the work rejection without changing it", async () => {
    await expect(withDeadline(Promise.reject(new Error("page closed")), 1_000)).rejects.toThrow("page closed");
  });
});

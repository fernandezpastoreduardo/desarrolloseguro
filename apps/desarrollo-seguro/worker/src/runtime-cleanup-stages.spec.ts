import { describe, expect, it } from "vitest";
import { runRuntimeCleanupStages } from "./runtime-cleanup-stages.js";

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("runRuntimeCleanupStages", () => {
  it("lanza a la vez los borrados de una etapa y no empieza la siguiente hasta que terminan todos", async () => {
    const events: string[] = [];
    const step = (name: string, ms: number) => async () => {
      events.push(`${name}:start`);
      await delay(ms);
      events.push(`${name}:end`);
      return true;
    };

    const startedAt = Date.now();
    const failed = await runRuntimeCleanupStages([[step("a", 60), step("b", 60), step("c", 60)], [step("network", 0)]]);

    expect(failed).toBe(false);
    expect(events.slice(0, 3)).toEqual(["a:start", "b:start", "c:start"]);
    expect(events.indexOf("network:start")).toBeGreaterThan(events.indexOf("c:end"));
    expect(Date.now() - startedAt).toBeLessThan(150);
  });

  it("fallo parcial: un borrado que falla y otro que lanza no impiden intentar el resto, y se informa el fallo", async () => {
    const attempted: string[] = [];
    const ok = (name: string) => async () => { attempted.push(name); return true; };
    const refuses = (name: string) => async () => { attempted.push(name); return false; };
    const throws = (name: string) => async () => { attempted.push(name); throw new Error("docker_unavailable"); };

    const failed = await runRuntimeCleanupStages([
      [refuses("executor"), ok("browser"), throws("proxy")],
      [throws("network")],
      [ok("broker")],
      [refuses("volume")],
    ]);

    expect(failed).toBe(true);
    expect(attempted.sort()).toEqual(["broker", "browser", "executor", "network", "proxy", "volume"]);
  });

  it("sin fallos devuelve false y sin etapas no hace nada", async () => {
    expect(await runRuntimeCleanupStages([])).toBe(false);
    expect(await runRuntimeCleanupStages([[async () => true]])).toBe(false);
  });
});

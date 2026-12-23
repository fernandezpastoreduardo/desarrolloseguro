import { describe, expect, it } from "vitest";
import {
  readPublicAuditV2TcfUserActionString,
  type PublicAuditV2TcfApiCallback,
  type PublicAuditV2TcfTimers,
} from "./public-audit-v2-tcf-tcapi-reader.js";

/** Temporizador manual: el test decide cuándo vence. */
function manualTimers(): PublicAuditV2TcfTimers & { fire(): void; cleared: unknown[] } {
  let pending: (() => void) | null = null;
  const cleared: unknown[] = [];
  return {
    set(callback) {
      pending = callback;
      return "timer-1";
    },
    clear(handle) {
      cleared.push(handle);
    },
    fire() {
      pending?.();
    },
    cleared,
  };
}

describe("readPublicAuditV2TcfUserActionString (puerto de __tcfapi)", () => {
  it("returns the string after useractioncomplete and removes the listener", async () => {
    const calls: unknown[][] = [];
    const api = (command: string, version: number, callback: PublicAuditV2TcfApiCallback, parameter?: unknown): void => {
      calls.push([command, version, parameter]);
      if (command === "addEventListener") {
        callback({ eventStatus: "tcloaded", listenerId: 7, cmpStatus: "loaded", gdprApplies: true }, true);
        callback({ eventStatus: "useractioncomplete", listenerId: 7, gdprApplies: true, tcString: "CQ.AA" }, true);
      }
    };
    const timers = manualTimers();

    await expect(readPublicAuditV2TcfUserActionString(api, timers, 1000)).resolves.toEqual({
      status: "read",
      tcString: "CQ.AA",
      gdprApplies: true,
    });
    expect(calls).toEqual([
      ["addEventListener", 2, undefined],
      ["removeEventListener", 2, 7],
    ]);
    expect(timers.cleared).toEqual(["timer-1"]);
  });

  it("does not use the obsolete getTCData command", async () => {
    const commands: string[] = [];
    const api = (command: string, _version: number, callback: PublicAuditV2TcfApiCallback): void => {
      commands.push(command);
      callback({ eventStatus: "useractioncomplete", listenerId: 1, gdprApplies: true, tcString: "CQ" }, true);
    };
    await readPublicAuditV2TcfUserActionString(api, manualTimers(), 1000);
    expect(commands).not.toContain("getTCData");
  });

  it("reports api_missing when __tcfapi is not a function", async () => {
    await expect(readPublicAuditV2TcfUserActionString(undefined, manualTimers(), 1000)).resolves.toEqual({
      status: "not_evaluable",
      reason: "api_missing",
    });
  });

  it("reports api_error without exposing the thrown error", async () => {
    const api = (): void => {
      throw new Error("CQSecret.value");
    };
    const result = await readPublicAuditV2TcfUserActionString(api, manualTimers(), 1000);
    expect(result).toEqual({ status: "not_evaluable", reason: "api_error" });
    expect(JSON.stringify(result)).not.toContain("CQSecret");
  });

  it("reports timeout when no user action arrives", async () => {
    const api = (): void => undefined;
    const timers = manualTimers();
    const pending = readPublicAuditV2TcfUserActionString(api, timers, 1000);
    timers.fire();
    await expect(pending).resolves.toEqual({ status: "not_evaluable", reason: "timeout" });
  });

  it("reports unsuccessful, cmp_error and no_tc_string for their own situations", async () => {
    const cases: [unknown, boolean, string][] = [
      [{ eventStatus: "useractioncomplete", tcString: "CQ" }, false, "unsuccessful"],
      [{ eventStatus: "tcloaded", cmpStatus: "error" }, true, "cmp_error"],
      [{ eventStatus: "useractioncomplete", gdprApplies: true }, true, "no_tc_string"],
    ];
    for (const [tcData, success, reason] of cases) {
      const api = (_command: string, _version: number, callback: PublicAuditV2TcfApiCallback): void => {
        callback(tcData, success);
      };
      await expect(readPublicAuditV2TcfUserActionString(api, manualTimers(), 1000)).resolves.toEqual({
        status: "not_evaluable",
        reason,
      });
    }
  });

  it("reports invalid_tc_data for a null payload", async () => {
    const api = (_command: string, _version: number, callback: PublicAuditV2TcfApiCallback): void => {
      callback(null, true);
    };
    await expect(readPublicAuditV2TcfUserActionString(api, manualTimers(), 1000)).resolves.toEqual({
      status: "not_evaluable",
      reason: "invalid_tc_data",
    });
  });

  it("still resolves when removing the listener throws", async () => {
    const api = (command: string, _version: number, callback: PublicAuditV2TcfApiCallback): void => {
      if (command === "removeEventListener") throw new Error("gone");
      callback({ eventStatus: "useractioncomplete", listenerId: 3, gdprApplies: true, tcString: "CQ" }, true);
    };
    await expect(readPublicAuditV2TcfUserActionString(api, manualTimers(), 1000)).resolves.toEqual({
      status: "read",
      tcString: "CQ",
      gdprApplies: true,
    });
  });

  it("gdprApplies false o ausente no excluye la lectura: solo se informa (dictamen 21, L5)", async () => {
    const cases: [unknown, boolean | null][] = [
      [{ eventStatus: "useractioncomplete", gdprApplies: false, tcString: "CQ" }, false],
      [{ eventStatus: "useractioncomplete", tcString: "CQ" }, null],
      [{ eventStatus: "useractioncomplete", gdprApplies: "false", tcString: "CQ" }, null],
    ];
    for (const [tcData, gdprApplies] of cases) {
      const api = (_command: string, _version: number, callback: PublicAuditV2TcfApiCallback): void => {
        callback(tcData, true);
      };
      await expect(readPublicAuditV2TcfUserActionString(api, manualTimers(), 1000)).resolves.toEqual({
        status: "read",
        tcString: "CQ",
        gdprApplies,
      });
    }
  });
});

import type { Page, Request } from "playwright";
import { describe, expect, it } from "vitest";
import { BeforeChoiceConnectionLedger, MAX_CONNECTION_ROWS } from "./public-audit-v2-connection-ledger.js";

const ID = "a81f0c93b7d24e10";
function request(url: string, method = "GET", body: string | null = null, resourceType = "fetch", cookie?: string): Request {
  return {
    url: () => url, method: () => method, resourceType: () => resourceType,
    postDataBuffer: () => (body === null ? null : Buffer.from(body)),
    headers: () => ({ "content-type": "application/json" }),
    allHeaders: async () => (cookie === undefined ? {} : { cookie }),
  } as unknown as Request;
}

function setup() {
  const handlers: Record<string, (value: unknown) => void> = {};
  const page = { on: (event: string, handler: (value: unknown) => void) => { handlers[event] = handler; } } as unknown as Page;
  const ledger = new BeforeChoiceConnectionLedger("sitio.example.org");
  ledger.attach(page);
  return { ledger, emit: (event: string, value: unknown) => handlers[event]?.(value) };
}

describe("registro de conexiones anteriores a la elección", () => {
  it("conserva el envío bloqueado y el del host propio, con su método, sin URL ni valores", async () => {
    const { ledger, emit } = setup();
    const blocked = request("https://collect.example.net/c", "POST", `{"client_id":"${ID}"}`, "ping");
    ledger.markBlocked(blocked);
    emit("request", blocked);
    emit("requestfailed", blocked);
    const own = request("https://sitio.example.org/a", "POST", `{"sid":"${ID}"}`);
    emit("request", own);
    ledger.markBlocked(own);
    const result = await ledger.snapshot(new Set());
    // `trace` (nombres de campo, momento y huellas) no se publica; aquí se mira lo demás.
    for (const row of result.rows) Reflect.deleteProperty(row, "trace");

    expect(result).toEqual({ version: 1, rows: [
      { hostname: "collect.example.net", party: "third", method: "POST", resourceType: "ping", outcome: "blocked",
        identifiers: ["user"], data: [], contentStatus: "decoded", requests: 1 },
      { hostname: "sitio.example.org", party: "own", method: "POST", resourceType: "fetch", outcome: "blocked",
        identifiers: ["session"], data: [], contentStatus: "decoded", requests: 1 },
    ] });
    expect(JSON.stringify(result)).not.toContain(ID);
  });

  it("agrupa las peticiones iguales y lee la cookie enviada de una petición terminada", async () => {
    const { ledger, emit } = setup();
    for (const path of ["a.js", "b.js"]) emit("request", request(`https://cdn.example.net/${path}`, "GET", null, "script"));
    const sent = request("https://pixel.example.net/p", "GET", null, "image", `v=${ID}`);
    emit("request", sent);
    emit("requestfinished", sent);
    const { rows } = await ledger.snapshot(new Set([ID]));

    expect(rows).toEqual([
      expect.objectContaining({ hostname: "cdn.example.net", requests: 2, outcome: "pending", contentStatus: "none" }),
      expect.objectContaining({ hostname: "pixel.example.net", outcome: "completed", identifiers: ["stored_value"] }),
    ]);
  });

  it("marca como reCAPTCHA las peticiones a sus rutas y no las demás de google.com", async () => {
    const { ledger, emit } = setup();
    emit("request", request("https://www.google.com/recaptcha/api2/reload", "POST", `{"client_id":"${ID}"}`));
    emit("request", request("https://www.google.com/ccm/collect", "POST", `{"client_id":"${ID}"}`));
    const { rows } = await ledger.snapshot(new Set());

    expect(rows.map(({ service }) => service)).toEqual(["recaptcha", undefined]);
  });

  it("lo que ocurre en pausa no se registra y el exceso de filas se declara", async () => {
    const { ledger, emit } = setup();
    ledger.pause();
    emit("request", request("https://otro.example.net/x"));
    ledger.resume();
    for (let index = 0; index <= MAX_CONNECTION_ROWS; index += 1) emit("request", request(`https://h${index}.example.net/x`));
    const result = await ledger.snapshot(new Set());

    expect(result.rows).toHaveLength(MAX_CONNECTION_ROWS);
    expect(result.truncated).toBe(true);
    expect(result.rows.map(({ hostname }) => hostname)).not.toContain("otro.example.net");
  });
});

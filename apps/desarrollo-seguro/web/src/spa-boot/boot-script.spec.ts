import { describe, expect, it, vi } from "vitest";
import { buildBootScript, type BootConfig } from "./boot-script.js";
import { takeEarlyReportResponse } from "./early-report-request.js";

const CONFIG: BootConfig = {
  entry: { script: "/app/assets/index-e1.js", integrity: "sha256-entry" },
  portal: { script: "/app/assets/portal-p1.js", integrity: "sha256-portal", styles: ["/app/assets/portal-p1.css"] },
  report: { script: "/app/assets/report-r1.js", integrity: "sha256-report", styles: ["/app/assets/report-r1.css"] },
};

type FakeElement = Record<string, string>;

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const REPORT_PATH = `/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT_ID}`;

function run(pathname: string, search: string, fetch = vi.fn(async (_path: string, _init: RequestInit) => new Response("{}")), scope: object = {}): FakeElement[] {
  const added: FakeElement[] = [];
  const window = Object.assign(scope, { location: { pathname, search }, fetch });
  const document = {
    createElement: (tag: string): FakeElement => ({ tag }),
    head: { appendChild: (element: FakeElement) => added.push(element) },
  };
  new Function("window", "document", buildBootScript(CONFIG))(window, document);
  return added;
}

const modules = (elements: FakeElement[]) => elements.filter(({ tag }) => tag === "script").map(({ src }) => src);
const styles = (elements: FakeElement[]) => elements.filter(({ tag }) => tag === "link").map(({ href }) => href);

describe("buildBootScript", () => {
  it("arranca el paquete de entrada como módulo con integridad, creado por el guion (no por el analizador)", () => {
    const [entry] = run("/app/v2/", "");
    expect(entry).toEqual({
      tag: "script", type: "module", crossOrigin: "anonymous", integrity: "sha256-entry", src: "/app/assets/index-e1.js",
    });
  });

  it("pide el portal y su estilo en paralelo con el de entrada en /app/", () => {
    const elements = run("/app/", "");
    expect(modules(elements)).toEqual(["/app/assets/index-e1.js", "/app/assets/portal-p1.js"]);
    expect(styles(elements)).toEqual(["/app/assets/portal-p1.css"]);
    expect(elements.find(({ src }) => src === "/app/assets/portal-p1.js")?.integrity).toBe("sha256-portal");
  });

  it("pide el informe y su estilo cuando la URL V2 trae audit-report", () => {
    const elements = run("/App/V2/", "?audit-report=123e4567-e89b-42d3-a456-426614174200&audit-host=example.org");
    expect(modules(elements)).toEqual(["/app/assets/index-e1.js", "/app/assets/report-r1.js"]);
    expect(styles(elements)).toEqual(["/app/assets/report-r1.css"]);
  });

  it.each([
    ["solicitud", "/app/v2/", ""],
    ["dirección antigua del historial", "/app/v2", "?view=history"],
    ["progreso", "/app/v2/", "?audit-job=123e4567-e89b-42d3-a456-426614174299&audit-host=example.org"],
  ])("en la vista V2 de %s solo arranca el paquete de entrada", (_name, pathname, search) => {
    const elements = run(pathname, search);
    expect(modules(elements)).toEqual(["/app/assets/index-e1.js"]);
    expect(styles(elements)).toEqual([]);
  });

  it("trata un prefijo parecido a /app/v2 como el portal, igual que el enrutado", () => {
    expect(modules(run("/app/v22/", "?audit-report=x"))).toContain("/app/assets/portal-p1.js");
  });

  it("adelanta los datos del informe y el cliente los recoge una sola vez", async () => {
    const fetch = vi.fn(async () => new Response("{\"ok\":true}"));
    const scope = {};
    run("/app/v2/", `?audit-report=${REPORT_ID.toUpperCase()}&audit-host=example.org`, fetch, scope);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(REPORT_PATH, {
      method: "GET", headers: { Accept: "application/json" }, credentials: "omit", cache: "no-store",
    });
    expect(takeEarlyReportResponse(`${REPORT_PATH}0`, scope)).toBeNull();
    await expect((await takeEarlyReportResponse(REPORT_PATH, scope))?.json()).resolves.toEqual({ ok: true });
    expect(takeEarlyReportResponse(REPORT_PATH, scope)).toBeNull();
  });

  it.each([
    ["identificador inválido", "/app/v2/", "?audit-report=../../secreto"],
    ["solicitud", "/app/v2/", ""],
    ["portal", "/app/", `?audit-report=${REPORT_ID}`],
  ])("no adelanta ninguna petición: %s", (_name, pathname, search) => {
    const fetch = vi.fn(async () => new Response("{}"));
    run(pathname, search, fetch);
    expect(fetch).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from "vitest";
import { createPublicAuditV2AdmissionApi } from "../public-audit-v2/public-audit-v2-admission-api";
import { createPublicAuditV2ReadApi } from "../public-audit-v2/public-audit-v2-api";
import { createEarlyDataFetch, takeEarlyResponse, type EarlyDataEntry, type EarlyDataHost } from "./early-data";
import script from "../../public/early-data.js?raw";
import jobSource from "../../../../../scripts/fixtures/public-audit-v2-job-running.json?raw";

const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const JOB = "123e4567-e89b-42d3-a456-426614174299";
const API = "/api/desarrollo-seguro/v1/public-audit-v2";

/** Ejecuta el script público con una ubicación y un fetch simulados; devuelve la entrada y las peticiones. */
function runScript(pathname: string, search: string) {
  const calls: Array<{ path: string; init: RequestInit }> = [];
  const window: EarlyDataHost & Record<string, unknown> = {
    location: { pathname, search },
    fetch: (path: string, init: RequestInit) => {
      calls.push({ path, init });
      return Promise.resolve(new Response("{}"));
    },
  };
  new Function("window", script)(window);
  return { entry: window.__dsEarlyData, calls };
}

describe("public/early-data.js", () => {
  it("lanza una sola petición de lectura del informe, sin cookies ni caché", () => {
    const { entry, calls } = runScript("/app/v2/", `?audit-report=${REPORT.toUpperCase()}&audit-host=example.org`);
    expect(entry?.path).toBe(`${API}/reports/${REPORT}`);
    expect(calls).toEqual([{ path: `${API}/reports/${REPORT}`, init: {
      method: "GET", headers: { Accept: "application/json" }, credentials: "omit", cache: "no-store",
    } }]);
  });

  it("lanza la del trabajo con el dominio en minúsculas", () => {
    const { entry, calls } = runScript("/app/v2", `?audit-job=${JOB}&audit-host=Example.ORG`);
    expect(entry?.path).toBe(`${API}/domains/example.org/jobs/${JOB}`);
    expect(calls).toHaveLength(1);
  });

  it("el informe tiene prioridad sobre el trabajo, como en la página", () => {
    const { entry } = runScript("/app/v2/", `?audit-job=${JOB}&audit-report=${REPORT}&audit-host=example.org`);
    expect(entry?.path).toBe(`${API}/reports/${REPORT}`);
  });

  it.each([
    ["V1", "/app/", `?audit-report=${REPORT}`],
    ["otro prefijo", "/app/v22/", `?audit-report=${REPORT}`],
    ["historial", "/app/v2/", "?view=history"],
    ["sin parámetros", "/app/v2/", ""],
    ["informe inválido", "/app/v2/", "?audit-report=nope&audit-host=example.org"],
    ["trabajo sin dominio", "/app/v2/", `?audit-job=${JOB}`],
    ["dominio inválido", "/app/v2/", `?audit-job=${JOB}&audit-host=a/b`],
  ])("no pide nada en %s", (_name, pathname, search) => {
    const { entry, calls } = runScript(pathname, search);
    expect(entry).toBeUndefined();
    expect(calls).toEqual([]);
  });
});

describe("takeEarlyResponse", () => {
  it("entrega la respuesta una vez y solo para su ruta", () => {
    const entry: EarlyDataEntry = { path: "/a", response: Promise.resolve(new Response("{}")) };
    const host: EarlyDataHost = { __dsEarlyData: entry };
    expect(takeEarlyResponse(host, "/b")).toBeNull();
    expect(takeEarlyResponse(host, "/a")).toBe(entry.response);
    expect(takeEarlyResponse(host, "/a")).toBeNull();
  });
});

describe("createEarlyDataFetch", () => {
  const entryFor = (path: string, response: Promise<Response>): EarlyDataHost => ({ __dsEarlyData: { path, response } });

  it("usa la anticipada una vez y no duplica la petición", async () => {
    const real = vi.fn(async () => new Response("real"));
    const host = entryFor("/a", Promise.resolve(new Response("early")));
    const fetchEarly = createEarlyDataFetch(host, real);
    expect(await (await fetchEarly("/a", { method: "GET" })).text()).toBe("early");
    expect(real).not.toHaveBeenCalled();
    expect(await (await fetchEarly("/a", { method: "GET" })).text()).toBe("real");
    expect(real).toHaveBeenCalledTimes(1);
  });

  it("hace la petición normal si la ruta no coincide, no es GET, o la anticipada falla", async () => {
    const real = vi.fn(async () => new Response("real"));
    const other = createEarlyDataFetch(entryFor("/a", Promise.resolve(new Response("early"))), real);
    expect(await (await other("/b", { method: "GET" })).text()).toBe("real");
    const post = createEarlyDataFetch(entryFor("/a", Promise.resolve(new Response("early"))), real);
    expect(await (await post("/a", { method: "POST" })).text()).toBe("real");
    const rejected = Promise.reject(new TypeError("network"));
    const failing = createEarlyDataFetch(entryFor("/a", rejected), real);
    expect(await (await failing("/a", { method: "GET" })).text()).toBe("real");
    const notOk = createEarlyDataFetch(entryFor("/a", Promise.resolve(new Response("x", { status: 503 }))), real);
    expect(await (await notOk("/a", { method: "GET" })).text()).toBe("real");
    expect(real).toHaveBeenCalledTimes(4);
  });
});

describe("clientes de la API con la anticipada", () => {
  it("el cliente de trabajos valida la respuesta anticipada sin nueva petición", async () => {
    const path = `${API}/domains/example.org/jobs/${JOB}`;
    const host = { __dsEarlyData: { path, response: Promise.resolve(new Response(jobSource)) } };
    const real = vi.fn(async () => new Response(jobSource));
    const api = createPublicAuditV2AdmissionApi(createEarlyDataFetch(host, real));
    await expect(api.loadJob("example.org", JOB)).resolves.toMatchObject({ state: "running" });
    expect(real).not.toHaveBeenCalled();
  });

  it("una anticipada inválida para el informe sigue produciendo el error de validación normal", async () => {
    const path = `${API}/reports/${REPORT}`;
    const host = { __dsEarlyData: { path, response: Promise.resolve(new Response("{}")) } };
    const api = createPublicAuditV2ReadApi(createEarlyDataFetch(host, async () => new Response("{}")));
    await expect(api.loadReport(REPORT, "example.org")).rejects.toMatchObject({ code: "invalid_response" });
  });
});

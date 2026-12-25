import { EventEmitter } from "node:events";
import type { LookupAddress } from "node:dns";
import type { ClientRequest, IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { TLSSocket } from "node:tls";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import type { HttpRequestFactory } from "./pinned-http-upgrade.js";
import type { HttpsRequestFactory } from "./pinned-https-transport.js";
import { hasSafeTestTarget } from "./postgres-test-target.js";
import { ScanJobProcessor } from "./scan-job-processor.js";
import { TransportV1NetworkExecutor } from "./transport-v1-executor.js";
import { createTransportV1NetworkObserver } from "./transport-v1-network-observer.js";
import { getTransportV1ObserverProfileOptions } from "./transport-v1-observer-profile-options.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const HOSTNAME = "classic-evidence.example.net";
const PUBLIC_ADDRESSES: LookupAddress[] = [{ address: "93.184.216.34", family: 4 }];

const describeIsolatedPostgres = hasSafeTestTarget(process.env.DS_TEST_POSTGRES_ISOLATED, TEST_DATABASE_URL)
  ? describe
  : describe.skip;

type Site = { redirectsHttpToHttps: boolean; acceptsObsoleteTls: boolean };

// El observador real mide dos hechos que solo publica la auditoría V2: la redirección de la portada http:// y las
// versiones TLS obsoletas en DS-TLS-01. El escaneo clásico comparte ese observador y la guarda SQL no los admite.
describeIsolatedPostgres.sequential("classic scan stored in PostgreSQL", () => {
  let pool: Pool;
  let store: PostgresScanStore;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
    store = new PostgresScanStore(pool);
    if (!(await store.healthCheck())) throw new Error("isolated_postgres_unavailable");
  });

  beforeEach(async () => {
    await clearTestData();
  });

  afterAll(async () => {
    await clearTestData();
    await pool?.end();
  });

  it.each(["domain-v5", "transport-v1"] as const)("stores a %s scan of a site that redirects http to https", async (profile) => {
    const stored = await scanAndStore(profile, { redirectsHttpToHttps: true, acceptsObsoleteTls: false });

    expect(stored.evidenceOf("DS-HTTP-01")).toMatchObject({ redirectedToHttps: true, finalScheme: "https" });
    expect(stored.evidenceOf("DS-HTTP-01")).not.toHaveProperty("upgradeStatusCode");
  });

  it.each(["domain-v5", "transport-v1"] as const)("stores a %s scan of a site that accepts TLS 1.0", async (profile) => {
    const stored = await scanAndStore(profile, { redirectsHttpToHttps: false, acceptsObsoleteTls: true });

    expect(stored.evidenceOf("DS-TLS-01")).toMatchObject({ protocol: "TLSv1.3", certificateValid: true });
    expect(stored.evidenceOf("DS-TLS-01")).not.toHaveProperty("tls10Accepted");
    expect(stored.evidenceOf("DS-TLS-01")).not.toHaveProperty("tls11Accepted");
    // DS-TLS-02 es el control clásico de versiones y conserva su medida.
    if (profile === "domain-v5") {
      expect(stored.evidenceOf("DS-TLS-02")).toMatchObject({ tls10Accepted: true, tls11Accepted: true });
    }
  });

  async function scanAndStore(profile: "domain-v5" | "transport-v1", site: Site) {
    // domain-v5 entra por la admisión pública real, que fija la URL objetivo.
    if (profile === "transport-v1") await store.ensureDomain(HOSTNAME, "monitored", profile);
    const queued = profile === "domain-v5"
      ? await store.requestOnDemandTargetScan(HOSTNAME, `https://${HOSTNAME}/`)
      : await store.ensureFreshScan({ hostname: HOSTNAME, profileVersion: profile, trigger: "requested" });
    if (queued.kind !== "queued") throw new Error("expected_queued_scan_job");
    const observer = createTransportV1NetworkObserver({
      ...getTransportV1ObserverProfileOptions(profile),
      diagnosticWriter: vi.fn(),
      dnsResolver: vi.fn().mockResolvedValue(PUBLIC_ADDRESSES),
      lookupFactory: () => vi.fn(),
      httpRequestFactory: httpFactory(site),
      httpsRequestFactory: httpsFactory(site),
      publicPolicyFetchDocument: vi.fn().mockResolvedValue({ statusCode: 404, html: "" }),
    });
    const processor = new ScanJobProcessor(store, new TransportV1NetworkExecutor(observer));

    // El procesador reintenta sin dejar la causa en la fila: se captura el rechazo de la base.
    let rejection: string | null = null;
    const completeScan = store.completeScan.bind(store);
    const completeSpy = vi.spyOn(store, "completeScan").mockImplementation(async (input) => {
      try {
        return await completeScan(input);
      } catch (error) {
        rejection = error instanceof Error ? error.message : String(error);
        throw error;
      }
    });

    const outcome = await processor.processNext();
    completeSpy.mockRestore();
    expect({ outcome, rejection }).toEqual({ outcome: "completed", rejection: null });
    const rows = await pool.query<{ control_id: string; evidence_json: Record<string, unknown> }>(
      "SELECT control_id, evidence_json FROM ds_check_results",
    );
    return {
      evidenceOf: (controlId: string) => rows.rows.find((row) => row.control_id === controlId)?.evidence_json,
    };
  }

  async function clearTestData(): Promise<void> {
    await pool.query("TRUNCATE ds_scan_metrics, ds_check_results, ds_scan_runs, ds_scan_jobs, ds_domains CASCADE");
  }
});

function httpFactory(site: Site): HttpRequestFactory {
  return (_options, callback) => fakeRequest(() => callback(
    site.redirectsHttpToHttps
      ? response(301, { location: `https://${HOSTNAME}/` }, new Socket())
      : response(200, {}, new Socket()),
  ));
}

function httpsFactory(site: Site): HttpsRequestFactory {
  return (options, callback) => fakeRequest(() => {
    const protocol = site.acceptsObsoleteTls ? String(options.maxVersion ?? "TLSv1.3") : "TLSv1.3";
    const socket = Object.create(TLSSocket.prototype) as TLSSocket;
    Object.defineProperties(socket, { authorized: { value: true }, getProtocol: { value: () => protocol } });
    callback(response(200, { "strict-transport-security": "max-age=31536000" }, socket));
  });
}

function fakeRequest(respond: () => void): ClientRequest {
  const request = new EventEmitter();
  Object.assign(request, {
    end() {
      respond();
      return this;
    },
    destroy() {
      return this;
    },
  });
  return request as unknown as ClientRequest;
}

function response(statusCode: number, headers: Record<string, string>, socket: Socket): IncomingMessage {
  const emitter = new EventEmitter();
  Object.assign(emitter, {
    statusCode,
    headers,
    socket,
    resume() {
      emitter.emit("end");
      return this;
    },
    destroy() {
      return this;
    },
  });
  return emitter as unknown as IncomingMessage;
}

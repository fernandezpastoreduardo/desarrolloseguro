import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import {
  createLabPrivacyEgress,
  resolveLabPrivacyEgressConfiguration,
  startLabPrivacyEgress,
} from "./lab-privacy-egress-entrypoint.mjs";

const { createEphemeralCertificateAuthority, createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../../test/fixtures/https-fixture.cjs",
);
const RUN_ID = "fixture";
const HOSTNAME = `scan-${RUN_ID}.example.net`;
const FIXTURE_ALIAS = `public-audit-fixture-${RUN_ID}`;

let certificate;
let temporaryDirectory;
let certificatePath;
let serverLeafPath;

beforeAll(async () => {
  certificate = createEphemeralCertificateAuthority(`public-audit-lab-ca-${RUN_ID}`);
  temporaryDirectory = await mkdtemp(join(tmpdir(), "ds-lab-privacy-egress-test-"));
  certificatePath = join(temporaryDirectory, "fixture-ca.pem");
  await writeFile(certificatePath, certificate.certificate, { mode: 0o600 });
  serverLeafPath = join(temporaryDirectory, "fixture-leaf.pem");
  await writeFile(serverLeafPath, createEphemeralHttpsFixture().certificate, { mode: 0o600 });
});

afterAll(async () => {
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

function validEnvironment(overrides = {}) {
  return {
    DS_LAB_RUN_ID: RUN_ID,
    DS_LAB_HOSTNAME: HOSTNAME,
    DS_LAB_FIXTURE_ALIAS: FIXTURE_ALIAS,
    DS_LAB_FIXTURE_ADDRESS: "172.28.0.4",
    DS_LAB_FIXTURE_CA_FILE: certificatePath,
    DS_LAB_PRIVACY_PROXY_PORT: "3128",
    DS_LAB_FIXTURE_HTTPS_PORT: "8443",
    DS_LAB_FIXTURE_HTTP_PORT: "8080",
    DS_LAB_PRIVACY_MAX_RECEIVED_BYTES: "1048576",
    ...overrides,
  };
}

describe("public audit lab privacy egress entrypoint", () => {
  it("rejects a server leaf where the fixture CA is required", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_CA_FILE: serverLeafPath,
    }))).rejects.toThrow("lab_fixture_certificate_invalid");
  });

  it("creates the real bounded proxy with one run-scoped fixture destination", async () => {
    const { configuration, adapters, proxy } = await createLabPrivacyEgress(validEnvironment());

    expect(configuration).toMatchObject({
      runId: RUN_ID,
      hostname: HOSTNAME,
      fixtureAlias: FIXTURE_ALIAS,
      fixtureAddress: "172.28.0.4",
      proxyPort: 3128,
      httpsPort: 8443,
      httpPort: 8080,
      maxReceivedBytes: 1_048_576,
    });
    expect(await adapters.lookup(HOSTNAME)).toEqual([
      { address: adapters.syntheticAddress, family: 4 },
    ]);
    expect(proxy.stats()).toMatchObject({ openedConnections: 0, receivedBytes: 0, budgetExceeded: false });
    await proxy.close();
  });

  it("keeps DNS control disabled unless the public capture explicitly opts in", async () => {
    let proxyOptions;
    let controlServerStarts = 0;
    const running = await startLabPrivacyEgress(validEnvironment(), {
      createProxy: (options) => {
        proxyOptions = options;
        return fakeProxy();
      },
      startControlServer: async () => {
        controlServerStarts += 1;
        return { close: async () => undefined };
      },
      writeStdout: () => undefined,
    });

    expect(proxyOptions).not.toHaveProperty("dnsObserver");
    expect(controlServerStarts).toBe(0);
    await running.close();
  });

  it("connects public DNS context and facts to the opt-in lab proxy", async () => {
    const analysisId = "11111111-1111-4111-8111-111111111111";
    const runId = "22222222-2222-4222-8222-222222222222";
    const requestId = "33333333-3333-4333-8333-333333333333";
    let proxyOptions;
    let controlHandlers;
    let controlServerCloseCalls = 0;
    const running = await startLabPrivacyEgress(validEnvironment({
      DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED: "1",
      DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID: analysisId,
      DS_PUBLIC_AUDIT_CAPTURE_DNS_RUN_ID: runId,
      DS_PUBLIC_AUDIT_CAPTURE_DNS_REQUEST_ID: requestId,
      DS_PUBLIC_AUDIT_CAPTURE_DNS_BRANCH: "reject",
      DS_PUBLIC_AUDIT_CAPTURE_DNS_MAX_ATTEMPTS: "300",
    }), {
      createProxy: (options) => {
        proxyOptions = options;
        return fakeProxy();
      },
      startControlServer: async (handlers) => {
        controlHandlers = handlers;
        return { close: async () => { controlServerCloseCalls += 1; } };
      },
      writeStdout: () => undefined,
    });

    try {
      expect(proxyOptions.dnsObserver).toBeDefined();
      expect(controlHandlers).toBeDefined();
      await controlHandlers.setContext({
        protocolVersion: 1,
        kind: "set_context",
        analysisId,
        runId,
        requestId,
        branch: "reject",
        phase: "before_consent",
        checkpoint: "initial",
        contextSequence: 1,
      });
      const attempt = proxyOptions.dnsObserver.beginResolution("scan-fixture.example.net");
      expect(attempt).not.toBeNull();
      expect(proxyOptions.dnsObserver.completeResolution(attempt, {
        hostname: "scan-fixture.example.net",
        status: "resolved",
        aRecordCount: 1,
        aaaaRecordCount: 0,
        addressClass: "all_public",
        authorization: "authorized",
      })).toBe(true);

      expect(controlHandlers.readFacts({
        protocolVersion: 1,
        kind: "read_dns_facts",
        analysisId,
        runId,
        requestId,
      })).toMatchObject({
        kind: "dns_facts",
        branch: "reject",
        status: "complete",
        attemptsConsumed: 1,
        observations: [{ hostname: "scan-fixture.example.net", phase: "before_consent", checkpoint: "initial" }],
      });
    } finally {
      await running.close();
    }
    expect(controlServerCloseCalls).toBe(1);
  });

  it("rejects malformed or partial public DNS opt-in configuration", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED: "yes",
    }))).rejects.toThrow("privacy_proxy_public_capture_config_invalid");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_PUBLIC_AUDIT_CAPTURE_DNS_ENABLED: "1",
      DS_PUBLIC_AUDIT_CAPTURE_DNS_ANALYSIS_ID: "11111111-1111-4111-8111-111111111111",
    }))).rejects.toThrow("privacy_proxy_public_capture_config_invalid");
  });

  it("applies the production opener byte limit when the test-only cap is absent", async () => {
    const { configuration, proxy } = await createLabPrivacyEgress(validEnvironment({
      DS_LAB_PRIVACY_MAX_RECEIVED_BYTES: undefined,
      DS_PRIVACY_MAX_RECEIVED_BYTES: "8388608",
    }));
    try {
      expect(configuration.maxReceivedBytes).toBe(8_388_608);
      expect(proxy.stats()).toMatchObject({ receivedBytes: 0, budgetExceeded: false });
    } finally {
      await proxy.close();
    }
  });

  it("rejects an opener byte limit outside the production privacy budget", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_PRIVACY_MAX_RECEIVED_BYTES: undefined,
      DS_PRIVACY_MAX_RECEIVED_BYTES: String(PRIVACY_BROWSER_BUDGET.receivedBytes + 1),
    }))).rejects.toThrow("lab_byte_limit_invalid");
  });

  it("rejects run ids, hostnames, aliases, and CA files outside this lab run", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_RUN_ID: "bad.run",
    }))).rejects.toThrow("lab_run_id_invalid");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_HOSTNAME: "talentoypersonas.com",
    }))).rejects.toThrow("lab_hostname_mismatch");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_ALIAS: "some-other-container",
    }))).rejects.toThrow("lab_fixture_alias_mismatch");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_CA_FILE: "relative/fixture.pem",
    }))).rejects.toThrow("lab_fixture_certificate_path_invalid");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_CA_FILE: join(temporaryDirectory, "missing.pem"),
    }))).rejects.toThrow("lab_fixture_certificate_path_invalid");
  });

  it("rejects invalid or conflicting listener and fixture ports", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_PRIVACY_PROXY_PORT: "0",
    }))).rejects.toThrow("lab_port_invalid");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_HTTPS_PORT: "3128",
    }))).rejects.toThrow("lab_ports_conflict");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_HTTP_PORT: "not-a-port",
    }))).rejects.toThrow("lab_port_invalid");
  });

  it("accepts only a private Docker fixture address", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_FIXTURE_ADDRESS: "203.0.113.9",
    }))).rejects.toThrow("lab_fixture_address_invalid");
  });

  it("caps bytes to the production privacy budget and rejects invalid values", async () => {
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_PRIVACY_MAX_RECEIVED_BYTES: "0",
    }))).rejects.toThrow("lab_byte_limit_invalid");
    await expect(resolveLabPrivacyEgressConfiguration(validEnvironment({
      DS_LAB_PRIVACY_MAX_RECEIVED_BYTES: String(PRIVACY_BROWSER_BUDGET.receivedBytes + 1),
    }))).rejects.toThrow("lab_byte_limit_invalid");
  });

  it("fails closed for foreign hostnames, proxy ports, and destinations", async () => {
    const { adapters, proxy } = await createLabPrivacyEgress(validEnvironment());
    try {
      await expect(adapters.lookup("other.example.net")).rejects.toThrow("lab_egress_hostname_blocked");
      expect(() => adapters.connectPinned(adapters.syntheticAddress, 22))
        .toThrow("lab_egress_destination_blocked");
      expect(() => adapters.connectPinned("127.0.0.1", 443))
        .toThrow("lab_egress_destination_blocked");
      expect(() => adapters.httpsRequestFactory({
        hostname: "other.example.net",
        port: 443,
        protocol: "https:",
        path: "/",
      }, () => undefined)).toThrow("lab_egress_request_blocked");
      expect(() => adapters.httpsRequestFactory({
        hostname: HOSTNAME,
        port: 8443,
        protocol: "https:",
        path: "/",
      }, () => undefined)).toThrow("lab_egress_request_blocked");
    } finally {
      await proxy.close();
    }
  });
});

function fakeProxy() {
  return {
    listen: async () => ({ port: 3128 }),
    close: async () => undefined,
    stats: () => ({ openedConnections: 0, receivedBytes: 0, budgetExceeded: false }),
  };
}

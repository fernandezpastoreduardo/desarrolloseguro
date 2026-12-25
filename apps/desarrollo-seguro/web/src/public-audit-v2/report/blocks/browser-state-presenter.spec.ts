import { describe, expect, it } from "vitest";
import {
  collapseRepeatedCapture,
  buildBrowserStateModel,
  isBrowserStateEvidence,
} from "./browser-state-presenter.js";
import { browserProviderName } from "./browser-state-provider-names.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";

type Evidence = Parameters<typeof buildBrowserStateModel>[0];

function browserEvidence(): Evidence {
  return publicAuditReportV2Fixture("browser-state").evidence;
}

describe("buildBrowserStateModel", () => {
  it("returns null when the report has no browser evidence so the section is not rendered", () => {
    const network = publicAuditReportV2Fixture("complete").evidence.filter((item) => !isBrowserStateEvidence(item));
    expect(network.length).toBeGreaterThan(0);
    expect(buildBrowserStateModel(network)).toBeNull();
  });

  it("counts cookies, storage keys and third-party requests", () => {
    const model = buildBrowserStateModel(browserEvidence());
    expect(model?.counts).toEqual({ cookies: 3, storageKeys: 2, requests: 2 });
  });

  it("groups only curated recognitions by provider and keeps unrecognized items out of providers", () => {
    const model = buildBrowserStateModel(browserEvidence());
    expect(model?.providers.map((provider) => provider.providerId)).toEqual(["google-analytics", "hotjar"]);
    expect(model?.providers[0]).toMatchObject({
      name: "Google Analytics",
      category: "analytics",
      categoryLabel: "Analítica",
      cookieCount: 1,
      storageCount: 0,
      requestCount: 1,
    });
    expect(model?.providers[1]).toMatchObject({ name: "hotjar", category: "heatmap", categoryLabel: "Mapa de calor", storageCount: 1 });
    expect(model?.unrecognized).toEqual({ cookies: 2, storageKeys: 1, requests: 1 });
  });

  it("marks seed and null recognitions as not recognized in the rows", () => {
    const model = buildBrowserStateModel(browserEvidence());
    const unrecognized = model?.rows.filter((row) => !row.recognized) ?? [];
    expect(unrecognized.map((row) => row.name)).toEqual(["sesion_publica", "_seed_track", "clave no reconocida #1", "Petición de imagen"]);
    expect(unrecognized.every((row) => row.recognitionLabel === "No reconocido")).toBe(true);
    expect(model?.rows.filter((row) => row.recognized).every((row) => row.recognitionLabel.startsWith("Reconocido: "))).toBe(true);
  });

  it("shows each storage key as published: the label for an unrecognized key, the real name for a recognized one", () => {
    const model = buildBrowserStateModel(browserEvidence());
    expect(model?.rows.find((row) => row.name === "clave no reconocida #1")).toMatchObject({
      typeLabel: "Almacenamiento local", hostname: "example.org", recognized: false,
    });
    expect(model?.rows.find((row) => row.name === "hjSession")).toMatchObject({ typeLabel: "IndexedDB", recognized: true });
    expect(model?.unrecognized.storageKeys).toBe(1);
  });

  it("describes Secure and HttpOnly for cookies and the identifier flag only for requests", () => {
    const model = buildBrowserStateModel(browserEvidence());
    const session = model?.rows.find((row) => row.name === "sesion_publica");
    expect(session).toMatchObject({ typeLabel: "Cookie", hostname: "example.org", attributes: "Secure: sí, HttpOnly: sí", identifierInUrl: "No aplica" });
    const script = model?.rows.find((row) => row.name === "Petición de script");
    expect(script).toMatchObject({ typeLabel: "Petición a un tercero", attributes: "completada, HTTP 200", identifierInUrl: "Sí" });
    const blocked = model?.rows.find((row) => row.name === "Petición de imagen");
    expect(blocked).toMatchObject({ attributes: "bloqueada, sin respuesta", identifierInUrl: "No" });
  });

  it("never exposes values: rows carry only names, keys, domains and labels", () => {
    const model = buildBrowserStateModel(browserEvidence());
    const serialized = JSON.stringify(model);
    expect(serialized).not.toMatch(/"value"|"body"|"url"|"payload"/u);
  });

  it("shows the id as-is for a provider that is not in the curated table", () => {
    expect(browserProviderName("hotjar")).toBe("hotjar");
  });
});

describe("buildBrowserStateModel by phase", () => {
  it("builds the model of one phase only and never mixes the other phase's rows", () => {
    const before = browserEvidence();
    const rejectedRow = { ...before.find((row) => row.type === "cookie")!, phase: "rejected", evidenceRef: "123e4567-e89b-42d3-a456-426614174399" };
    const model = buildBrowserStateModel([...before, rejectedRow] as Evidence, "rejected");
    expect(model?.counts).toEqual({ cookies: 1, storageKeys: 0, requests: 0 });
    expect(model?.rows.map((row) => row.evidenceRef)).toEqual(["123e4567-e89b-42d3-a456-426614174399"]);
    expect(buildBrowserStateModel(before, "rejected")).toBeNull();
  });

  it("defaults to the state before any choice", () => {
    expect(buildBrowserStateModel(browserEvidence())).toEqual(buildBrowserStateModel(browserEvidence(), "before_consent"));
  });
});

describe("buildBrowserStateModel edge cases", () => {
  it("returns null for an empty evidence list", () => {
    expect(buildBrowserStateModel([])).toBeNull();
  });

  it("keeps the per-bucket totals equal to the providers plus the unrecognized items", () => {
    const model = buildBrowserStateModel(browserEvidence());
    expect(model).not.toBeNull();
    const sum = (key: "cookieCount" | "storageCount" | "requestCount") =>
      model!.providers.reduce((total, provider) => total + provider[key], 0);
    expect(sum("cookieCount") + model!.unrecognized.cookies).toBe(model!.counts.cookies);
    expect(sum("storageCount") + model!.unrecognized.storageKeys).toBe(model!.counts.storageKeys);
    expect(sum("requestCount") + model!.unrecognized.requests).toBe(model!.counts.requests);
  });

  it("aggregates several rows of one provider into one summary with per-kind counts", () => {
    const [analytics] = browserEvidence().filter((item) => item.type === "cookie" && item.recognition?.origin === "curated");
    const extra = { ...analytics!, evidenceRef: "123e4567-e89b-42d3-a456-426614174299", name: "_ga_extra" };
    const model = buildBrowserStateModel([...browserEvidence(), extra as Evidence[number]]);
    expect(model?.providers.find((provider) => provider.providerId === "google-analytics")).toMatchObject({ cookieCount: 2 });
    expect(model?.counts.cookies).toBe(4);
  });

  it("never copies fields outside the published shape into the model, even when they carry a value", () => {
    const leaking = browserEvidence().map((item) => ({ ...item, value: "CANARY_VALUE_42", body: "CANARY_BODY_42" }));
    const model = buildBrowserStateModel(leaking as Evidence);
    expect(JSON.stringify(model)).not.toContain("CANARY");
  });

  it("names each curated provider with its published brand spelling", () => {
    expect(browserProviderName("tiktok-pixel")).toBe("TikTok Pixel");
    expect(browserProviderName("hubspot")).toBe("HubSpot");
    expect(browserProviderName("linkedin-insight")).toBe("LinkedIn Insight Tag");
    expect(browserProviderName("google-tag-manager")).toBe("Google Tag Manager");
  });

  it("names all fifteen curated providers, never with their raw identifier", () => {
    const curatedIds = [
      "google-analytics", "google-tag-manager", "google-ads", "meta-pixel", "tiktok-pixel", "linkedin-insight",
      "microsoft-clarity", "matomo-cloud", "hubspot", "pinterest-tag", "criteo", "taboola", "outbrain",
      "adobe-analytics", "yandex-metrica",
    ];
    expect(curatedIds).toHaveLength(15);
    for (const id of curatedIds) {
      expect(browserProviderName(id)).not.toBe(id);
    }
  });
});

describe("collapseRepeatedCapture (informe real: una captura por perfil de navegador)", () => {
  const cookie = (name: string, ref: string) => ({ type: "cookie", phase: "before_consent", evidenceRef: ref, observedAt: `2026-12-25T11:37:0${ref}.000Z`, hostname: "a.example", name, secure: false, httpOnly: false, sameSite: "lax", session: false, setBy: "unknown", firstParty: true, recognition: null }) as never;

  it("shows one copy when the whole sequence repeats exactly", () => {
    const rows = [cookie("a", "1"), cookie("b", "2"), cookie("a", "3"), cookie("b", "4")];
    expect(collapseRepeatedCapture(rows)).toHaveLength(2);
  });

  it("keeps rows when only part repeats or the sequence differs", () => {
    expect(collapseRepeatedCapture([cookie("a", "1"), cookie("a", "2")])).toHaveLength(2);
    expect(collapseRepeatedCapture([cookie("a", "1"), cookie("b", "2")])).toHaveLength(2);
    expect(collapseRepeatedCapture([cookie("a", "1"), cookie("a", "2"), cookie("a", "3")])).toHaveLength(3);
  });
});

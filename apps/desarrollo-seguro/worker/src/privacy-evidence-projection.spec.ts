import { describe, expect, it } from "vitest";
import { projectCookieAuditEvidence, projectPublicPrivacyEvidence } from "./privacy-evidence-projection.js";
import { isSafeHostname } from "./privacy-observation-matching.js";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

function flow(overrides: Partial<PrivacyBrowserFlowObservation> = {}): PrivacyBrowserFlowObservation {
  return {
    status: "evaluated", pageLoaded: true, consentPromptDetected: true, rejectCandidatesEvaluated: null,
    acceptVisibleAtFirstLayer: true, rejectVisibleAtFirstLayer: true,
    actionsToAccept: 1, actionsToReject: 1, preferenceWriteAllowed: true,
    rejectionPersistedAfterReload: true, signalHostsAfterChoice: [], completedHostsAfterChoice: [],
    cookiesAfterChoice: [], storageKeysAfterChoice: [], cookieReadComplete: true, storageReadComplete: true,
    firstEntryPolicyLinks: { status: "unknown", consentComponentDetected: null, consentComponentLink: null, consentComponentDocumentAccess: "unknown", footerLink: null, footerLinkDocumentAccess: "unknown" },
    phaseEvidence: { beforeChoice: null, choiceActionAtMs: null, afterChoice: null, reloadStartedAtMs: null,
      afterReload: null, rejectionChoiceStateAfterReload: "unknown", rejectionChoiceEvidence: null,
      networkRequests: [], networkRequestsComplete: true },
    ...overrides,
  };
}

function observation(overrides: Partial<PrivacyBrowserObservation> = {}): PrivacyBrowserObservation {
  return {
    protocolVersion: 1, requestId: "947dd0c9-564c-4a30-8ce3-efb4ecae9136", hostname: "talentoypersonas.com",
    status: "complete", context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
    bannerDetected: null, candidatesEvaluated: null,
    initial: flow(), policyLinkVisit: { status: "not_applicable", link: null, documentAccess: "not_checked", navigationStartedAtMs: null, beforeNavigation: null, afterNavigation: null },
    accept: flow(), reject: flow(), vendorControlCoverage: "not_applicable", vendorControlCount: 0, vendorControls: [],
    requestCount: 1, blockedRequestCount: 0, requestBudgetExceeded: false, thirdPartyRequestHosts: [], receivedBytes: null,
    ...overrides,
  };
}

function cookie(name: string, domain = ".other.example") {
  return { name, domain, secure: true, httpOnly: false };
}

function vendorWith(provider: string, cookiesAfterDisable: { name: string; domain: string }[] = []) {
  return {
    provider, status: "evaluated" as const, declaredLegitimateInterest: null, toggleCount: 1,
    actionsToDisable: 1, disabled: true, persistedDisabled: true,
    signalHostsAfterDisable: [], completedHostsAfterDisable: [], cookiesAfterDisable,
  };
}

describe("evidencia pública de privacidad: límites de entrada", () => {
  it("admite nombres de cookie de exactamente 128 caracteres y descarta los de 129", () => {
    const name128 = "c".repeat(128);
    const name129 = "d".repeat(129);
    const evidence = projectPublicPrivacyEvidence(observation({
      initial: flow({ cookiesAfterChoice: [cookie(name128), cookie(name129)] }),
    }));
    expect(evidence.cookieNames).toEqual([name128]);
  });

  it("descarta nombres de cookie vacíos y con caracteres de control o DEL", () => {
    const evidence = projectPublicPrivacyEvidence(observation({
      initial: flow({
        cookiesAfterChoice: [cookie(""), cookie("sesion\tid"), cookie("id\x7f"), cookie("_ok")],
      }),
    }));
    expect(evidence.cookieNames).toEqual(["_ok"]);
  });

  it("descarta dominios de cookie con salto de línea aunque pasen la comprobación de tercero", () => {
    const evidence = projectPublicPrivacyEvidence(observation({
      initial: flow({ cookiesAfterChoice: [cookie("_ok", ".evil.example\n.x.example")] }),
    }));
    expect(evidence.domains).toEqual([]);
  });

  it("admite proveedores de 100 caracteres y descarta los de 101 o con control", () => {
    const provider100 = "P".repeat(100);
    const evidence = projectPublicPrivacyEvidence(observation({
      vendorControlCoverage: "complete",
      vendorControlCount: 3,
      vendorControls: [
        vendorWith(provider100),
        vendorWith("Q".repeat(101)),
        vendorWith("Proveedor\nfalso"),
      ],
    }));
    expect(evidence.providers).toEqual([provider100]);
  });

  it("descarta proveedores vacíos", () => {
    const evidence = projectPublicPrivacyEvidence(observation({
      vendorControlCoverage: "complete",
      vendorControlCount: 1,
      vendorControls: [vendorWith("")],
    }));
    expect(evidence.providers).toEqual([]);
  });

  it("filtra nombres y dominios inválidos también en los controles de proveedor", () => {
    const evidence = projectPublicPrivacyEvidence(observation({
      vendorControlCoverage: "complete",
      vendorControlCount: 1,
      vendorControls: [vendorWith("Vendor Válido", [
        { name: "", domain: ".vendor.example.org" },
        { name: "cookie\u0001", domain: ".vendor.example.org" },
        { name: "vendor_ok", domain: ".vendor\n.example.org" },
        { name: "vendor_ok2", domain: ".vendor.example.org" },
      ])],
    }));
    // El nombre de una cookie de proveedor se valida por separado del dominio: "vendor_ok" conserva su nombre limpio.
    expect(evidence.cookieNames).toEqual(["vendor_ok", "vendor_ok2"]);
    expect(evidence.domains).toEqual(["vendor.example.org"]);
  });

  it("descarta hosts de señal o completados que no son seguros, sin contaminar los válidos", () => {
    const evidence = projectPublicPrivacyEvidence(observation({
      initial: flow({
        signalHostsAfterChoice: ["cdn.example.net\n.evil.example", "cdn.example.net"],
        completedHostsAfterChoice: ["", "   ", "cdn.example.net"],
      }),
    }));
    expect(evidence.domains).toEqual(["cdn.example.net"]);
  });

  it("acepta un host de 253 caracteres y rechaza uno de 254 en isSafeHostname", () => {
    const host253 = ["a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(61)].join(".");
    const host254 = ["a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(62)].join(".");
    expect(host253).toHaveLength(253);
    expect(host254).toHaveLength(254);
    expect(isSafeHostname(host253)).toBe(true);
    expect(isSafeHostname(host254)).toBe(false);
    expect(isSafeHostname(`.${host253}.`)).toBe(true);
    expect(isSafeHostname(`.${host254}`)).toBe(false);
  });

  it("rechaza hosts vacíos o formados solo por puntos", () => {
    expect(isSafeHostname("")).toBe(false);
    expect(isSafeHostname(".")).toBe(false);
    expect(isSafeHostname("..")).toBe(false);
  });
});

describe("auditoría de cookies: captura incompleta", () => {
  it("no publica recuento cuando la lectura de cookies no fue completa y mantiene la muestra acotada", () => {
    const cookies = Array.from({ length: 20 }, (_, index) => cookie(`cookie_${index}`));
    const audit = projectCookieAuditEvidence(observation({
      accept: flow({
        phaseEvidence: {
          ...flow().phaseEvidence,
          afterChoice: { capturedAtMs: 5, cookies, storageKeys: [], cookieReadComplete: false, storageReadComplete: true },
        },
      }),
    }));
    expect(audit.accept.afterChoice).toMatchObject({ complete: false, cookieCount: null, matchedCookieCount: 0 });
    expect(audit.accept.afterChoice?.cookies).toHaveLength(15);
  });
});

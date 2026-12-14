import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { FIRST_ENTRY_POLICY_ACCESS_VERSION, type FirstEntryPolicyAccess } from "@desarrolloseguro/core/first-entry-policy-access";
import { FirstEntryPolicyAccessSection } from "./first-entry-policy-access-section.js";

const access = (overrides: Partial<FirstEntryPolicyAccess> = {}): FirstEntryPolicyAccess => ({
  policyVersion: FIRST_ENTRY_POLICY_ACCESS_VERSION,
  status: "pass",
  reasonCode: "consent_component_link_accessible",
  consentPromptDetected: true,
  thirdPartyCookieDetected: true,
  nonEssentialThirdPartyStorageDetected: true,
  linkLocation: "consent_component",
  link: { hostname: "example.net", path: "/privacy", kind: "privacy" },
  documentAccess: "accessible",
  ...overrides,
});

describe("FirstEntryPolicyAccessSection", () => {
  afterEach(cleanup);

  it("presents a consent finding and the recorded legal link", () => {
    render(<FirstEntryPolicyAccessSection access={access({ status: "fail", reasonCode: "consent_link_missing", linkLocation: "none", link: null, documentAccess: "not_checked" })} />);

    expect(screen.getByRole("heading", { name: "Acceso a información legal" })).toBeVisible();
    expect(screen.getByText("Comprobación incumplida")).toBeVisible();
    expect(screen.getByText(/el aviso de consentimiento no contiene un enlace visible/i)).toBeVisible();
    expect(screen.getByText("Cookie de terceros").parentElement).toHaveTextContent("Detectada");
  });

  it("shows that a privacy link in the information notice is accessible without consent when no third-party cookie was observed", () => {
    render(<FirstEntryPolicyAccessSection access={access({
      reasonCode: "information_notice_link_accessible_without_consent",
      consentPromptDetected: false,
      thirdPartyCookieDetected: false,
      nonEssentialThirdPartyStorageDetected: false,
      linkLocation: "information_notice",
    })} />);

    expect(screen.getByText(/no se solicitó consentimiento y no se detectaron cookies de terceros/i)).toBeVisible();
    expect(screen.getByRole("link", { name: "example.net/privacy" })).toHaveAttribute("href", "https://example.net/privacy");
  });

  it("keeps incomplete evidence distinct and displays the policy-link visit inventory", async () => {
    render(<FirstEntryPolicyAccessSection access={access({
      status: "unknown",
      reasonCode: "auditor_error",
      consentPromptDetected: null,
      thirdPartyCookieDetected: null,
      nonEssentialThirdPartyStorageDetected: null,
      linkLocation: "unknown",
      policyLinkVisit: {
        status: "evaluated",
        link: { hostname: "example.net", path: "/privacy", kind: "privacy" },
        documentAccess: "accessible",
        navigationStartedAtMs: 40,
        beforeNavigation: { capturedAtMs: 30, cookies: [], storageKeys: [], cookieReadComplete: true, storageReadComplete: true },
        afterNavigation: {
          capturedAtMs: 180,
          cookies: [{ name: "session", domain: "example.net", secure: true, httpOnly: true, sameSite: "Strict", expiresAtUnixSeconds: null }],
          storageKeys: [{ name: "theme", domain: "example.net", kind: "local" }],
          cookieReadComplete: true,
          storageReadComplete: false,
        },
      },
    })} />);

    expect(screen.getByText("No se pudo comprobar")).toBeVisible();
    expect(screen.getByText("No determinado")).toBeVisible();
    expect(screen.getByText("No se pudo atribuir todo el almacenamiento observado a una finalidad no esencial.")).toBeVisible();
    expect(screen.getByText("Estado observado al abrir el enlace en un contexto nuevo")).toBeVisible();
    await userEvent.setup().click(screen.getByText("Estado observado al abrir el enlace en un contexto nuevo"));
    expect(screen.getByText(/Cookie session · example\.net · Secure · HttpOnly · SameSite=Strict · cookie de sesión/u)).toBeVisible();
    expect(screen.getByText(/Almacenamiento local · theme · example\.net/u)).toBeVisible();
    expect(screen.queryByText(/valor de cookie/i)).toBeNull();
  });
});

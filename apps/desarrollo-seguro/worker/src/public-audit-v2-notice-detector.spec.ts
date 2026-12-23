import { describe, expect, it } from "vitest";
import { CMP_SIGNATURE_CATALOG_VERSION } from "./public-audit-v2-cmp-signature-catalog.js";
import { detectPublicAuditV2Notice } from "./public-audit-v2-notice-detector.js";
import {
  acceptOnlyBanner,
  bannerWithRejectControl,
  clearPage,
  clearPageWithInaccessibleFrame,
  knownCmpBanner,
  multipleRejectControls,
  noticeInIframe,
  noticeInOpenShadowRoot,
  truncatedClearPage,
  unknownCmpWithSignals,
} from "./public-audit-v2-notice-fixtures.js";

describe("detectPublicAuditV2Notice", () => {
  it("acredita ausencia solo con recorrido completo y sin señales", () => {
    const result = detectPublicAuditV2Notice(clearPage());
    expect(result.state).toBe("absent_untruncated");
    expect(result.reasons).toEqual([]);
    expect(result.counts).toEqual({ scopesWalked: 1, nodesWalked: 2, inaccessibleFrames: 0 });
  });

  it("clasifica un banner con control de rechazo genérico como aviso presente no reconocido", () => {
    const result = detectPublicAuditV2Notice(bannerWithRejectControl());
    expect(result.state).toBe("notice_present_not_recognized");
    expect(result.reasons).toEqual(["generic_notice_signal", "accept_control_present", "reject_control_present"]);
    expect(result.recognizedCmpIds).toEqual([]);
  });

  it("trata un banner con solo Aceptar como aviso presente no reconocido", () => {
    const result = detectPublicAuditV2Notice(acceptOnlyBanner());
    expect(result.state).toBe("notice_present_not_recognized");
    expect(result.reasons).toEqual(["generic_notice_signal", "accept_control_present"]);
  });

  it("detecta avisos dentro de iframes accesibles", () => {
    const result = detectPublicAuditV2Notice(noticeInIframe(null));
    expect(result.state).toBe("notice_present_not_recognized");
    expect(result.counts.scopesWalked).toBe(2);
  });

  it("reconoce un CMP del catálogo dentro de un iframe accesible", () => {
    const result = detectPublicAuditV2Notice(noticeInIframe("CybotCookiebotDialogBodyButtonDecline"));
    expect(result.state).toBe("notice_present_recognized");
    expect(result.recognizedCmpIds).toEqual(["cookiebot"]);
  });

  it("detecta avisos en shadow DOM abierto", () => {
    const result = detectPublicAuditV2Notice(noticeInOpenShadowRoot());
    expect(result.state).toBe("notice_present_not_recognized");
    expect(result.reasons).toEqual(["generic_notice_signal", "settings_control_present"]);
    expect(result.counts.nodesWalked).toBe(3);
  });

  it("reconoce un CMP del catálogo por su identificador DOM sin distinguir mayúsculas", () => {
    const result = detectPublicAuditV2Notice(knownCmpBanner("ONETRUST-REJECT-ALL-HANDLER"));
    expect(result.state).toBe("notice_present_recognized");
    expect(result.recognizedCmpIds).toEqual(["onetrust"]);
    expect(result.reasons).toEqual([]);
  });

  it("reconoce el contenedor documentado de Cookiebot como aviso presente reconocido", () => {
    const result = detectPublicAuditV2Notice(knownCmpBanner("CybotCookiebotDialog"));
    expect(result.state).toBe("notice_present_recognized");
    expect(result.recognizedCmpIds).toEqual(["cookiebot"]);
  });

  it("reconoce un botón observado de Cookiebot de aceptación como aviso presente reconocido", () => {
    const result = detectPublicAuditV2Notice(knownCmpBanner("CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll"));
    expect(result.state).toBe("notice_present_recognized");
    expect(result.recognizedCmpIds).toEqual(["cookiebot"]);
  });

  it("no reconoce un CMP desconocido con señales de TCF", () => {
    const result = detectPublicAuditV2Notice(unknownCmpWithSignals());
    expect(result.state).toBe("notice_present_not_recognized");
    expect(result.reasons).toEqual(["tcf_api_present"]);
  });

  it("marca como no evaluable una captura truncada sin señales", () => {
    const result = detectPublicAuditV2Notice(truncatedClearPage("dom"));
    expect(result.state).toBe("not_evaluable_truncated");
    expect(result.reasons).toEqual(["dom_truncated"]);
  });

  it("mantiene el aviso reconocido aunque la captura esté truncada", () => {
    const snapshot = { ...knownCmpBanner("onetrust-reject-all-handler"), truncation: "tree" as const };
    const result = detectPublicAuditV2Notice(snapshot);
    expect(result.state).toBe("notice_present_recognized");
  });

  it("no acredita ausencia si hay un iframe inaccesible", () => {
    const result = detectPublicAuditV2Notice(clearPageWithInaccessibleFrame());
    expect(result.state).toBe("not_evaluable_truncated");
    expect(result.reasons).toEqual(["frame_inaccessible"]);
    expect(result.counts.inaccessibleFrames).toBe(1);
  });

  it("señala dos controles de rechazo distintos como aviso no reconocido", () => {
    const result = detectPublicAuditV2Notice(multipleRejectControls());
    expect(result.state).toBe("notice_present_not_recognized");
    expect(result.reasons).toContain("multiple_reject_controls");
  });

  it("rechaza un snapshot sin ámbito de documento principal", () => {
    expect(() => detectPublicAuditV2Notice({ truncation: null, tcfApiPresent: false, scopes: [] })).toThrow(
      "notice_snapshot_document_scope_invalid",
    );
  });

  it("no emite textos, URLs ni valores de cookies en el resultado", () => {
    const serialized = JSON.stringify(detectPublicAuditV2Notice(bannerWithRejectControl()));
    expect(serialized).not.toMatch(/Rechazar|Aceptar|https?:\/\//u);
    expect(serialized).toContain(CMP_SIGNATURE_CATALOG_VERSION);
  });
});

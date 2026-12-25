import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_OPEN_CONSENT_EXCLUDED_NAMES,
  PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES,
  isOpenConsentOptionsName,
} from "./public-audit-v2-consent-open-vocabulary.js";

/*
 * Literal aprobado: dictamen 39, §4 («Configurar», segundo nivel). Solo se pulsa dentro de un contenedor de consentimiento
 * (criterio Q13). Cambiar cualquiera de estas listas exige decisión expresa y revisión jurídica.
 */
const APPROVED_OPEN_NAMES = [
  "Configurar",
  "Personalizar",
  "Gestionar cookies",
  "Gestionar preferencias",
  "Preferencias",
  "Ajustes de privacidad",
  "Configuración de privacidad",
  "Settings",
  "Manage cookies",
  "Manage preferences",
  "Privacy settings",
  "Customize",
];

const APPROVED_EXCLUDED_NAMES = [
  "Continuar",
  "Entendido",
  "De acuerdo",
  "OK",
  "Cerrar",
  "Ver más",
  "Más información",
  "Ir a la política",
];

describe("vocabulario de apertura de segundo nivel (dictamen 39, §4)", () => {
  it("la lista positiva es exactamente la aprobada, en su orden", () => {
    expect(PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES).toEqual(APPROVED_OPEN_NAMES);
  });

  it("la lista negativa es exactamente la aprobada", () => {
    expect(PUBLIC_AUDIT_V2_OPEN_CONSENT_EXCLUDED_NAMES).toEqual(APPROVED_EXCLUDED_NAMES);
  });

  it.each(APPROVED_OPEN_NAMES)("«%s» es un nombre de apertura aprobado", (name) => {
    expect(isOpenConsentOptionsName(name)).toBe(true);
  });

  it.each([
    "Configura", "Personalitza", "Personalitzar", "Gestionar galetes", "Gestionar preferències", "Preferències",
    "Ajustos de privacitat", "Configuració de privacitat",
    "Xestionar cookies", "Xestionar preferencias", "Axustes de privacidade", "Configuración de privacidade",
    "Konfiguratu", "Pertsonalizatu", "Cookieak kudeatu", "Hobespenak kudeatu", "Hobespenak", "Pribatutasun-ezarpenak",
    "Pribatutasunaren konfigurazioa",
  ])("«%s», traducción de una apertura aprobada, también abre", (name) => {
    expect(isOpenConsentOptionsName(name)).toBe(true);
  });

  it.each(APPROVED_EXCLUDED_NAMES)("«%s» de la lista negativa no abre opciones", (name) => {
    expect(isOpenConsentOptionsName(name)).toBe(false);
  });

  it.each([
    "Configurar cookies",
    "Configurar las cookies",
    "Configuración de cookies",
    "Gestionar las cookies",
    "Gestionar consentimiento",
    "Ajustes",
    "Cookie settings",
    "Configure cookies",
    "Manage settings",
    "Preferencias de cookies",
  ])("«%s» no está en la lista aprobada y no abre opciones", (name) => {
    expect(isOpenConsentOptionsName(name)).toBe(false);
  });

  it("«Guardar preferencias» no es apertura: es confirmación tras modificar opciones", () => {
    expect(isOpenConsentOptionsName("Guardar preferencias")).toBe(false);
  });

  it("aceptar y rechazar no son apertura", () => {
    for (const name of ["Aceptar", "Aceptar todo", "Accept all", "Rechazar todo", "Reject all"]) {
      expect(isOpenConsentOptionsName(name)).toBe(false);
    }
  });
});

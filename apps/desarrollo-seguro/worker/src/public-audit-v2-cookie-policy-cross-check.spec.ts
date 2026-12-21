import { describe, expect, it } from "vitest";
import {
  CMP_POLICY_HTML,
  FREE_TEXT_POLICY_HTML,
  LIST_POLICY_HTML,
  POLICY_MARKER_TEXT,
  SITE_HOSTNAME,
  SYNTHETIC_OBSERVATIONS,
  SYNTHETIC_RECOGNIZER,
  TABLE_POLICY_HTML,
} from "./public-audit-v2-cookie-policy-cross-check-fixtures.js";
import { crossCheckCookiePolicy } from "./public-audit-v2-cookie-policy-cross-check.js";
import { MAX_COOKIE_POLICY_BYTES, readCookiePolicy } from "./public-audit-v2-cookie-policy-reader.js";
import type { PreChoiceCookieObservation } from "./public-audit-v2-cookie-policy-cross-check-types.js";

function tableWith(rows: readonly [string, string][]): string {
  const body = rows.map(([name, category]) => `<tr><td>${name}</td><td>${category}</td></tr>`).join("");
  return `<table><tr><th>Nombre</th><th>Finalidad</th></tr>${body}</table>`;
}

function observe(...names: string[]): PreChoiceCookieObservation[] {
  return names.map((name) => ({ name, domain: ".tercero.example" }));
}

function crossCheck(markup: string, observations: readonly PreChoiceCookieObservation[]) {
  return crossCheckCookiePolicy(
    { policy: readCookiePolicy(markup), observedCookies: observations, siteHostname: SITE_HOSTNAME },
    SYNTHETIC_RECOGNIZER,
  );
}

describe("cruce política y cookies observadas (CP4)", () => {
  describe("criterios de la especificación con política leída", () => {
    it("criterio 1 sustituido: una cookie no reconocida declarada como analítica no cuenta como no exenta", () => {
      const result = crossCheck(tableWith([["_declarada", "Analítica"]]), observe("_declarada"));
      expect(result.policyRead).toBe(true);
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "indeterminate", reason: "policy_only_pending_decision" });
      expect(result.cookies[0]?.declaredPurpose).toEqual({ status: "declared", category: "analytics" });
    });

    it("criterio 2: una cookie declarada solo como técnica no se declara ni cuenta", () => {
      const result = crossCheck(TABLE_POLICY_HTML, observe("sesion_tienda"));
      expect(result.cookies[0]?.declaredPurpose).toEqual({ status: "not_declared" });
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "unrecognized" });
    });

    it("criterio 3: el catálogo prevalece sobre una declaración de seguimiento y registra la discrepancia", () => {
      const result = crossCheck(tableWith([["_sad", "Seguimiento"]]), [{ name: "_sad", domain: ".anuncios.example" }]);
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "non_exempt", category: "advertising" });
      expect(result.cookies[0]?.discrepancy).toEqual({
        kind: "declared_category_differs_from_catalog",
        declaredCategories: ["tracking"],
        catalogCategory: "advertising",
      });
    });

    it("criterio 4: una cookie no declarada y no reconocida no cuenta y no genera discrepancia", () => {
      const result = crossCheck(TABLE_POLICY_HTML, [{ name: "_sin_declarar", domain: ".tercero.example" }]);
      expect(result.cookies[0]).toMatchObject({
        legalClassification: { status: "unrecognized" },
        discrepancy: null,
        verifiedPurpose: { status: "not_verified" },
      });
    });

    it("criterio 5: un encabezado multicategoría no declara sus cookies", () => {
      const result = crossCheck(LIST_POLICY_HTML, observe("_multi_lista"));
      expect(result.cookies[0]?.declaredPurpose).toEqual({ status: "not_declared" });
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "unrecognized" });
    });

    it("criterio 6: la comparación de nombres es exacta; prefijos y mayúsculas no cuentan", () => {
      const result = crossCheck(CMP_POLICY_HTML, observe("_PK_ID", "_pk_id_x", "_pk_i"));
      expect(result.cookies.map((cookie) => cookie.declaredPurpose)).toEqual([
        { status: "not_declared" },
        { status: "not_declared" },
        { status: "not_declared" },
      ]);
    });

    it("criterio 6 positivo: el nombre exacto de un CMP reconocido se declara", () => {
      const result = crossCheck(CMP_POLICY_HTML, observe("_pk_id"));
      expect(result.cookies[0]?.declaredPurpose).toEqual({ status: "declared", category: "tracking" });
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "indeterminate", reason: "policy_only_pending_decision" });
    });

    it("un mismo nombre declarado en dos categorías queda ambiguo y no clasifica por la política", () => {
      const markup = tableWith([["_dup", "Analítica"], ["_dup", "Redes sociales"]]);
      const result = crossCheck(markup, observe("_dup"));
      expect(result.cookies[0]?.declaredPurpose).toEqual({ status: "ambiguous", categories: ["analytics", "social"] });
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "indeterminate", reason: "policy_ambiguous" });
    });
  });

  describe("formatos de declaración (fixtures de R4 y R5)", () => {
    it("tabla HTML: declaraciones de nombre y categoría, con celdas multicategoría excluidas", () => {
      const result = crossCheck(TABLE_POLICY_HTML, observe("_ga", "_fbp", "_multi"));
      expect(result.cookies.map((cookie) => cookie.declaredPurpose)).toEqual([
        { status: "declared", category: "analytics" },
        { status: "declared", category: "advertising" },
        { status: "not_declared" },
      ]);
    });

    it("declaración de CMP: la tabla Cookie/Categoría declara seguimiento", () => {
      const result = crossCheck(CMP_POLICY_HTML, observe("_pk_id", "cmp_consent"));
      expect(result.cookies[0]?.declaredPurpose).toEqual({ status: "declared", category: "tracking" });
      expect(result.cookies[1]?.declaredPurpose).toEqual({ status: "not_declared" });
    });

    it("lista: un encabezado de una sola categoría declara sus nombres y el encabezado técnico no", () => {
      const result = crossCheck(LIST_POLICY_HTML, observe("_ga_lista", "sesion_tienda", "_so"));
      expect(result.cookies.map((cookie) => cookie.declaredPurpose)).toEqual([
        { status: "declared", category: "analytics" },
        { status: "not_declared" },
        { status: "declared", category: "social" },
      ]);
    });

    it("texto libre: encabezados de párrafo declaran los nombres siguientes", () => {
      const result = crossCheck(FREE_TEXT_POLICY_HTML, observe("_pk_track", "hotjar_rec"));
      expect(result.cookies.map((cookie) => cookie.declaredPurpose)).toEqual([
        { status: "declared", category: "tracking" },
        { status: "declared", category: "heatmap" },
      ]);
    });
  });

  describe("política no leída (decisión 5)", () => {
    it("una política demasiado grande deja el catálogo como única fuente", () => {
      const oversized = "a".repeat(MAX_COOKIE_POLICY_BYTES + 1);
      const result = crossCheck(oversized, observe("_an", "_declarada"));
      expect(result.policyRead).toBe(false);
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "non_exempt", category: "analytics" });
      expect(result.cookies[1]?.declaredPurpose).toEqual({ status: "policy_not_read" });
      expect(result.cookies[1]?.legalClassification).toEqual({ status: "unrecognized" });
    });

    it("una política no interpretable no cambia el resultado del catálogo", () => {
      const result = crossCheck("", observe("_an"));
      expect(result.policyRead).toBe(false);
      expect(result.cookies[0]).toMatchObject({
        declaredPurpose: { status: "policy_not_read" },
        legalClassification: { status: "non_exempt", category: "analytics" },
        discrepancy: null,
      });
    });
  });

  describe("salida sin texto ni datos de la política", () => {
    it("ningún campo de la salida contiene el texto de la política", () => {
      const result = crossCheck(FREE_TEXT_POLICY_HTML, observe("_pk_track", "hotjar_rec"));
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(POLICY_MARKER_TEXT);
      expect(serialized).not.toContain("Esta frase");
      expect(serialized).not.toContain("http");
    });
  });

  describe("forma de la salida y pureza", () => {
    it("devuelve un resultado por observación, en el mismo orden", () => {
      const result = crossCheck(TABLE_POLICY_HTML, SYNTHETIC_OBSERVATIONS);
      expect(result.cookies.map((cookie) => cookie.name)).toEqual(SYNTHETIC_OBSERVATIONS.map((observation) => observation.name));
    });

    it("sin observaciones devuelve una lista vacía", () => {
      const result = crossCheck(TABLE_POLICY_HTML, []);
      expect(result).toEqual({ policyRead: true, cookies: [] });
    });

    it("el mismo nombre en dos dominios produce dos resultados independientes", () => {
      const result = crossCheck(TABLE_POLICY_HTML, [
        { name: "_an", domain: ".analitica.example" },
        { name: "_an", domain: ".otro.example" },
      ]);
      expect(result.cookies).toHaveLength(2);
      expect(result.cookies[0]?.legalClassification).toEqual(result.cookies[1]?.legalClassification);
    });

    it("no modifica las observaciones de entrada y es determinista", () => {
      const observations = observe("_an", "_sad");
      const snapshot = JSON.stringify(observations);
      const first = crossCheck(TABLE_POLICY_HTML, observations);
      const second = crossCheck(TABLE_POLICY_HTML, observations);
      expect(JSON.stringify(observations)).toBe(snapshot);
      expect(second).toEqual(first);
    });
  });

  describe("integración con el catálogo real", () => {
    it("reconoce _ga de primera parte con el catálogo por defecto y registra la discrepancia con seguimiento", () => {
      const result = crossCheckCookiePolicy({
        policy: readCookiePolicy(tableWith([["_ga", "Seguimiento"]])),
        observedCookies: [{ name: "_ga", domain: `.${SITE_HOSTNAME}` }],
        siteHostname: SITE_HOSTNAME,
      });
      expect(result.cookies[0]?.legalClassification).toEqual({ status: "non_exempt", category: "analytics" });
      expect(result.cookies[0]?.verifiedPurpose).toMatchObject({ status: "catalog_match", providerId: "google-analytics" });
      expect(result.cookies[0]?.discrepancy).toEqual({
        kind: "declared_category_differs_from_catalog",
        declaredCategories: ["tracking"],
        catalogCategory: "analytics",
      });
    });
  });
});

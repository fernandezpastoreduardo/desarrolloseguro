import { describe, expect, it } from "vitest";
import type { LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import {
  getLegalFindingInfringementLabel,
  getLegalFindingMaximumLabel,
  getLegalFindingPrecept,
} from "./legal-finding-labels.js";

const finding = {
  articles: [
    { law: "LSSI", article: "22.2", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "38.4.g", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
  ],
  infringementClass: "minor",
  sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30_000 },
} as unknown as LegalCookieFinding;

describe("legal finding labels", () => {
  it("names a minor infringement in Spanish", () => {
    expect(getLegalFindingInfringementLabel(finding)).toBe("Infracción leve");
  });

  it("lists the LSSI articles as the precept", () => {
    expect(getLegalFindingPrecept(finding)).toBe("LSSI, artículos 22.2, 38.4.g");
  });

  it("formats the statutory maximum in euros", () => {
    expect(getLegalFindingMaximumLabel(finding)).toBe("Hasta 30.000 €");
  });
});

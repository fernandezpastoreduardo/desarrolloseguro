import { describe, expect, it } from "vitest";
import type { LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import { getLegalFindingPrecept, getLegalFindingPublishedArticles } from "./legal-finding-labels.js";

const finding = {
  articles: [
    { law: "LSSI", article: "22.2", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "38.4.g", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "39.1.c", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "43.1", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
  ],
  infringementClass: "minor",
  sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30_000 },
} as unknown as LegalCookieFinding;

describe("legal finding labels (AMT1)", () => {
  it("names only the duty precept, art. 22.2, as the published precept", () => {
    expect(getLegalFindingPrecept()).toBe("LSSI, artículo 22.2");
  });

  it("keeps only the 22.2 article from the stored articles and drops the sanction articles", () => {
    expect(getLegalFindingPublishedArticles(finding).map(({ article }) => article)).toEqual(["22.2"]);
  });
});

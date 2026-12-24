import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";
import { LegalFindingArticle } from "./legal-finding-article.js";

// Hallazgo almacenado con los datos antiguos: el JSON conserva artículos y cuantía, pero la web no los muestra (AMT1).
const storedFinding = {
  ruleId: "lssi-cookie-no-prior-consent-v1",
  ruleVersion: "1.0.0",
  status: "accredited",
  title: "Uso de cookies analíticas o de seguimiento antes del consentimiento",
  description: "El navegador limpio registró cookies no exentas antes de obtener consentimiento válido.",
  jurisdiction: "ES",
  articles: [
    { law: "LSSI", article: "22.2", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "38.4.g", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "39.1.c", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
    { law: "LSSI", article: "43.1", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
  ],
  infringementClass: "minor",
  sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30000 },
  authority: "Agencia Española de Protección de Datos",
  evidence: [],
  evidenceComplete: true,
} as unknown as LegalCookieFinding;

const FORBIDDEN_V1 = /30\.000|30000|(?<![\d.])(?:38\.4|39\.1|43\.1)(?!\d)|Multa|multa|€|Tipificación|Infracción leve/u;

describe("AMT1 · tarjeta legal almacenada sin cuantía ni artículos sancionadores", () => {
  it("no muestra multa, tipificación ni artículos distintos de 22.2", () => {
    const { container } = render(<LegalFindingArticle finding={storedFinding} />);
    expect(container.textContent).not.toMatch(FORBIDDEN_V1);
  });

  it("conserva el precepto del artículo 22.2 y la conducta", () => {
    const { container } = render(<LegalFindingArticle finding={storedFinding} />);
    expect(container.textContent).toContain("LSSI, artículo 22.2");
    expect(container.textContent).toContain(storedFinding.description);
  });
});

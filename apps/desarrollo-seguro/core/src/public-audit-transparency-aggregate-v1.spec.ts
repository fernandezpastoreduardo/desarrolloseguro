import { describe, expect, it } from "vitest";
import {
  aggregatePublicAuditTransparencyPartnersV1,
  type PublicAuditTransparencyDeclaredPartnerV1,
} from "./public-audit-transparency-aggregate-v1.js";

const information = (dataCategories: number[], extra: Partial<NonNullable<PublicAuditTransparencyDeclaredPartnerV1["information"]>> = {}) =>
  ({ dataCategories, features: [], specialFeatures: [], purposes: [1], specialPurposes: [], ...extra });
const partner = (id: number | null, name: string, data: PublicAuditTransparencyDeclaredPartnerV1["information"]) =>
  ({ tcfId: id, name, removed: false, information: data });

describe("agregado de lo declarado por el aviso (spec TR1)", () => {
  it("muestra una vez cada categoría con cuántos socios la declaran, sin nombres ni identificadores", () => {
    const result = aggregatePublicAuditTransparencyPartnersV1([
      partner(755, "Socio Ficticio Uno", information([1, 1, 6], { features: [2] })),
      partner(756, "Socio Ficticio Dos", information([1], { specialFeatures: [2] })),
    ], { incomplete: false });

    expect(result.list).toEqual({ total: 2, withoutInformation: 0, incomplete: false, categories: [
      { group: "data", id: 1, partners: 2 }, { group: "data", id: 6, partners: 1 },
      { group: "feature", id: 2, partners: 1 }, { group: "special_feature", id: 2, partners: 1 },
    ] });
    expect(JSON.stringify(result)).not.toMatch(/Ficticio|755|756/u);
  });

  it("deduplica por identificador y, sin él, por nombre exacto; omite los eliminados", () => {
    const result = aggregatePublicAuditTransparencyPartnersV1([
      partner(7, "Alfa", information([1])),
      partner(7, "Alfa SL", information([2])),
      partner(null, "Beta", information([1])),
      partner(null, "Beta", information([1])),
      { ...partner(9, "Gamma", information([3])), removed: true },
    ], { incomplete: false });

    expect(result.list).toEqual({ total: 2, withoutInformation: 0, incomplete: false, categories: [
      { group: "data", id: 1, partners: 2 }, { group: "data", id: 2, partners: 1 },
    ] });
  });

  it("cuenta los socios sin información y los que no declaran ninguna finalidad", () => {
    const result = aggregatePublicAuditTransparencyPartnersV1([
      partner(1, "A", null),
      partner(2, "B", information([1], { purposes: [], specialPurposes: [] })),
      partner(3, "C", information([1], { purposes: [], specialPurposes: [2] })),
    ], { incomplete: false });

    expect(result.list).toMatchObject({ total: 3, withoutInformation: 1 });
    expect(result.partnersWithoutPurpose).toBe(1);
  });

  it("conserva una categoría desconocida y marca la lista como incompleta", () => {
    const result = aggregatePublicAuditTransparencyPartnersV1([partner(1, "A", information([99]))], { incomplete: false });
    expect(result.list).toMatchObject({ incomplete: true, categories: [{ group: "data", id: 99, partners: 1 }] });
  });

  it("sin socios no afirma nada", () => {
    expect(aggregatePublicAuditTransparencyPartnersV1([], { incomplete: false }))
      .toEqual({ list: null, partnersWithoutPurpose: null });
  });
});

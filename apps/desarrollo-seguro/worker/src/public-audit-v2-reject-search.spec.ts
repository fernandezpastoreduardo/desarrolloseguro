import { describe, expect, it } from "vitest";
import {
  acceptOnlyBanner,
  bannerWithRejectControl,
  clearPage,
  truncatedClearPage,
} from "./public-audit-v2-notice-fixtures.js";
import { noticeSearchOf, rejectSearchLimitationOf } from "./public-audit-v2-reject-search.js";

const twice = (snapshot: ReturnType<typeof clearPage>, consentContainer?: boolean) => {
  const load = { snapshot, controlNodes: consentContainer === undefined ? [] : [{ consentContainer }] };
  return [load, load];
};
// Diálogo que no habla de cookies ni tiene controles de consentimiento (asistente oculto de casarurallola).
const unrelatedDialog = (): ReturnType<typeof clearPage> => ({
  ...clearPage(), scopes: [{ kind: "document", nodes: [{ tag: "section", role: "dialog" }] }],
});

describe("causa de la búsqueda de rechazo concluida (INC56)", () => {
  it.each([
    ["sin aviso en las dos cargas", twice(clearPage()), "consent_notice_not_located"],
    ["diálogo ajeno al consentimiento", twice(unrelatedDialog()), "consent_notice_not_located"],
    ["aviso informativo en contenedor de cookies", twice(unrelatedDialog(), true), "consent_reject_option_not_located"],
    ["señal de aceptar sin contexto", twice(acceptOnlyBanner()), "consent_reject_control_not_located"],
    ["árbol truncado", twice(truncatedClearPage("dom")), "consent_reject_control_not_located"],
    ["una carga sin captura", [{ snapshot: clearPage(), controlNodes: [] }, { controlNodes: [] }], "consent_reject_control_not_located"],
  ] as const)("%s", (_case, loads, limitation) => {
    expect(rejectSearchLimitationOf(noticeSearchOf(loads))).toBe(limitation);
  });

  it("no concluye si el detector ve un control de rechazo que el paso no localizó", () => {
    expect(rejectSearchLimitationOf(noticeSearchOf(twice(bannerWithRejectControl())))).toBeUndefined();
  });
});

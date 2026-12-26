import { existsSync, appendFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import { assessPublicAuditSingleScoreV1 } from "@desarrolloseguro/core/public-audit-single-score-v1";
import { buildPublicAuditSingleScoreControls } from "./public-audit-single-score-controls.js";
import { noticeSearchOf, rejectSearchLimitationOf } from "./public-audit-v2-reject-search.js";
import { CMP_BANK_MANAGERS } from "./public-audit-v2-cmp-bank-managers-fixtures.js";
import {
  CMP_BANK_HOST,
  CMP_BANK_LANGUAGES,
  CMP_BANK_VARIANTS,
  renderCmpBankFrame,
  renderCmpBankPage,
  type CmpBankLanguage,
  type CmpBankVariant,
} from "./public-audit-v2-cmp-bank-pages-fixtures.js";

/*
 * Banco de avisos de cookies (spec de rechazo, «Banco local de avisos»). Chromium real contra un servidor loopback a través
 * de un proxy HTTP loopback; sin red externa. El motor debe concluir en cada caso: rechaza, o dice que no hay opción.
 * Por defecto corre una muestra que cubre cada gestor y cada variante; `DS_CMP_BANK=full` corre la matriz completa.
 */
type BankCase = { manager: string; variant: CmpBankVariant; language: CmpBankLanguage; apex?: boolean };

const WITH_REJECT: ReadonlySet<CmpBankVariant> = new Set<CmpBankVariant>([
  "rechazo-primera-capa", "iframe-mismo-origen", "iframe-otro-origen", "shadow-abierto", "shadow-cerrado", "aparicion-tardia",
  "oculto-a-robots",
]);

/** El abridor de la segunda capa exige identificador DOM (fallo cerrado): solo estos gestores del banco lo tienen. */
const OPENER_WITH_ID: ReadonlySet<string> = new Set(["cookiebot", "onetrust", "didomi"]);

function expectedStatus({ manager, variant }: BankCase): "applied" | "control_not_found" | "capture_failed" {
  // Un DIV sin rol dentro de un marco no se pulsa; tampoco se puede afirmar que no haya opción: no concluye.
  if (manager === "casero-divs" && variant.startsWith("iframe-") && variant !== "iframe-sin-rechazo") return "capture_failed";
  if (variant === "rechazo-tras-configurar" && OPENER_WITH_ID.has(manager)) return "applied";
  return WITH_REJECT.has(variant) ? "applied" : "control_not_found";
}

function fullMatrix(): BankCase[] {
  const cases: BankCase[] = [];
  CMP_BANK_MANAGERS.forEach(({ id }, index) => {
    for (const language of CMP_BANK_LANGUAGES) cases.push({ manager: id, variant: "rechazo-primera-capa", language });
    for (const variant of CMP_BANK_VARIANTS.slice(1)) {
      cases.push({ manager: id, variant, language: index % 2 === 0 ? "es" : "en" });
    }
  });
  return [...cases, ...homemadeApexCases()];
}

/** Botones sin identificador tras la redirección del dominio raíz a `www` (duda abierta de un sitio real; HTML propio). */
function homemadeApexCases(): BankCase[] {
  return ["casero-botones", "casero-enlaces", "casero-divs"]
    .map((manager) => ({ manager, variant: "rechazo-primera-capa", language: "es", apex: true }) as const);
}

/** Muestra del hook: cada gestor en primera capa y cada variante con un gestor distinto. */
function sample(): BankCase[] {
  const managers = CMP_BANK_MANAGERS.map(({ id }, index) =>
    ({ manager: id, variant: "rechazo-primera-capa", language: index % 2 === 0 ? "es" : "en" }) as const);
  const variants = CMP_BANK_VARIANTS.slice(1).map((variant, index) =>
    ({ manager: CMP_BANK_MANAGERS[index]!.id, variant, language: index % 2 === 0 ? "es" : "en" }) as const);
  return [...managers, ...variants, { manager: "didomi", variant: "oculto-a-robots", language: "es" }, { manager: "casero-divs", variant: "iframe-otro-origen", language: "es" },
    ...(["ca", "gl", "eu"] as const).map((language) =>
      ({ manager: "casero-botones", variant: "rechazo-primera-capa", language }) as const), ...homemadeApexCases(),
    { manager: "casero-divs", variant: "solo-aceptar", language: "es" },
    { manager: "casero-divs", variant: "iframe-sin-rechazo", language: "es" }];
}

const full = process.env.DS_CMP_BANK === "full";
const cases = full ? fullMatrix() : sample();

describe.skipIf(!existsSync(chromium.executablePath()))("public audit V2 cookie notice bank, Chromium real", () => {
  const servers: Server[] = [];
  const sockets: Socket[] = [];
  let proxyUrl = "";

  beforeAll(async () => {
    const site = createServer((request, response) => {
      const host = request.headers.host ?? "";
      if (host === CMP_BANK_HOST && request.url?.startsWith("/apex/")) {
        response.writeHead(301, { location: `http://www.${CMP_BANK_HOST}${request.url.slice("/apex".length)}` }).end();
        return;
      }
      const [, kind, manager, variant, language] = (request.url ?? "").split("/");
      const render = kind === "caso" ? renderCmpBankPage : kind === "marco" ? renderCmpBankFrame : undefined;
      if (render === undefined) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(render(manager!, variant as CmpBankVariant, language as CmpBankLanguage));
    });
    servers.push(site);
    const sitePort = await listen(site);
    const proxy = createServer((request, response) => {
      const target = new URL(request.url ?? "");
      const upstream = httpRequest({
        host: "127.0.0.1", port: sitePort, method: request.method, path: target.pathname,
        headers: { ...request.headers, host: target.host },
      }, (reply) => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
      });
      upstream.on("error", () => response.writeHead(502).end());
      request.pipe(upstream);
    });
    proxy.on("connect", (_request, socket) => socket.destroy());
    proxy.on("connection", (socket) => sockets.push(socket));
    servers.push(proxy);
    proxyUrl = `http://127.0.0.1:${await listen(proxy)}`;
  });

  afterAll(async () => {
    for (const socket of sockets.splice(0)) socket.destroy();
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it.each(cases)("concludes $manager / $variant / $language (apex: $apex)", { timeout: 90_000 }, async (bankCase) => {
    const { manager, variant, language, apex } = bankCase;
    const path = `/caso/${manager}/${variant}/${language}`;
    // Como en producción: la lectura con rechazo va sin la etapa de consentimiento, y el aviso se mira en una carga aparte.
    const target = {
      targetUrl: `http://${CMP_BANK_HOST}${apex ? "/apex" : ""}${path}`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options: Parameters<typeof chromium.launch>[0]) => chromium.launch(options),
      timeoutMs: 40_000,
    };
    const observation = await observePublicAuditV2BeforeChoice({
      ...target,
      afterObserve: createPublicAuditV2RejectAfterObserve(undefined, () => undefined, { consentLocatorV2: true, consentSecondLayer: true }),
    });
    const load = await observePublicAuditV2BeforeChoice({ ...target, consentStage: true });
    const capture = load.consentStageCapture;
    const notice = capture === undefined || !("controlNodes" in capture) ? undefined : noticeSearchOf([capture]);
    const status = observation.afterReject?.status;
    const limitation = status === "control_not_found" ? rejectSearchLimitationOf(notice) : undefined;
    const rejected = observation.afterReject?.status === "applied" &&
      observation.afterReject.cookies.some(({ name }) => name === "ds_bank_rejected");
    if (process.env.DS_CMP_BANK_REPORT !== undefined) {
      appendFileSync(process.env.DS_CMP_BANK_REPORT,
        `${[manager, variant, language, apex ? "apex" : "-", status, rejected, limitation ?? "-", notice ?? "-"].join("\t")}\n`);
    }

    expect(status).toBe(expectedStatus(bankCase));
    // La nota solo suma lo observado: sin rechazo leído ni consentimiento resuelto, nada posterior al rechazo puntúa 100.
    const applied = status === "applied";
    const { dimensions } = assessPublicAuditSingleScoreV1(buildPublicAuditSingleScoreControls({
      essentialObservation: "complete", factGroups: [], rubricGroups: [], findings: [],
      measured: { P1: false, P2: applied, P3: applied, P4: applied, L1: false, L2: applied, L3: false },
      afterRejectObserved: applied, nonExemptCookiesBeforeChoice: null, tlsCapEligibleFindingIds: [], noticeVisualEvidencePerLoad: false, concordantRejections: 0, clarity: { status: "not_applicable", deduction: 0 }, 
      substituteLoads: ["not_exercised", "not_exercised"], substituteCountedInL2: false, rejectBehindConfigure: false,
      substituteExclusionExplained: false, substituteExclusionScope: "unknown",
    }));
    expect(dimensions.privacy.status).toBe(rejected ? "scored" : "not_evaluated");
    expect(dimensions.legal.status).toBe("not_evaluated");
    if (status === "applied") expect(rejected).toBe(true);
    // Con el aviso visto y sin opción, la causa es cerrada; la búsqueda nunca se queda sin concluir.
    // En el banco siempre hay aviso: nunca se publica que no se encontró.
    else if (status === "control_not_found") {
      expect(limitation).toBeDefined();
      expect(limitation).not.toBe("consent_notice_not_located");
    }
  });
});

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
}

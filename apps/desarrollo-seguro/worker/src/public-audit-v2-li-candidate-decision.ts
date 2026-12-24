/**
 * Decisión pura del candidato específico de opciones LI (pieza D). Dados dos contextos limpios e independientes, decide
 * si hay nivel 3: una opción LI activa y actividad tecnológica catalogada del mismo proveedor y la misma finalidad de
 * seguimiento, en ambos contextos y con el mismo par. Si falla cualquier condición devuelve los niveles inferiores sin
 * unirlos. No lee el navegador, no escribe nada y no calcula cuantías.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md («Candidato específico»,
 * «Publicación», criterios D1 a D3).
 */
import { PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS } from "./public-audit-v2-li-options-fact.js";
import { PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT } from "./public-audit-v2-li-candidate-text.js";
import { validatePublicAuditV2LiCandidateInput } from "./public-audit-v2-li-candidate-input.js";
import type {
  PublicAuditV2LiCandidateContext,
  PublicAuditV2LiCandidateDecision,
  PublicAuditV2LiCandidateLowerLevel,
  PublicAuditV2LiCandidateReason,
} from "./public-audit-v2-li-candidate-types.js";
import { lookupTechCatalog } from "./public-audit-v2-tech-catalog-lookup.js";
import type { TechCatalog } from "./public-audit-v2-tech-catalog.js";
import type {
  TechCatalogEntry,
  TechCatalogLookupResult,
  TechCatalogQuery,
  TechCatalogContextEvidence,
} from "./public-audit-v2-tech-catalog-types.js";

type LinkedPair = { providerId: string; purpose: "individualized_tracking" };

type ContextVerdict =
  | { status: "linked"; pair: LinkedPair }
  | { status: "not_linked"; reason: PublicAuditV2LiCandidateReason }
  | { status: "not_evaluable"; reason: PublicAuditV2LiCandidateReason };

export function decidePublicAuditV2LiCandidate(
  rawInput: unknown,
  catalog: TechCatalog,
): PublicAuditV2LiCandidateDecision {
  const validation = validatePublicAuditV2LiCandidateInput(rawInput);
  if (!validation.ok) return notCandidate("invalid_input", "not_evaluable");

  const [first, second] = validation.input.contexts;
  if (first.contextId === second.contextId) return notCandidate("contexts_not_independent", "not_evaluable");

  const verdictA = evaluateContext(first, catalog);
  const verdictB = evaluateContext(second, catalog);
  // Primero los contextos no evaluables (fail-closed), luego los no vinculados: ambos bajan a niveles inferiores.
  for (const verdict of [verdictA, verdictB]) {
    if (verdict.status === "not_evaluable") return notCandidate(verdict.reason, "not_evaluable");
  }
  for (const verdict of [verdictA, verdictB]) {
    if (verdict.status === "not_linked") return notCandidate(verdict.reason, "separate_facts");
  }
  if (verdictA.status !== "linked" || verdictB.status !== "linked") {
    return notCandidate("provider_or_purpose_mismatch", "not_evaluable");
  }
  const { pair } = verdictA;
  if (pair.providerId !== verdictB.pair.providerId || pair.purpose !== verdictB.pair.purpose) {
    return notCandidate("pair_differs_between_contexts", "separate_facts");
  }

  return {
    status: "candidate",
    providerId: pair.providerId,
    purpose: pair.purpose,
    blockTitle: PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.blockTitle,
    text: PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT,
    catalogVersion: catalog.version,
  };
}

function evaluateContext(context: PublicAuditV2LiCandidateContext, catalog: TechCatalog): ContextVerdict {
  if (!context.cleanContext) return { status: "not_evaluable", reason: "context_not_clean" };
  if (context.options.status === "not_evaluable" || context.techActivity.status === "not_evaluable") {
    return { status: "not_evaluable", reason: "context_not_evaluable" };
  }

  const queries = queriesOf(context);
  const lookups = queries.map((query) => lookupTechCatalog(catalog, query));
  if (lookups.some((lookup) => lookup.status === "ambiguous")) {
    return { status: "not_evaluable", reason: "catalog_match_ambiguous" };
  }

  // Tecnología catalogada que no es comprobación: `technical_check` no forma parte de la correspondencia.
  // Dictamen 34, B2 y dictamen 35 p.3: una entrada con pruebas de contexto solo cuenta si el mismo contexto la confirma.
  // Las entradas reconocidas por cookie o clave observada son las que pueden corroborarse con el contexto auxiliar.
  const requests = observedRequests(context);
  const storageMatched = new Set(
    lookups.flatMap((lookup, index) =>
      lookup.status === "catalogued" && queries[index].kind === "storage" ? [lookup.entry] : [],
    ),
  );
  const tracking = cataloguedEntries(lookups).filter(
    (entry) =>
      entry.purpose !== "technical_check" && hasContextConfirmation(entry, requests, storageMatched.has(entry)),
  );
  if (tracking.length === 0) return { status: "not_linked", reason: "no_catalogued_tracking" };

  const providers = unique(tracking.map((entry) => entry.providerId));
  if (providers.length > 1) return { status: "not_linked", reason: "multiple_providers_in_context" };

  const purposes = unique(tracking.map((entry) => entry.purpose));
  if (purposes.length > 1) return { status: "not_linked", reason: "multiple_purposes_in_context" };
  if (purposes[0] !== "individualized_tracking") return { status: "not_linked", reason: "purpose_not_tracking" };

  const activeOptions = context.options.options.filter((option) => option.state === "active");
  const linkedActive = activeOptions.flatMap((option) =>
    option.providerId !== null && option.purpose !== null ? [`${option.providerId}|${option.purpose}`] : [],
  );
  if (linkedActive.length !== activeOptions.length) return { status: "not_linked", reason: "unlinked_active_option" };
  const activePairs = unique(linkedActive);
  if (activePairs.length === 0) return { status: "not_linked", reason: "no_active_linked_option" };
  if (activePairs.length > 1) return { status: "not_linked", reason: "multiple_active_pairs" };

  const [providerId] = providers;
  if (activePairs[0] !== `${providerId}|individualized_tracking`) {
    return { status: "not_linked", reason: "provider_or_purpose_mismatch" };
  }
  return { status: "linked", pair: { providerId, purpose: "individualized_tracking" } };
}

function queriesOf(context: PublicAuditV2LiCandidateContext): TechCatalogQuery[] {
  if (context.techActivity.status !== "measured") return [];
  const storage = context.techActivity.storage.map(
    (item): TechCatalogQuery => ({ kind: "storage", type: item.type, name: item.name }),
  );
  const endpoints = context.techActivity.requests.map(
    (item): TechCatalogQuery => ({ kind: "endpoint", hostname: item.hostname, pathname: item.pathname }),
  );
  return [...storage, ...endpoints];
}

type ObservedRequest = { hostname: string; pathname: string };

function observedRequests(context: PublicAuditV2LiCandidateContext): readonly ObservedRequest[] {
  return context.techActivity.status === "measured" ? context.techActivity.requests : [];
}

/**
 * Sin pruebas de contexto, la entrada no exige confirmación. Con ellas: una petición directa confirma por sí sola;
 * una petición auxiliar (Tag Manager, gtag.js) confirma solo si la cookie o clave de la entrada también se observó.
 */
function hasContextConfirmation(
  entry: TechCatalogEntry,
  requests: readonly ObservedRequest[],
  storageObserved: boolean,
): boolean {
  const evidence = entry.contextEvidence;
  if (evidence === undefined || evidence.length === 0) return true;
  const matches = (role: TechCatalogContextEvidence["role"]) =>
    requests.some((request) => evidence.some((test) => test.role === role && evidenceMatches(test, request)));
  return matches("direct") || (storageObserved && matches("auxiliary"));
}

function evidenceMatches(test: TechCatalogContextEvidence, request: ObservedRequest): boolean {
  const hostname = request.hostname.toLowerCase();
  const hostMatches = hostname === test.hostname || hostname.endsWith(`.${test.hostname}`);
  if (!hostMatches) return false;
  if (test.pathPrefix === undefined) return true;
  const pathname = request.pathname.toLowerCase();
  return pathname === test.pathPrefix || pathname.startsWith(`${test.pathPrefix}/`);
}

function cataloguedEntries(lookups: readonly TechCatalogLookupResult[]): TechCatalogEntry[] {
  const entries: TechCatalogEntry[] = [];
  for (const lookup of lookups) {
    if (lookup.status === "catalogued") entries.push(lookup.entry);
  }
  return entries;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function notCandidate(
  reason: PublicAuditV2LiCandidateReason,
  lowerLevel: PublicAuditV2LiCandidateLowerLevel,
): PublicAuditV2LiCandidateDecision {
  return { status: "not_candidate", reason, lowerLevel };
}

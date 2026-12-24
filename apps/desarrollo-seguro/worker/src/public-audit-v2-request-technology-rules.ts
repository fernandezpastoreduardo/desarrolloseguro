/**
 * Clasificador de tecnología por petición (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md,
 * sección «Tecnología por petición con endpoint documentado»).
 *
 * Función pura. Devuelve el nivel y el literal de registro de la primera regla activa que coincide con host, ruta y todos
 * los parámetros exigidos; si ninguna coincide, `null`. El resultado nunca atribuye finalidad ni genera hallazgo.
 */
import { REQUEST_TECHNOLOGY_RULES, type RequestTechnologyRule } from "./public-audit-v2-identifier-purpose-rules-table.js";
import { hostMatches, pathMatches } from "./public-audit-v2-rule-matching.js";

export type RequestTechnologyInput = {
  providerId: string;
  hostname: string;
  pathname: string;
  /** Parámetros de la consulta con su valor (el nombre se compara en minúsculas). */
  queryParams: readonly { name: string; value: string }[];
};

export type RequestTechnologyResult = {
  level: RequestTechnologyRule["level"];
  registration: string;
};

export function classifyRequestTechnology(
  input: RequestTechnologyInput,
  rules: readonly RequestTechnologyRule[] = REQUEST_TECHNOLOGY_RULES,
): RequestTechnologyResult | null {
  const hostname = input.hostname.toLowerCase();
  const pathname = input.pathname.toLowerCase();
  const params = input.queryParams.map((param) => ({ name: param.name.toLowerCase(), value: param.value }));
  const rule = rules.find((candidate) =>
    candidate.active
    && candidate.providerId === input.providerId
    && hostMatches(hostname, candidate.hostnames)
    && pathMatches(pathname, candidate.pathPrefix)
    && candidate.requiredQueryParams.every((required) => params.some((param) =>
      param.name === required.name
      && (required.valuePattern === undefined || new RegExp(required.valuePattern, "i").test(param.value)),
    )),
  );
  return rule === undefined ? null : { level: rule.level, registration: rule.registration };
}

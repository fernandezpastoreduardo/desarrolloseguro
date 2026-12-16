// Evaluación de umbrales y de la puerta de red sobre un informe Lighthouse.
// No conoce procesos, servidores ni formato de salida.

export const REQUIRED_CATEGORIES = [
  "performance",
  "accessibility",
  "best-practices",
];
// SEO remains informational while the explicitly noindex /app/ policy is in force.
export const INFORMATIONAL_CATEGORIES = ["seo"];
export const MINIMUM_SCORE = 96;

function categoryPercentage(report, categoryId) {
  const score = report.categories?.[categoryId]?.score;
  return typeof score === "number" && Number.isFinite(score) ? Math.round(score * 100) : null;
}

export function inspectLighthouseReport(report, expectedOrigin, minimumScore = MINIMUM_SCORE) {
  const categories = {};
  const scoreFailures = [];
  for (const categoryId of REQUIRED_CATEGORIES) {
    const percentage = categoryPercentage(report, categoryId);
    if (percentage === null) {
      scoreFailures.push(`${categoryId}: missing score`);
      continue;
    }
    categories[categoryId] = percentage;
    if (percentage < minimumScore) scoreFailures.push(`${categoryId}: ${percentage} < ${minimumScore}`);
  }
  for (const categoryId of INFORMATIONAL_CATEGORIES) {
    categories[categoryId] = categoryPercentage(report, categoryId);
  }
  const privacyFailures = networkPrivacyFailures(report, expectedOrigin);
  return {
    categories,
    scoreFailures,
    privacyFailures,
    failures: [...scoreFailures, ...privacyFailures],
  };
}

function networkPrivacyFailures(report, expectedOrigin) {
  const failures = [];
  const requests = report.audits?.["network-requests"]?.details?.items;
  if (!Array.isArray(requests)) return ["privacy: network request evidence is missing"];
  for (const request of requests) {
    if (typeof request.url !== "string") continue;
    let requestUrl;
    try {
      requestUrl = new URL(request.url);
    } catch {
      failures.push("privacy: malformed request URL in Lighthouse report");
      continue;
    }
    if (requestUrl.protocol !== "data:" && requestUrl.origin !== expectedOrigin) {
      failures.push(`privacy: external request to ${requestUrl.origin}`);
    }
  }
  return failures;
}

// Auditorías con peso que no alcanzan la puntuación máxima; sirven para explicar una categoría baja.
export function failedAudits(report, categoryId) {
  const references = report.categories?.[categoryId]?.auditRefs ?? [];
  const failed = [];
  for (const reference of references) {
    if (!(reference.weight > 0)) continue;
    const audit = report.audits?.[reference.id];
    if (typeof audit?.score === "number" && audit.score < 1) {
      failed.push({ id: reference.id, title: audit.title ?? "" });
    }
  }
  return failed;
}

// Decide qué fallos bloquean según la política del objetivo.
// La puerta de red bloquea siempre; los umbrales solo si el objetivo es bloqueante.
export function evaluateLighthouseTarget(report, { target, origin, minimumScore = MINIMUM_SCORE }) {
  const inspection = inspectLighthouseReport(report, origin, minimumScore);
  const blocking = target.gate === "blocking";
  const lowCategories = REQUIRED_CATEGORIES
    .filter((categoryId) => {
      const score = inspection.categories[categoryId];
      return typeof score === "number" && score < minimumScore;
    })
    .map((categoryId) => ({
      category: categoryId,
      score: inspection.categories[categoryId],
      audits: failedAudits(report, categoryId),
    }));
  return {
    label: target.label,
    gate: target.gate,
    categories: inspection.categories,
    blockingFailures: blocking
      ? [...inspection.scoreFailures, ...inspection.privacyFailures]
      : [...inspection.privacyFailures],
    informationalFailures: blocking ? [] : [...inspection.scoreFailures],
    lowCategories,
  };
}

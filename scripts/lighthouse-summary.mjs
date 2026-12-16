// Formato de salida del laboratorio Lighthouse. Solo transforma resultados ya evaluados.

export function summarizeLighthouseResult(result, reportLabel) {
  const label = `${result.label} ${reportLabel}`;
  const stdout = [`Lighthouse ${label} [${result.gate}]: ${JSON.stringify(result.categories)}`];
  for (const failure of result.informationalFailures) {
    stdout.push(`Lighthouse ${label} informativo (no bloquea): ${failure}`);
  }
  for (const low of result.lowCategories) {
    for (const audit of low.audits) {
      stdout.push(`  ${label} ${low.category} ${low.score} · ${audit.id}: ${audit.title}`);
    }
  }
  const stderr = result.blockingFailures.map((failure) => `Lighthouse ${label} failed: ${failure}`);
  return { stdout, stderr };
}

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BLOCKING_SEVERITIES = new Set(["HIGH", "CRITICAL"]);

/**
 * Excepciones temporales y acotadas (CVE + imagen + paquetes + caducidad). Una excepción caducada deja de aplicarse
 * y el hallazgo vuelve a bloquear. Decisión del desarrollador (2026-12-17): la web es un piloto con noindex y los
 * despliegues de hoy no se detienen por una CVE sin parche publicado en el escáner.
 * CVE-2026-150246 (shadow, escalada local): Ubuntu 24.04 la declara corregida en 1:4.13+dfsg1-4ubuntu3.4, la versión
 * instalada, así que el aviso parece un desfase de la base de Trivy. El contenedor no ejecuta `usermod` con
 * argumentos controlables. Decisión del desarrollador (2026-12-18): mantener la excepción en periodos de 24 h mientras
 * no exista parche aplicable; en cada renovación se comprueba si lo hay. El 2026-12-18 se verificó que Ubuntu noble
 * sigue declarando corregida la versión instalada 1:4.13+dfsg1-4ubuntu3.4 y que no hay versión más nueva. El
 * 2026-12-19 se volvió a verificar lo mismo: la versión instalada (publicada 2026-12-16 en security/updates) sigue
 * declarada corregida y no hay versión posterior; Trivy sigue señalándola por desfase de su base (issue
 * aquasecurity/trivy-db #726). El 2026-12-21 se volvió a verificar lo mismo. El 2026-12-22 también: sin parche
 * aplicable (ninguna versión de noble posterior a la instalada) y el issue #726 sin respuesta del mantenedor ni fix.
 * El 2026-12-23 también: sin parche aplicable (noble sigue en 1:4.13+dfsg1-4ubuntu3.4) y el issue #726 abierto, sin
 * comentarios ni eventos; NVD sin análisis. El 2026-12-22 (renovación de 24 h hasta el 2026-12-25): sin parche aplicable,
 * noble sigue en 1:4.13+dfsg1-4ubuntu3.4, el issue #726 abierto y NVD en «Awaiting Analysis». El 2026-12-25 (renovación
 * de 24 h hasta el 2026-12-26): Ubuntu sigue declarando corregida 1:4.13+dfsg1-4ubuntu3.4 sin versión posterior en
 * noble; Launchpad sin publicaciones posteriores; sin parche aplicable. Segunda renovación de 24 h, hasta el 2026-12-27
 * (aprobada por el usuario el 2026-12-25): sin imagen ni paquete nuevos.
 * Retirar cuando Trivy deje de señalarla o exista un parche aplicable.
 */
export const TRIVY_ACCEPTED_EXCEPTIONS = Object.freeze([
  Object.freeze({
    vulnerabilityId: "CVE-2026-150246",
    imagePrefix: "desarrolloseguro-privacy-browser:",
    packages: Object.freeze(["login", "passwd"]),
    expiresOn: "2026-12-27",
  }),
]);

function isAccepted(finding, imageName, exceptions, today) {
  return exceptions.some(
    (exception) =>
      today <= exception.expiresOn &&
      finding.VulnerabilityID === exception.vulnerabilityId &&
      imageName.startsWith(exception.imagePrefix) &&
      exception.packages.includes(finding.PkgName),
  );
}

export function summarizeTrivyReports(
  reports,
  { exceptions = TRIVY_ACCEPTED_EXCEPTIONS, today = new Date().toISOString().slice(0, 10) } = {},
) {
  const lines = [];
  let failed = false;

  for (const { fileName, report } of reports) {
    const imageName = report.ArtifactName || fileName.replace(/\.json$/, "");
    const findings = [];
    const accepted = new Set();
    for (const result of report.Results ?? []) {
      for (const vulnerability of result.Vulnerabilities ?? []) {
        if (!BLOCKING_SEVERITIES.has(vulnerability.Severity)) continue;
        if (isAccepted(vulnerability, imageName, exceptions, today)) {
          accepted.add(`${vulnerability.VulnerabilityID} ${vulnerability.PkgName}`);
          continue;
        }
        findings.push(vulnerability);
      }
    }
    for (const entry of [...accepted].sort()) lines.push(`${imageName}: accepted temporary exception ${entry}.`);

    const uniqueFindings = new Map();
    for (const finding of findings) {
      const key = [
        finding.VulnerabilityID,
        finding.PkgName,
        finding.InstalledVersion,
      ].join(":");
      uniqueFindings.set(key, finding);
    }

    if (uniqueFindings.size === 0) {
      lines.push(`${imageName}: no HIGH or CRITICAL vulnerabilities.`);
      continue;
    }

    failed = true;
    lines.push(`${imageName}: ${uniqueFindings.size} blocking finding(s):`);
    for (const finding of [...uniqueFindings.values()].sort((left, right) =>
      `${left.Severity}:${left.VulnerabilityID}:${left.PkgName}`.localeCompare(
        `${right.Severity}:${right.VulnerabilityID}:${right.PkgName}`,
      ),
    )) {
      const fix = finding.FixedVersion ? ` -> ${finding.FixedVersion}` : " (no fix available)";
      lines.push(
        `  ${finding.VulnerabilityID} ${finding.Severity} ${finding.PkgName} ${finding.InstalledVersion}${fix}`,
      );
    }
  }

  if (!failed) lines.push("No HIGH or CRITICAL vulnerabilities found.");
  return { failed, lines };
}

async function main(reportDirectory) {
  const fileNames = (await readdir(reportDirectory))
    .filter((fileName) => fileName.endsWith(".json"))
    .sort();
  if (fileNames.length === 0) {
    console.error(`No Trivy JSON reports found in ${reportDirectory}.`);
    process.exitCode = 2;
    return;
  }

  const reports = await Promise.all(
    fileNames.map(async (fileName) => ({
      fileName,
      report: JSON.parse(await readFile(join(reportDirectory, fileName), "utf8")),
    })),
  );
  const summary = summarizeTrivyReports(reports);
  for (const line of summary.lines) console.log(line);
  if (summary.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reportDirectory = process.argv[2];
  if (!reportDirectory) {
    console.error("Usage: node scripts/trivy-report-summary.mjs <report-directory>");
    process.exitCode = 2;
  } else {
    try {
      await main(reportDirectory);
    } catch {
      console.error("Unable to read or summarize Trivy reports.");
      process.exitCode = 2;
    }
  }
}

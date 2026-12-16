// Normalización pura de listas de seguimiento en formato hosts (sin red, sin E/S).
// Responsabilidad única: convertir el texto de un fichero hosts en dominios válidos,
// y renderizar el módulo TypeScript de la semilla. El CLI vive en generate-privacy-tracker-seed.mjs.

import { createHash } from "node:crypto";

const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const LOCAL_NAMES = new Set(["localhost", "localhost.localdomain", "local", "broadcasthost", "ip6-localhost", "ip6-loopback"]);

/** Devuelve el motivo por el que un host no sirve como dominio, o null si es válido. */
export function discardReasonForHost(host) {
  if (host.includes(":") || host.includes("/")) return "with_port_or_path";
  if (IPV4_PATTERN.test(host) || host.includes("[")) return "ip_literal";
  if (LOCAL_NAMES.has(host)) return "local_name";
  if (host.length > 253) return "invalid_domain";
  const labels = host.split(".");
  if (labels.length < 2) return "invalid_domain";
  if (!labels.every((label) => LABEL_PATTERN.test(label))) return "invalid_domain";
  if (!/[a-z]/.test(labels[labels.length - 1])) return "invalid_domain";
  return null;
}

/**
 * Normaliza el texto de un fichero hosts (`0.0.0.0 dominio`).
 * Devuelve dominios en minúsculas, únicos y ordenados, más contadores por motivo de descarte.
 */
export function normalizeHostsText(text) {
  const stats = {
    lines: 0,
    comments_or_blank: 0,
    malformed_line: 0,
    duplicate: 0,
    with_port_or_path: 0,
    ip_literal: 0,
    local_name: 0,
    invalid_domain: 0,
    accepted: 0,
  };
  const domains = new Set();

  for (const rawLine of text.split(/\r?\n/)) {
    stats.lines += 1;
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) {
      stats.comments_or_blank += 1;
      continue;
    }
    const tokens = line.split(/\s+/);
    if (tokens.length !== 2 || !IPV4_PATTERN.test(tokens[0])) {
      stats.malformed_line += 1;
      continue;
    }
    const host = tokens[1].toLowerCase();
    const reason = discardReasonForHost(host);
    if (reason !== null) {
      stats[reason] += 1;
      continue;
    }
    if (domains.has(host)) {
      stats.duplicate += 1;
      continue;
    }
    domains.add(host);
  }

  stats.accepted = domains.size;
  return { domains: [...domains].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), stats };
}

/** SHA-256 en hexadecimal de los bytes exactos del fichero descargado. */
export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Renderiza el módulo TypeScript de la semilla con su cabecera de origen y el SHA-256 verificado. */
export function renderSeedModule({ domains, sourceUrl, rawUrl, downloadedAt, licenseNote, sha256 }) {
  const header = [
    "// Fichero GENERADO por apps/desarrollo-seguro/worker/scripts/generate-privacy-tracker-seed.mjs.",
    "// No editar a mano: para regenerarlo, vuelve a descargar la lista y ejecuta el script.",
    `// Origen: ${sourceUrl}`,
    `// URL de descarga: ${rawUrl}`,
    `// Fecha de descarga: ${downloadedAt}`,
    `// SHA-256 del fichero descargado: ${sha256}`,
    `// Licencia: ${licenseNote.license}`,
    `// Nota de origen: ${licenseNote.note}`,
    `// Dominios: ${domains.length}`,
  ].join("\n");
  const body = domains.join("\n");
  return [
    header,
    "",
    "export const PRIVACY_TRACKER_SEED_V1_DOMAINS: string = `",
    body,
    "`;",
    "",
  ].join("\n");
}

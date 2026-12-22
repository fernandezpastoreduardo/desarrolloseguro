import { countNonExemptCookies, type NonExemptCookieCount, type NonExemptCookieRecognizer } from "./public-audit-non-exempt-cookies-classifier.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { NON_EXEMPT_COOKIE_CATEGORIES } from "./public-audit-non-exempt-cookie-categories.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { detectPublicAuditV2Notice } from "./public-audit-v2-notice-detector.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import type { NoticeLoadReading } from "./public-audit-v2-notice-two-loads-compare.js";

/**
 * Reducción pura de una carga a su lectura (V2, T2b): observación de la portada, snapshot T2a y detector T1, más el
 * recuento de cookies y claves de almacenamiento no exentas reconocidas por el catálogo (T3). Los nombres y dominios
 * solo se usan para clasificar; la salida no los contiene.
 */
export function readNoticeLoad(observation: PublicAuditV2BrowserObservation, snapshot: PublicAuditV2NoticeSnapshot | undefined): NoticeLoadReading {
  if (observation.status === "failed") {
    if (observation.failureCode === null) throw new Error("notice_load_failed_without_code");
    return { measured: false, cause: observation.failureCode };
  }
  if (snapshot === undefined) return { measured: false, cause: "snapshot_missing" };
  if (observation.pageLoad === null) throw new Error("notice_load_observed_without_page_load");

  return {
    measured: true,
    measurement: {
      pageLoad: observation.pageLoad,
      truncation: snapshot.truncation,
      noticeState: detectPublicAuditV2Notice(snapshot).state,
      // La notice no recibe catálogo inyectado todavía: usa el integrado de forma explícita (deuda anotada en la spec, Q19).
      nonExempt: countNonExemptInstallations(observation, INTEGRATED_TRACKER_COOKIE_RECOGNIZER),
    },
  };
}

/** Cookies y claves de almacenamiento de la observación previa a elegir, clasificadas con el catálogo (E4). */
export function countNonExemptInstallations(
  observation: PublicAuditV2BrowserObservation,
  recognizer: NonExemptCookieRecognizer,
): NonExemptCookieCount {
  const site = observation.requestedHostname;
  const cookies = countNonExemptCookies(
    observation.cookies.map((cookie) => ({ name: cookie.name, domain: cookie.domain })),
    site,
    recognizer,
  );
  const storage = countNonExemptCookies(
    observation.webStorage.map((entry) => ({ name: entry.keyName, domain: entry.hostname })),
    site,
    recognizer,
  );
  const byCategory = {} as Record<(typeof NON_EXEMPT_COOKIE_CATEGORIES)[number], number>;
  for (const category of NON_EXEMPT_COOKIE_CATEGORIES) {
    byCategory[category] = cookies.byCategory[category] + storage.byCategory[category];
  }
  return Object.freeze({ total: cookies.total + storage.total, byCategory: Object.freeze(byCategory) });
}

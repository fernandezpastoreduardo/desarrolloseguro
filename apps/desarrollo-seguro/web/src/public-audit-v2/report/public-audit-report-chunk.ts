// Punto de entrada del paquete del informe: lo que solo hace falta cuando se muestra un informe
// (la vista y el validador del contrato público). Las demás vistas V2 no lo descargan al arrancar.
// Los bloques bajo el veredicto van en otro paquete, que se pide tras el primer pintado.
import { createElement, Fragment } from "react";
import { DeferredReportBlocks } from "./deferred-report-blocks.js";
import { ParsedReport } from "./parsed-report.js";
import { PublicAuditPrivateReview, type PrivateReviewSource } from "./public-audit-private-review.js";

export function PublicAuditReportView({ report, privateReview }: { report: unknown; privateReview?: PrivateReviewSource }) {
  return createElement(Fragment, null,
    createElement(ParsedReport, { input: report, View: DeferredReportBlocks }),
    privateReview ? createElement(PublicAuditPrivateReview, privateReview) : null);
}
export { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";

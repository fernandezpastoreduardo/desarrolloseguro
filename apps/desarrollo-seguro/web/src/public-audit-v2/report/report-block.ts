import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { ReactElement } from "react";

export type PublicAuditReport = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

/**
 * Contrato de todo bloque del informe (spec §4.1). `select` es un presentador puro: devuelve el modelo del bloque
 * o `null` cuando el informe no trae ese dato y el bloque no se pinta.
 */
export type ReportBlockDefinition<M> = {
  /** Estable, en kebab-case. */
  id: string;
  /** Posición en la lectura; el registro ordena de menor a mayor. */
  order: number;
  /** El contenido del bloque va plegado (spec de UI 6.3). Sin definir: nada con texto de obligada visibilidad se pliega. */
  fold?: boolean;
  select(report: PublicAuditReport): M | null;
  Component: (props: { model: M }) => ReactElement | null;
};

/** Bloque con su modelo ya resuelto, sin exponer el tipo del modelo. */
export type BoundReportBlock = {
  id: string;
  order: number;
  render(report: PublicAuditReport): ReactElement | null;
};

import { buildHistoryHref, PUBLIC_AUDIT_V2_ROUTE } from "../public-audit-v2-routes.js";

export type ProgressLinkErrorProps = {
  title: string;
  detail: string;
  hostname?: string;
  /** Si se da, ofrece «Volver a intentarlo» (error pasajero, no un enlace roto). */
  onRetry?: () => void;
};

/** Error de la vista de progreso (enlace inválido o estado no consultable) con salida a «Solicitar análisis». */
export function ProgressLinkError({ title, detail, hostname, onRetry }: ProgressLinkErrorProps) {
  return (
    <section className="ds-progress__error" role="alert" aria-labelledby="ds-audit-v2-heading">
      <h1 id="ds-audit-v2-heading">{title}</h1>
      <p>{detail}</p>
      <p className="ds-progress__error-actions">
        {onRetry !== undefined && <button type="button" className="ds-progress__retry" onClick={onRetry}>Volver a intentarlo</button>}
        <a href={PUBLIC_AUDIT_V2_ROUTE}>Solicitar análisis</a>
        {hostname !== undefined && <a href={buildHistoryHref(hostname)}>Consultar historial</a>}
      </p>
    </section>
  );
}

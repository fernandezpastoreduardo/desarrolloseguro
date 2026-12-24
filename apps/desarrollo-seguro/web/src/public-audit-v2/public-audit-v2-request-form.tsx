import { useId, useState, type FormEvent, type ReactNode } from "react";
import { REQUEST_VIEW_COPY } from "./copy/request-view-copy.js";
import { checkAuditTarget } from "./public-audit-v2-target-check.js";
import type { SubmitResult } from "./public-audit-v2-admission-submit.js";

export type PublicAuditV2RequestFormProps = {
  onSubmit: (hostname: string) => Promise<SubmitResult>;
  /** Acción secundaria junto al botón (p. ej. el enlace a los informes anteriores). */
  secondaryAction?: ReactNode;
};

export function PublicAuditV2RequestForm({ onSubmit, secondaryAction }: PublicAuditV2RequestFormProps) {
  const ids = { host: useId(), error: useId(), notice: useId() };
  const [hostname, setHostname] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const target = checkAuditTarget(hostname);
    if (!target.ok) {
      setError(target.message);
      return;
    }
    setPending(true);
    setError(null);
    const result = await onSubmit(target.hostname);
    setPending(false);
    if (result.ok) setHostname("");
    else setError(result.message);
  }

  return (
    <form className="ds-audit-v2-admission__form" onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor={ids.host}>Dominio a analizar</label>
      <input
        aria-describedby={error === null ? undefined : ids.error}
        aria-invalid={error === null ? undefined : true}
        autoComplete="off"
        id={ids.host}
        name="analysis-hostname"
        onChange={(event) => setHostname(event.currentTarget.value)}
        required
        type="text"
        value={hostname}
      />
      {error !== null && <p className="ds-audit-v2-admission__error" id={ids.error} role="alert">{error}</p>}
      <div className="ds-audit-v2-admission__actions">
        <button aria-describedby={ids.notice} disabled={pending} type="submit">{pending ? "Solicitando…" : REQUEST_VIEW_COPY.submit}</button>
        <p className="ds-audit-v2-admission__notice" id={ids.notice}>{REQUEST_VIEW_COPY.submitNotice}</p>
        {secondaryAction}
      </div>
    </form>
  );
}

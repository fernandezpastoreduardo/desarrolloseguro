import { useId, useRef, useState, type FormEvent } from "react";
import { AnalysisRequestNotice } from "../analysis-notice/analysis-request-notice.js";
import { REQUEST_VIEW_COPY } from "./copy/request-view-copy.js";
import { checkAuditTarget } from "./public-audit-v2-target-check.js";
import type { SubmitResult } from "./public-audit-v2-admission-submit.js";

export type PublicAuditV2RequestFormProps = {
  onSubmit: (hostname: string) => Promise<SubmitResult>;
  initialHostname?: string | undefined;
};

export function PublicAuditV2RequestForm({ onSubmit, initialHostname = "" }: PublicAuditV2RequestFormProps) {
  const ids = { host: useId(), error: useId(), notice: useId() };
  const [hostname, setHostname] = useState(initialHostname);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hostRef = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const target = checkAuditTarget(hostname);
    if (!target.ok) {
      setError(target.message);
      hostRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    const result = await onSubmit(target.hostname);
    setPending(false);
    if (result.ok) {
      setHostname("");
    } else {
      setError(result.message);
      // El botón deshabilitado perdió el foco: vuelve al campo, como en el error de validación.
      hostRef.current?.focus();
    }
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
        ref={hostRef}
        required
        type="text"
        value={hostname}
      />
      {error !== null && <p className="ds-audit-v2-admission__error" id={ids.error} role="alert">{error}</p>}
      <div className="ds-audit-v2-admission__actions">
        <button aria-describedby={ids.notice} disabled={pending} type="submit">{pending ? "Solicitando…" : REQUEST_VIEW_COPY.submit}</button>
        <AnalysisRequestNotice action={REQUEST_VIEW_COPY.submit} id={ids.notice} />
      </div>
    </form>
  );
}

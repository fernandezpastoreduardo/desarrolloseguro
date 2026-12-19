import { useId, useState, type FormEvent } from "react";
import type { SubmitResult } from "./public-audit-v2-admission-submit.js";

export type PublicAuditV2RequestFormProps = {
  onSubmit: (hostname: string) => Promise<SubmitResult>;
};

export function PublicAuditV2RequestForm({ onSubmit }: PublicAuditV2RequestFormProps) {
  const ids = { host: useId(), authorization: useId(), error: useId() };
  const [hostname, setHostname] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!authorized) {
      setError("Confirma que puedes solicitar este análisis.");
      return;
    }
    setPending(true);
    setError(null);
    const result = await onSubmit(hostname.trim());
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
        placeholder="example.org"
        required
        type="text"
        value={hostname}
      />
      <div className="ds-audit-v2-admission__authorization">
        <input
          checked={authorized}
          id={ids.authorization}
          onChange={(event) => setAuthorized(event.currentTarget.checked)}
          type="checkbox"
        />
        <label htmlFor={ids.authorization}>
          Confirmo que puedo solicitar la observación pública de este dominio. El análisis solo mira lo que cualquier
          visitante puede ver y no inicia sesión ni envía formularios.
        </label>
      </div>
      <button disabled={pending} type="submit">{pending ? "Solicitando…" : "Solicitar análisis"}</button>
      {error !== null && <p className="ds-audit-v2-admission__error" id={ids.error} role="alert">{error}</p>}
    </form>
  );
}

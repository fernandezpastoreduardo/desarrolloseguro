import type { FormEventHandler, RefObject } from "react";

export const DOMAIN_INPUT_ID = "public-scan-domain";
export const DOMAIN_ERROR_ID = "ds-portal-domain-error";

export type DomainSearchFormProps = {
  domain: string;
  loading: boolean;
  invalid: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onDomainChange: (value: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export function DomainSearchForm({
  domain,
  loading,
  invalid,
  inputRef,
  onDomainChange,
  onSubmit,
}: DomainSearchFormProps) {
  return (
    <form className="ds-portal__search" onSubmit={onSubmit} noValidate>
      <label htmlFor={DOMAIN_INPUT_ID}>URL HTTPS que quieres auditar</label>
      <div className="ds-portal__search-row">
        <input
          id={DOMAIN_INPUT_ID}
          ref={inputRef}
          type="text"
          inputMode="url"
          autoComplete="url"
          placeholder="cualquierdominio.com"
          value={domain}
          onChange={(event) => onDomainChange(event.currentTarget.value)}
          aria-describedby="ds-portal-help"
          aria-errormessage={invalid ? DOMAIN_ERROR_ID : undefined}
          aria-invalid={invalid}
        />
        <button type="submit" disabled={loading}>
          {loading && <span className="ds-portal__spinner" aria-hidden="true" />}
          {loading ? "Consultando el informe…" : "Consultar informe"}
        </button>
      </div>
      <span id="ds-portal-help" className="ds-portal__help">
        Si ya hay un informe, lo verás aquí. Si todavía no existe, iniciaremos
        la revisión de esta dirección y los recursos que permita el perfil.
      </span>
    </form>
  );
}

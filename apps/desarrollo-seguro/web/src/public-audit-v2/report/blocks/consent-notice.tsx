import { CONSENT_NOTICE_COPY } from "../../copy/consent-notice-copy.js";
import type { ConsentNoticeModel } from "./consent-notice-presenter.js";
import "./consent-journey-stage.scss";

/** Frases llanas con el hecho medido «aviso de consentimiento visible al entrar» (textos provisionales). */
export function ConsentNotice({ notice }: { notice: ConsentNoticeModel }) {
  return (
    <div className="ds-consent-stage ds-consent-notice" aria-label={CONSENT_NOTICE_COPY.label}>
      {notice.sentences.map((sentence) => <p key={sentence} className="ds-consent-stage__text">{sentence}</p>)}
    </div>
  );
}

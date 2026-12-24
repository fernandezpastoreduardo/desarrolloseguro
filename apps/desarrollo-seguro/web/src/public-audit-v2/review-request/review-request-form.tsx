import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { REVIEW_REQUEST_COPY as copy } from "../copy/review-request-copy.js";
import type { ReviewRequestApi, ReviewRequestBody } from "./review-request-api.js";
import { REVIEW_TEXT_LIMIT, ReviewRequestTextArea, reviewTextLength } from "./review-request-text-area.js";
import "./review-request-form.scss";

type Props = { reportId: string; hostname: string; api: ReviewRequestApi };
type Status = "editing" | "sending" | "failed" | "received";

export function ReviewRequestForm({ reportId, hostname, api }: Props) {
  const id = useId();
  const [requestType, setRequestType] = useState<ReviewRequestBody["requestType"] | "">("");
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const [evidence, setEvidence] = useState("");
  const [status, setStatus] = useState<Status>("editing");
  const [blankReason, setBlankReason] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const evidenceRef = useRef<HTMLTextAreaElement>(null);
  const acknowledgementRef = useRef<HTMLParagraphElement>(null);

  // En la misma tarea que pinta el acuse: el botón desaparece y el foco no pasa ni un instante por <body>.
  useLayoutEffect(() => {
    if (status === "received") acknowledgementRef.current?.focus();
  }, [status]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (status === "sending" || requestType === "") return;
    const reasonLength = reviewTextLength(reason);
    setBlankReason(reasonLength === 0);
    if (reasonLength === 0 || reasonLength > REVIEW_TEXT_LIMIT) {
      reasonRef.current?.focus();
      return;
    }
    if (reviewTextLength(evidence) > REVIEW_TEXT_LIMIT) {
      evidenceRef.current?.focus();
      return;
    }
    setStatus("sending");
    const received = await api.submit({
      hostname,
      reportReference: reportId,
      requestType,
      reason: reason.trim(),
      contactEmail: email.trim(),
      ...(evidence.trim() === "" ? {} : { evidence: evidence.trim() }),
    });
    setStatus(received ? "received" : "failed");
  }

  return (
    <section className="ds-review-request" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>{copy.heading}</h2>
      {status === "received" ? (
        <p ref={acknowledgementRef} role="status" tabIndex={-1} className="ds-review-request__result">{copy.acknowledgement}</p>
      ) : (
        <form onSubmit={(event) => void submit(event)} aria-describedby={`${id}-notice`}>
          <p id={`${id}-notice`} className="ds-review-request__notice">{copy.notice}</p>
          <div className="ds-review-request__field">
            <label htmlFor={`${id}-hostname`}>{copy.hostnameLabel}</label>
            <input id={`${id}-hostname`} type="text" value={hostname} readOnly />
          </div>
          <div className="ds-review-request__field">
            <label htmlFor={`${id}-type`}>{copy.typeLabel}</label>
            <select id={`${id}-type`} required value={requestType} onChange={(event) => setRequestType(event.target.value as ReviewRequestBody["requestType"] | "")}>
              <option value="" />
              <option value="factual_error">{copy.factualErrorOption}</option>
              <option value="other_review">{copy.otherReviewOption}</option>
            </select>
          </div>
          <ReviewRequestTextArea id={`${id}-reason`} label={copy.reasonLabel} value={reason} required invalid={blankReason} fieldRef={reasonRef} onChange={(value) => { setReason(value); setBlankReason(false); }} />
          <div className="ds-review-request__field">
            <label htmlFor={`${id}-email`}>{copy.emailLabel}</label>
            <input id={`${id}-email`} type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <ReviewRequestTextArea id={`${id}-evidence`} label={copy.evidenceLabel} value={evidence} invalid={false} fieldRef={evidenceRef} onChange={setEvidence} />
          <p className="ds-review-request__policy">{copy.policy}</p>
          {status === "failed" ? <p role="alert" className="ds-review-request__result">{copy.sendFailed}</p> : null}
          <button type="submit" aria-disabled={status === "sending"}>{copy.submit}</button>
        </form>
      )}
    </section>
  );
}

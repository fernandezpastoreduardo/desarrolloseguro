import { ACCESSIBILITY_D18_APPROVED_COPY } from "../../copy/accessibility-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { StateBadge } from "../../ui/state-badge.js";
import { AccessibilityFactItem } from "./accessibility-fact.js";
import { AccessibilityIcon } from "./accessibility-icons.js";
import type { AccessibilityProfile } from "./accessibility-presenter.js";

const titleId = (profile: AccessibilityProfile["profile"]) => `accessibility-${profile}-title`;

/** Ficha de un perfil de prueba: estado, fecha observada (solo si se midió) y solo lo publicable (incidencias confirmadas y «No evaluada»). */
export function AccessibilityProfileCard({ profile }: { profile: AccessibilityProfile }) {
  return (
    <article className="ds-accessibility__profile" data-profile={profile.profile} data-state={profile.state} aria-labelledby={titleId(profile.profile)}>
      <header className="ds-accessibility__profile-head">
        <h3 id={titleId(profile.profile)} className="ds-accessibility__profile-title">
          <AccessibilityIcon name={profile.profile} className="ds-accessibility__icon" />
          {profile.name}
        </h3>
        <StateBadge state={profile.state} />
      </header>
      {profile.observedAt === null ? null : (
        <p className="ds-accessibility__when">
          {ACCESSIBILITY_D18_APPROVED_COPY.observedOn} <time dateTime={profile.observedAt}>{profile.observedAtText}</time>
        </p>
      )}
      {profile.state === "not-measured" ? <p className="ds-accessibility__fact-text">{REPORT_STATE_COPY["not-measured"].explanation}</p> : null}
      {profile.facts.length === 0 ? null : (
        <ul className="ds-accessibility__facts">
          {profile.facts.map((fact) => <AccessibilityFactItem key={fact.code} fact={fact} />)}
        </ul>
      )}
      {profile.note === null ? null : <p className="ds-accessibility__fact-text" data-note>{profile.note}</p>}
    </article>
  );
}

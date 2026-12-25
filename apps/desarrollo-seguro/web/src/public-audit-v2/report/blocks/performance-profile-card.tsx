import { PERFORMANCE_APPROVED_COPY, PERFORMANCE_COPY } from "../../copy/performance-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { MetricTile } from "../../ui/metric-tile.js";
import { StateBadge } from "../../ui/state-badge.js";
import type { PerformanceProfile } from "./performance-presenter.js";
import { PerformanceProfileIcon } from "./performance-profile-icon.js";

export const performanceProfileTitleId = (profile: PerformanceProfile["profile"]) => `${PERFORMANCE_COPY.id}-${profile}-title`;

/** Ficha de un perfil de prueba: estado, limitación simulada y sus seis cifras (o la causa de que no haya). */
export function PerformanceProfileCard({ profile }: { profile: PerformanceProfile }) {
  const titleId = performanceProfileTitleId(profile.profile);
  return (
    <article className="ds-performance__profile" data-profile={profile.profile} data-state={profile.state} aria-labelledby={titleId}>
      <header className="ds-performance__profile-head">
        <h3 id={titleId} className="ds-performance__profile-title">
          <PerformanceProfileIcon profile={profile.profile} />
          {profile.name}
        </h3>
        <StateBadge state={profile.state} />
      </header>
      <p className="ds-performance__throttling">{profile.throttling}</p>
      {profile.cause === null ? null : (
        <p className="ds-performance__cause">
          <span>{REPORT_STATE_COPY["not-measured"].explanation}</span>
          <span>{profile.cause}</span>
        </p>
      )}
      {profile.partialNote === null ? null : <p className="ds-performance__cause">{profile.partialNote}</p>}
      <div className="ds-performance__tiles" role="list" aria-labelledby={titleId}>
        {profile.tiles.map((tile) =>
          tile.state === "measured" ? (
            <MetricTile key={tile.key} role="listitem" state="measured" label={tile.label} value={tile.value} unit={tile.unit || undefined} qualifier={tile.qualifier ?? undefined} assessment={tile.assessment ?? undefined} hint={tile.hint} />
          ) : (
            <MetricTile key={tile.key} role="listitem" state="not-measured" label={tile.label} placeholder={PERFORMANCE_APPROVED_COPY.noData} />
          ),
        )}
      </div>
    </article>
  );
}

import DashboardLayout from "src/components/DashboardLayout";
import { formatWhen } from "../../../lib/dates.js";
import { formatAud } from "../../../lib/money.js";
import { requirePage } from "../../../lib/pageGuard.js";
import { listActivity } from "../../../lib/services.js";
import { getStore } from "../../../lib/store/index.js";

export default function ActivityPage({ user, activity }) {
  return (
    <DashboardLayout user={user} title="Activity" lede="Status changes and payments keep who, when, and the before and after.">
      <section className="panel">
        {activity.length === 0 && <p className="fine">Nothing logged in your view yet.</p>}
        {activity.map((entry) => (
          <details key={entry.id}>
            <summary>{formatWhen(entry.at)} · {entry.summary} · {entry.actorEmail}</summary>
            <p className="fine">{entry.action} · {entry.entityType}</p>
            {entry.before && <p className="fine">Before: {summarise(entry.before)}</p>}
            {entry.after && <p className="fine">After: {summarise(entry.after)}</p>}
          </details>
        ))}
      </section>
    </DashboardLayout>
  );
}

function summarise(value) {
  if (!value || typeof value !== "object") return "—";
  return Object.entries(value).map(([key, item]) => {
    if (key.endsWith("Cents") && Number.isInteger(item)) return `${key} ${formatAud(item)}`;
    if (item && typeof item === "object") return `${key} ${JSON.stringify(item)}`;
    return `${key} ${item ?? "—"}`;
  }).join(" · ");
}

export function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => ({
    activity: await listActivity(getStore(), actor),
  }));
}

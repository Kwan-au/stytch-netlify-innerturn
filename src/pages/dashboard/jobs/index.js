import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import DashboardLayout from "src/components/DashboardLayout";
import StatusPill from "src/components/StatusPill";
import { mutate } from "src/lib/mutate";
import { formatAud } from "../../../../lib/money.js";
import { requirePage } from "../../../../lib/pageGuard.js";
import { listJobs, listLots } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default function JobsPage({ user, jobs, lots }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const visible = jobs.filter((job) => filter === "ALL" || job.status === filter);

  async function create(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setError("");
    try {
      const job = await mutate("/api/jobs", {
        clientName: data.get("clientName"),
        clientEmail: data.get("clientEmail"),
        beds: data.get("beds"),
        lotId: data.get("lotId"),
        address: data.get("address"),
        requestedDate: data.get("requestedDate"),
        sameDay: data.get("sameDay") === "on",
        eventWeek: data.get("eventWeek") === "on",
        trialRequested: data.get("trialRequested") === "on",
      });
      router.push(`/dashboard/jobs/${job.id}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <DashboardLayout user={user} title="Turns" lede="Lead, confirmed, dispatched, photo pack received, invoiced, paid. Dispatch only goes to a contractor on FILE.">
      {error && <p className="banner">{error}</p>}
      <div className="split">
        <section className="panel">
          <label>Status
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="ALL">All</option>
              {["LEAD", "CONFIRMED", "DISPATCHED", "PHOTO_PACK_RECEIVED", "INVOICED", "PAID"].map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Client</th><th>Beds</th><th>Status</th><th>Total</th></tr></thead>
              <tbody>
                {visible.map((job) => (
                  <tr key={job.id}>
                    <td><Link className="linkish" href={`/dashboard/jobs/${job.id}`}>{job.clientName}</Link></td>
                    <td>{job.beds}</td>
                    <td><StatusPill status={job.status} /></td>
                    <td>{job.quote ? formatAud(job.quote.clientTotalCents) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {user.role !== "contractor" && (
          <form className="panel form" onSubmit={create}>
            <h2>New turn</h2>
            <label>Client<input name="clientName" required /></label>
            <label>Email<input name="clientEmail" type="email" /></label>
            <div className="fields">
              <label>Beds<select name="beds" defaultValue="1">{[1, 2, 3, 4].map((beds) => <option key={beds}>{beds}</option>)}</select></label>
              <label>Lot
                <select name="lotId" required>
                  <option value="">Choose</option>
                  {lots.map((lot) => <option key={lot.id} value={lot.id}>{lot.name}</option>)}
                </select>
              </label>
            </div>
            <label>Address<input name="address" /></label>
            <label>Date<input name="requestedDate" type="date" /></label>
            <div className="checks">
              <label><input type="checkbox" name="sameDay" />Same day</label>
              <label><input type="checkbox" name="eventWeek" />Event week</label>
              <label><input type="checkbox" name="trialRequested" />Trial</label>
            </div>
            <button className="primary" type="submit">Create turn</button>
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}

export function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => ({
    jobs: await listJobs(getStore(), actor),
    lots: actor.role === "contractor" ? [] : await listLots(getStore(), actor),
  }));
}

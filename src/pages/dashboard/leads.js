import { useState } from "react";
import { useRouter } from "next/router";
import DashboardLayout from "src/components/DashboardLayout";
import { mutate } from "src/lib/mutate";
import { requirePage } from "../../../lib/pageGuard.js";
import { listLeads, listLots } from "../../../lib/services.js";
import { getStore } from "../../../lib/store/index.js";

export default function LeadsPage({ user, leads, lots }) {
  const router = useRouter();
  const [error, setError] = useState("");

  async function create(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setError("");
    try {
      await mutate("/api/leads", {
        clientName: data.get("clientName"),
        clientEmail: data.get("clientEmail"),
        clientPhone: data.get("clientPhone"),
        beds: data.get("beds"),
        lotId: data.get("lotId"),
        address: data.get("address"),
        requestedDate: data.get("requestedDate"),
        notes: data.get("notes"),
        sameDay: data.get("sameDay") === "on",
        eventWeek: data.get("eventWeek") === "on",
        trialRequested: data.get("trialRequested") === "on",
      });
      event.target.reset();
      router.replace(router.asPath);
    } catch (err) {
      setError(err.message);
    }
  }

  async function openTurn(id) {
    setError("");
    try {
      const job = await mutate("/api/jobs", { leadId: id });
      router.push(`/dashboard/jobs/${job.id}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <DashboardLayout user={user} title="Leads" lede="Manual entry, plus the quote-form webhook. Unassigned enquiries stay with admin until a lot is set.">
      {error && <p className="banner">{error}</p>}
      <div className="split">
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Client</th><th>Beds</th><th>When</th><th>Source</th><th></th></tr></thead>
              <tbody>
                {leads.filter((lead) => lead.status !== "converted").map((lead) => (
                  <tr key={lead.id}>
                    <td>{lead.clientName}<br /><span className="fine">{lead.clientEmail}</span></td>
                    <td>{lead.beds || "—"}</td>
                    <td>{lead.requestedDate || "—"}{lead.sameDay ? " · same day" : ""}{lead.eventWeek ? " · event" : ""}{lead.trialRequested ? " · trial" : ""}</td>
                    <td>{lead.source}</td>
                    <td>{lead.status === "open" && <button className="ghost" type="button" onClick={() => openTurn(lead.id)}>Open turn</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {leads.length === 0 && <p className="fine">The inbox is empty.</p>}
        </section>
        <form className="panel form" onSubmit={create}>
          <h2>Add a lead</h2>
          <label>Client<input name="clientName" required /></label>
          <label>Email<input name="clientEmail" type="email" /></label>
          <label>Phone<input name="clientPhone" /></label>
          <div className="fields">
            <label>Beds
              <select name="beds" defaultValue="1">{[1, 2, 3, 4].map((beds) => <option key={beds}>{beds}</option>)}</select>
            </label>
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
          <label>Notes<textarea name="notes" /></label>
          <button className="primary" type="submit">Save lead</button>
        </form>
      </div>
    </DashboardLayout>
  );
}

export function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => ({
    leads: await listLeads(getStore(), actor),
    lots: await listLots(getStore(), actor),
  }), { roles: ["admin", "manager"] });
}

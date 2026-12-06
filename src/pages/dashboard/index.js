import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import DashboardLayout from "src/components/DashboardLayout";
import StatusPill from "src/components/StatusPill";
import { mutate } from "src/lib/mutate";
import { formatWhen } from "../../../lib/dates.js";
import { requirePage } from "../../../lib/pageGuard.js";
import { deskHome, listUsers } from "../../../lib/services.js";
import { getStore } from "../../../lib/store/index.js";
import { JOB_STATUSES, STATUS_LABEL } from "../../../lib/transitions.js";

export default function DeskHome({ user, counts, jobs, activity, coc, lots, users }) {
  return (
    <DashboardLayout user={user} title="Desk" lede="Leads, turns, and the FILE register for Inner Turn. GST is not charged.">
      <div className="grid stats">
        {JOB_STATUSES.map((status) => (
          <div className="stat" key={status}>
            <b>{counts[status] || 0}</b>
            <span>{STATUS_LABEL[status]}</span>
          </div>
        ))}
      </div>
      <div className="split" style={{ marginTop: 16 }}>
        <section className="panel">
          <h2>Open turns</h2>
          {jobs.length === 0 && <p className="fine">No turns in your view yet.</p>}
          <div className="table-wrap">
            <table>
              <thead><tr><th>Client</th><th>Beds</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>{job.clientName}</td>
                    <td>{job.beds}</td>
                    <td><StatusPill status={job.status} /></td>
                    <td><Link className="linkish" href={`/dashboard/jobs/${job.id}`}>Open</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <h2>CoC watch</h2>
          {user.role === "contractor" && <p className="fine">Your assigned turns are on the left.</p>}
          {coc.length === 0 && user.role !== "contractor" && <p className="fine">No certificates expiring in the next 30 days.</p>}
          {coc.map((item) => (
            <p key={item.id} className={item.expired ? "banner" : "warn"}>
              {item.name} · {item.expired ? "expired" : "expires"} {item.cocExpiry}
            </p>
          ))}
          <h2>Recent activity</h2>
          {activity.map((entry) => (
            <p key={entry.id} className="fine">{formatWhen(entry.at)} · {entry.summary}</p>
          ))}
        </section>
      </div>
      {user.role === "admin" && <AdminSetup lots={lots} users={users} />}
    </DashboardLayout>
  );
}

function AdminSetup({ lots, users }) {
  const router = useRouter();
  const [error, setError] = useState("");

  async function onLot(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setError("");
    try {
      await mutate("/api/lots", { name: data.get("name"), address: data.get("address") });
      router.replace(router.asPath);
    } catch (err) {
      setError(err.message);
    }
  }

  async function onInvite(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setError("");
    try {
      await mutate("/api/invites", {
        email: data.get("email"),
        name: data.get("name"),
        role: data.get("role"),
        lotIds: data.getAll("lotIds"),
      });
      event.target.reset();
      router.replace(router.asPath);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="split" style={{ marginTop: 16 }}>
      <section className="panel">
        <h2>Lots</h2>
        {error && <p className="banner">{error}</p>}
        {lots.map((lot) => <p key={lot.id}>{lot.name} · {lot.address}</p>)}
        <form className="form" onSubmit={onLot}>
          <div className="fields">
            <label>Name<input name="name" required /></label>
            <label>Address<input name="address" /></label>
          </div>
          <button className="primary" type="submit">Add lot</button>
        </form>
      </section>
      <section className="panel">
        <h2>Invite admin or manager</h2>
        <form className="form" onSubmit={onInvite}>
          <label>Name<input name="name" /></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>Role
            <select name="role" defaultValue="manager">
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <div className="checks">
            {lots.map((lot) => (
              <label key={lot.id}><input type="checkbox" name="lotIds" value={lot.id} />{lot.name}</label>
            ))}
          </div>
          <button className="primary" type="submit">Send invite</button>
        </form>
        {users.map((person) => (
          <p className="fine" key={person.id}>{person.email} · {person.role}</p>
        ))}
      </section>
    </div>
  );
}

export async function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => {
    const home = await deskHome(getStore(), actor);
    const users = actor.role === "admin" ? await listUsers(getStore(), actor) : [];
    return { ...home, users };
  });
}

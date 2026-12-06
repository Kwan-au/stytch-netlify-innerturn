import { useState } from "react";
import { useRouter } from "next/router";
import DashboardLayout from "src/components/DashboardLayout";
import { mutate } from "src/lib/mutate";
import { formatAud } from "../../../lib/money.js";
import { requirePage } from "../../../lib/pageGuard.js";
import { listContractors } from "../../../lib/services.js";
import { getStore } from "../../../lib/store/index.js";

function dollars(cents) {
  return Number.isInteger(cents) ? (cents / 100).toFixed(2) : "";
}

export default function ContractorsPage({ user, contractors }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const current = contractors.find((item) => item.id === editing);

  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setError("");
    const body = {
      name: data.get("name"),
      email: data.get("email"),
      abn: data.get("abn"),
      abnStatus: data.get("abnStatus"),
      cocExpiry: data.get("cocExpiry"),
      agreementDate: data.get("agreementDate"),
      lockedRates: { 1: data.get("rate1"), 2: data.get("rate2"), 3: data.get("rate3"), 4: data.get("rate4") },
      bankDetails: {
        accountName: data.get("accountName"),
        bsb: data.get("bsb"),
        accountNumber: data.get("accountNumber"),
      },
    };
    try {
      const url = editing ? `/api/contractors/${editing}` : "/api/contractors";
      await mutate(url, body, editing ? "PATCH" : "POST");
      setEditing(null);
      event.target.reset();
      router.replace(router.asPath);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <DashboardLayout user={user} title="FILE" lede="ABN, current public-liability certificate, signed agreement, locked rates, and bank details. Dispatch and contractor sign-in both require the full record.">
      {error && <p className="banner">{error}</p>}
      <div className="split">
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>ABN</th><th>CoC</th><th>Rates</th><th>FILE</th></tr></thead>
              <tbody>
                {contractors.map((person) => (
                  <tr key={person.id}>
                    <td>{person.name}<br /><span className="fine">{person.email}</span></td>
                    <td>{person.abn || person.abnMasked || "—"}</td>
                    <td>{person.cocExpiry || "—"}</td>
                    <td>{[1, 2, 3, 4].filter((beds) => person.lockedRates?.[beds]).map((beds) => `${beds} ${formatAud(person.lockedRates[beds])}`).join(" · ") || "—"}</td>
                    <td>
                      {person.onFile ? <span className="ok-note">On FILE</span> : <span className="warn">{person.fileGaps.join(", ")}</span>}
                      {user.role === "admin" && <div><button className="ghost" type="button" onClick={() => setEditing(person.id)}>Edit</button></div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {user.role === "admin" && (
          <form className="panel form" onSubmit={save} key={editing || "new"}>
            <h2>{editing ? "Edit contractor" : "Add contractor"}</h2>
            <label>Name<input name="name" defaultValue={current?.name || ""} required /></label>
            <label>Email<input name="email" type="email" defaultValue={current?.email || ""} required /></label>
            <label>ABN<input name="abn" defaultValue={current?.abn || ""} inputMode="numeric" /></label>
            <label>ABN status
              <select name="abnStatus" defaultValue={current?.abnStatus || "inactive"}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <div className="fields">
              <label>CoC expiry<input name="cocExpiry" type="date" defaultValue={current?.cocExpiry || ""} /></label>
              <label>Agreement<input name="agreementDate" type="date" defaultValue={current?.agreementDate || ""} /></label>
            </div>
            <div className="fields">
              {[1, 2, 3, 4].map((beds) => (
                <label key={beds}>{beds}-bed pay $<input name={`rate${beds}`} defaultValue={dollars(current?.lockedRates?.[beds])} inputMode="decimal" /></label>
              ))}
            </div>
            <h2>Bank details</h2>
            <p className="fine">Stored for admin only. Managers see received yes or no, never the account.</p>
            <label>Account name<input name="accountName" defaultValue={current?.bankDetails?.accountName || ""} /></label>
            <div className="fields">
              <label>BSB<input name="bsb" defaultValue={current?.bankDetails?.bsb || ""} /></label>
              <label>Account<input name="accountNumber" defaultValue={current?.bankDetails?.accountNumber || ""} /></label>
            </div>
            <button className="primary" type="submit">Save FILE record</button>
          </form>
        )}
      </div>
    </DashboardLayout>
  );
}

export function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => ({
    contractors: await listContractors(getStore(), actor),
  }), { roles: ["admin", "manager"] });
}

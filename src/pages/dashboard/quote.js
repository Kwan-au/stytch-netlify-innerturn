import { useState } from "react";
import DashboardLayout from "src/components/DashboardLayout";
import QuoteSheet from "src/components/QuoteSheet";
import { mutate } from "src/lib/mutate";
import { formatAud } from "../../../lib/money.js";
import { requirePage } from "../../../lib/pageGuard.js";
import { listContractors } from "../../../lib/services.js";
import { getStore } from "../../../lib/store/index.js";
import { CARD_PRICES_CENTS, SAME_DAY_EXTRAS_CENTS, floorsFor } from "../../../lib/pricing.js";

export default function QuotePage({ user, floors, contractors }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function onSubmit(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setError("");
    try {
      const quote = await mutate("/api/quotes/calculate", {
        beds: data.get("beds"),
        sameDay: data.get("sameDay") === "on",
        eventWeek: data.get("eventWeek") === "on",
        trial: data.get("trial") === "on",
        clientEmail: data.get("clientEmail"),
        contractorId: data.get("contractorId") || undefined,
        contractorPay: data.get("contractorPay") || undefined,
      });
      setResult(quote);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <DashboardLayout user={user} title="Quote" lede="The public card is locked. Event week is +25% of the card. Same-day extras stay at their dollar amount. Trial is −$15 once per client, and only if the floor still holds. GST is not charged.">
      <div className="grid stats">
        {[1, 2, 3, 4].map((beds) => (
          <div className="stat" key={beds}>
            <b>{formatAud(CARD_PRICES_CENTS[beds])}</b>
            <span>{beds}-bed · same day {formatAud(SAME_DAY_EXTRAS_CENTS[beds])}</span>
          </div>
        ))}
      </div>
      <div className="split" style={{ marginTop: 16 }}>
        <form className="panel form" onSubmit={onSubmit}>
          {error && <p className="banner">{error}</p>}
          <div className="fields">
            <label>Beds
              <select name="beds" defaultValue="1">{[1, 2, 3, 4].map((beds) => <option key={beds}>{beds}</option>)}</select>
            </label>
            <label>Client email<input name="clientEmail" type="email" /></label>
          </div>
          <div className="checks">
            <label><input type="checkbox" name="sameDay" />Same day</label>
            <label><input type="checkbox" name="eventWeek" />Event week</label>
            <label><input type="checkbox" name="trial" />Trial</label>
          </div>
          <label>FILE contractor
            <select name="contractorId" defaultValue="">
              <option value="">Use a pay figure instead</option>
              {contractors.filter((person) => person.onFile).map((person) => (
                <option key={person.id} value={person.id}>{person.name}</option>
              ))}
            </select>
          </label>
          <label>Or contractor pay $<input name="contractorPay" inputMode="decimal" placeholder="120.00" /></label>
          <button className="primary" type="submit">Price it</button>
        </form>
        <div>
          {result && <QuoteSheet quote={result} />}
          {[1, 2, 3, 4].map((beds) => (
            <p className="fine" key={beds}>{floors[beds].note}</p>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => ({
    floors: floorsFor(),
    contractors: (await listContractors(getStore(), actor)).map((person) => ({
      id: person.id,
      name: person.name,
      onFile: person.onFile,
    })),
  }), { roles: ["admin", "manager"] });
}

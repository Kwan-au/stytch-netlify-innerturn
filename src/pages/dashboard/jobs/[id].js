import { useState } from "react";
import { useRouter } from "next/router";
import DashboardLayout from "src/components/DashboardLayout";
import QuoteSheet from "src/components/QuoteSheet";
import StatusPill from "src/components/StatusPill";
import { mutate } from "src/lib/mutate";
import { formatAud } from "../../../../lib/money.js";
import { requirePage } from "../../../../lib/pageGuard.js";
import { dispatchChoices, getJob } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";
import { nextStatus } from "../../../../lib/transitions.js";

export default function JobPage({ user, job, choices }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const upcoming = nextStatus(job.status);
  const needsContractor = upcoming === "DISPATCHED" || (upcoming === "CONFIRMED" && job.trialRequested && job.beds >= 3);

  async function move(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    setPending(true);
    setError("");
    try {
      await mutate(`/api/jobs/${job.id}`, { to: upcoming, contractorId: data.get("contractorId") || undefined }, "PATCH");
      router.replace(router.asPath);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  async function upload(event) {
    event.preventDefault();
    const data = new FormData(event.target);
    const files = await Promise.all([...data.getAll("photos")].filter((file) => file && file.size).map(readPhoto));
    setPending(true);
    setError("");
    try {
      await mutate(`/api/jobs/${job.id}/photo`, { notes: data.get("notes"), files });
      router.replace(router.asPath);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <DashboardLayout user={user} title={job.clientName} lede={`${job.beds}-bed · ${job.address || "Address not set"} · ${job.requestedDate || "Date not set"}`}>
      <p><StatusPill status={job.status} /></p>
      {error && <p className="banner">{error}</p>}
      <div className="split">
        <section className="panel">
          <h2>This turn</h2>
          <p>{job.clientEmail || "No email"} · {job.clientPhone || "No phone"}</p>
          <p className="fine">{[job.sameDay && "Same day", job.eventWeek && "Event week", job.trialRequested && "Trial requested"].filter(Boolean).join(" · ") || "Standard card"}</p>
          {job.quote && <QuoteSheet quote={job.quote} />}
          {job.photoPack && (
            <div>
              <h2>Photo pack</h2>
              <p className="fine">{job.photoPack.notes}</p>
              {job.photoPack.files.map((file) => (
                <p key={file.key}><a href={`/api/jobs/${job.id}/files/${file.key}`}>{file.name}</a></p>
              ))}
            </div>
          )}
        </section>
        <section className="panel">
          {upcoming && upcoming !== "PHOTO_PACK_RECEIVED" && user.role !== "contractor" && (
            <form className="form" onSubmit={move}>
              <h2>Move to {upcoming}</h2>
              {needsContractor && (
                <label>FILE contractor
                  <select name="contractorId" required defaultValue="">
                    <option value="">Choose</option>
                    {choices.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.name} · pay {formatAud(choice.payCents)} · client {formatAud(choice.clientTotalCents)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {needsContractor && choices.length === 0 && <p className="warn">No FILE contractor clears the margin floor for this turn.</p>}
              <button className="primary" type="submit" disabled={pending || (needsContractor && choices.length === 0)}>
                {upcoming === "PAID" ? "Mark paid" : `Mark ${upcoming}`}
              </button>
            </form>
          )}
          {job.status === "DISPATCHED" && (user.role === "admin" || user.role === "contractor") && (
            <form className="form" onSubmit={upload}>
              <h2>Photo pack</h2>
              <p className="fine">Up to 4 photos, 700 KB each. JPEG, PNG, WebP, or HEIC.</p>
              <label>Photos<input name="photos" type="file" accept="image/*" multiple required /></label>
              <label>Notes<textarea name="notes" /></label>
              <button className="primary" type="submit" disabled={pending}>Upload pack</button>
            </form>
          )}
          {job.status === "PAID" && <p className="ok-note">This turn is paid. GST was not charged.</p>}
        </section>
      </div>
    </DashboardLayout>
  );
}

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve({ name: file.name, type: file.type || "image/jpeg", base64: result.split(",")[1] || "" });
    };
    reader.onerror = () => reject(new Error("Could not read a photo."));
    reader.readAsDataURL(file);
  });
}

export function getServerSideProps(ctx) {
  return requirePage(ctx, async (actor) => {
    const job = await getJob(getStore(), actor, ctx.params.id);
    const choices = await dispatchChoices(getStore(), actor, ctx.params.id);
    return { job, choices };
  });
}

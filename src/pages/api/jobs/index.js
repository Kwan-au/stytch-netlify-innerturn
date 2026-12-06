import { assertMethod, withAuth } from "../../../../lib/http.js";
import { createJob, listJobs, openJobFromLead } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["GET", "POST"]);
  if (req.method === "GET") {
    res.status(200).json({ jobs: await listJobs(getStore(), actor) });
    return;
  }
  const job = req.body?.leadId
    ? await openJobFromLead(getStore(), actor, req.body.leadId)
    : await createJob(getStore(), actor, req.body || {});
  res.status(201).json(job);
});

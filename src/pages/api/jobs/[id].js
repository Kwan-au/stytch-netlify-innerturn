import { assertMethod, withAuth } from "../../../../lib/http.js";
import { getJob, transitionJob } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["GET", "PATCH"]);
  if (req.method === "GET") {
    res.status(200).json(await getJob(getStore(), actor, req.query.id));
    return;
  }
  const job = await transitionJob(getStore(), actor, req.query.id, req.body || {});
  res.status(200).json(job);
});

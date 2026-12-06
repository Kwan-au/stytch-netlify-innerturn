import { assertMethod, withAuth } from "../../../../lib/http.js";
import { listContractors, saveContractor } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["GET", "POST"]);
  if (req.method === "GET") {
    res.status(200).json({ contractors: await listContractors(getStore(), actor) });
    return;
  }
  const saved = await saveContractor(getStore(), actor, req.body || {});
  res.status(201).json(saved);
});

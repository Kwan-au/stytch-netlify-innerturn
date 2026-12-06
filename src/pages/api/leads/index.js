import { assertMethod, withAuth } from "../../../../lib/http.js";
import { createLead, listLeads } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["GET", "POST"]);
  if (req.method === "GET") {
    res.status(200).json({ leads: await listLeads(getStore(), actor) });
    return;
  }
  const lead = await createLead(getStore(), actor, req.body || {});
  res.status(201).json(lead);
}, { roles: ["admin", "manager"] });

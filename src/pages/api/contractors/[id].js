import { assertMethod, withAuth } from "../../../../lib/http.js";
import { saveContractor } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["PATCH"]);
  const saved = await saveContractor(getStore(), actor, req.body || {}, req.query.id);
  res.status(200).json(saved);
}, { roles: ["admin"] });

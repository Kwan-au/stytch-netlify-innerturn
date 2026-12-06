import { assertMethod, withAuth } from "../../../../lib/http.js";
import { calculateQuote } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["POST"]);
  const quote = await calculateQuote(getStore(), actor, req.body || {});
  res.status(200).json(quote);
}, { roles: ["admin", "manager"] });

import { HttpError } from "../../../../lib/errors.js";
import { assertMethod, withHandler } from "../../../../lib/http.js";
import { secretsMatch } from "../../../../lib/secrets.js";
import { ingestLead } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withHandler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const expected = process.env.LEADS_WEBHOOK_SECRET;
  if (!expected) throw new HttpError(503, "The quote webhook is not configured.", "config");
  const provided = req.headers["x-inner-turn-webhook-secret"];
  if (!secretsMatch(expected, provided)) {
    throw new HttpError(401, "The quote webhook secret does not match.", "webhook");
  }
  const lead = await ingestLead(getStore(), req.body || {});
  res.status(201).json(lead);
});

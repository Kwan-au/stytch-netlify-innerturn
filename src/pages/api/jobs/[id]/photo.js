import { assertMethod, withAuth } from "../../../../../lib/http.js";
import { uploadPhotoPack } from "../../../../../lib/services.js";
import { getStore } from "../../../../../lib/store/index.js";

export const config = { api: { bodyParser: { sizeLimit: "5mb" } } };

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["POST"]);
  const job = await uploadPhotoPack(getStore(), actor, req.query.id, req.body || {});
  res.status(200).json(job);
});

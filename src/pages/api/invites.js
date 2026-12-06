import { assertMethod, withAuth } from "../../../lib/http.js";
import { inviteUser } from "../../../lib/services.js";
import { getStore } from "../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["POST"]);
  const user = await inviteUser(getStore(), actor, req.body || {});
  res.status(201).json(user);
}, { roles: ["admin"] });

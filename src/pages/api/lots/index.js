import { assertMethod, withAuth } from "../../../../lib/http.js";
import { createLot, listLots } from "../../../../lib/services.js";
import { getStore } from "../../../../lib/store/index.js";

export default withAuth(async (req, res, actor) => {
  assertMethod(req, ["GET", "POST"]);
  if (req.method === "GET") {
    res.status(200).json({ lots: await listLots(getStore(), actor) });
    return;
  }
  const lot = await createLot(getStore(), actor, req.body || {});
  res.status(201).json(lot);
});

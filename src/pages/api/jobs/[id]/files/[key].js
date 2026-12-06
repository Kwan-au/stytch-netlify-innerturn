import { authenticateRequest } from "../../../../../../lib/auth.js";
import { sendError } from "../../../../../../lib/http.js";
import { readPhoto } from "../../../../../../lib/services.js";
import { getStore } from "../../../../../../lib/store/index.js";

export default async function photo(req, res) {
  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      res.status(405).json({ error: "Method not allowed.", code: "method" });
      return;
    }
    const actor = await authenticateRequest(req);
    const file = await readPhoto(getStore(), actor, req.query.id, req.query.key);
    const name = String(file.name || "photo").replace(/["\r\n]/g, "");
    res.setHeader("Content-Type", file.type || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).send(file.data);
  } catch (error) {
    sendError(res, error);
  }
}

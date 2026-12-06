import { assertMethod, withHandler } from "../../../../lib/http.js";
import loadStytch from "../../../../lib/loadStytch.js";

export default withHandler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const sessionJWT = req.cookies?.stytch_session_jwt;
  if (sessionJWT && process.env.STYTCH_PROJECT_ID && process.env.STYTCH_SECRET) {
    try {
      await loadStytch().sessions.revoke({ session_jwt: sessionJWT });
    } catch {
      // Clearing the cookies still ends the browser session.
    }
  }
  res.setHeader("Set-Cookie", [
    "stytch_session=; Path=/; Max-Age=0; SameSite=Lax",
    "stytch_session_jwt=; Path=/; Max-Age=0; SameSite=Lax",
  ]);
  res.status(200).json({ ok: true });
});

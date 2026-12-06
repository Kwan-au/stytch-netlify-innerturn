import { canAuthenticate, adminEmailsFromEnv } from "../../../../lib/access.js";
import { HttpError } from "../../../../lib/errors.js";
import { assertMethod, withHandler } from "../../../../lib/http.js";
import { normaliseEmail } from "../../../../lib/ids.js";
import loadStytch from "../../../../lib/loadStytch.js";
import { appOrigin } from "../../../../lib/origin.js";
import { getStore } from "../../../../lib/store/index.js";

const recent = new Map();

export default withHandler(async (req, res) => {
  assertMethod(req, ["POST"]);
  const email = normaliseEmail(req.body?.email);
  if (!email) throw new HttpError(400, "Enter the email you were invited with.", "email");
  const last = recent.get(email) || 0;
  if (Date.now() - last < 30000) {
    throw new HttpError(429, "Wait a moment before requesting another link.", "rate");
  }
  const state = await getStore().read();
  const decision = canAuthenticate({
    email,
    users: state.users,
    contractors: state.contractors,
    adminEmails: adminEmailsFromEnv(),
  });
  if (!decision.allowed) throw new HttpError(403, "This desk is invite-only.", "invite_only");
  recent.set(email, Date.now());
  const origin = appOrigin(req);
  await loadStytch().magicLinks.email.loginOrCreate({
    email,
    login_magic_link_url: `${origin}/authenticate`,
    signup_magic_link_url: `${origin}/authenticate`,
    login_expiration_minutes: 60,
    signup_expiration_minutes: 60,
  });
  res.status(200).json({ ok: true });
});

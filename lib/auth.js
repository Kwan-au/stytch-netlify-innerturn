import { HttpError } from "./errors.js";
import loadStytch from "./loadStytch.js";
import { establishSession } from "./services.js";
import { getStore } from "./store/index.js";

export const SESSION_MINUTES = 480;

/**
 * Validates the Stytch session with the Node SDK on every protected call.
 * A cookie being present is not enough. Roles come from the desk store.
 */
export async function authenticateRequest(req) {
  const sessionJWT = req.cookies?.stytch_session_jwt;
  if (!sessionJWT) throw new HttpError(401, "Sign in required.", "unauthenticated");

  const stytchClient = loadStytch();
  let auth;
  try {
    auth = await stytchClient.sessions.authenticate({
      session_jwt: sessionJWT,
      session_duration_minutes: SESSION_MINUTES,
    });
  } catch {
    throw new HttpError(401, "Sign in required.", "unauthenticated");
  }

  const email = auth.user?.emails?.find((item) => item.verified)?.email;
  if (!email) throw new HttpError(403, "This desk is invite-only.", "invite_only");
  const name = [auth.user?.name?.first_name, auth.user?.name?.last_name].filter(Boolean).join(" ");

  try {
    const actor = await establishSession(getStore(), {
      email,
      name,
      stytchUserId: auth.user.user_id,
    });
    syncRole(stytchClient, auth.user.user_id, actor);
    return actor;
  } catch (error) {
    try {
      await stytchClient.sessions.revoke({ session_jwt: sessionJWT });
    } catch {
      // Revocation is best-effort. The allowlist check already failed.
    }
    throw error;
  }
}

function syncRole(stytchClient, userId, actor) {
  stytchClient.users.update(userId, {
    trusted_metadata: {
      role: actor.role,
      lot_ids: actor.lotIds,
      contractor_id: actor.contractorId,
      app_user_id: actor.id,
    },
  }).catch((error) => {
    console.error("Could not sync Stytch trusted_metadata", error?.status_code || error?.message);
  });
}

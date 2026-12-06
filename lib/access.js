import { isOnFile } from "./fileStatus.js";
import { normaliseEmail } from "./ids.js";

export const ROLES = Object.freeze(["admin", "manager", "contractor"]);

export function adminEmailsFromEnv(env = process.env) {
  return String(env.INNER_TURN_ADMIN_EMAILS || "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Invite-only. Admin and manager must already be invited (or listed as a
 * bootstrap admin). A contractor can sign in only while they are on FILE.
 * Callers must return the same error text for every refusal.
 */
export function canAuthenticate({ email, users, contractors, adminEmails, now = new Date() }) {
  const normalised = normaliseEmail(email);
  if (!normalised) return { allowed: false, reason: "invite_only" };

  if (adminEmails.includes(normalised)) {
    return { allowed: true, role: "admin", reason: "bootstrap_admin" };
  }

  const user = (users || []).find((item) => item.email === normalised && item.invited);
  if (!user) return { allowed: false, reason: "invite_only" };

  if (user.role === "admin" || user.role === "manager") {
    return { allowed: true, role: user.role, reason: "invited", user };
  }

  if (user.role === "contractor") {
    const contractor = (contractors || []).find((item) => item.id === user.contractorId);
    const file = isOnFile(contractor, now);
    if (!file.ok) return { allowed: false, reason: "not_on_file", gaps: file.reasons };
    return { allowed: true, role: "contractor", reason: "on_file", user };
  }

  return { allowed: false, reason: "invite_only" };
}

import { authenticateRequest } from "./auth.js";

export function pageUser(actor) {
  return {
    id: actor.id,
    email: actor.email,
    name: actor.name || "",
    role: actor.role,
    lotIds: actor.lotIds || [],
    contractorId: actor.contractorId || null,
  };
}

/** Server-side gate for dashboard pages. Frontend redirects are not the control. */
export async function requirePage(ctx, load, { roles } = {}) {
  try {
    const actor = await authenticateRequest(ctx.req);
    if (roles && !roles.includes(actor.role)) {
      return { redirect: { destination: "/dashboard?error=forbidden", permanent: false } };
    }
    const extra = load ? await load(actor) : {};
    return { props: { user: pageUser(actor), ...extra } };
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      const code = error.status === 403 ? "invite_only" : "session";
      return { redirect: { destination: `/?error=${code}`, permanent: false } };
    }
    throw error;
  }
}

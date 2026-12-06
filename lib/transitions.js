export const JOB_STATUSES = Object.freeze([
  "LEAD",
  "CONFIRMED",
  "DISPATCHED",
  "PHOTO_PACK_RECEIVED",
  "INVOICED",
  "PAID",
]);

export const STATUS_LABEL = Object.freeze({
  LEAD: "Lead",
  CONFIRMED: "Confirmed",
  DISPATCHED: "Dispatched",
  PHOTO_PACK_RECEIVED: "Photo pack received",
  INVOICED: "Invoiced",
  PAID: "Paid",
});

const NEXT = Object.freeze({
  LEAD: "CONFIRMED",
  CONFIRMED: "DISPATCHED",
  DISPATCHED: "PHOTO_PACK_RECEIVED",
  PHOTO_PACK_RECEIVED: "INVOICED",
  INVOICED: "PAID",
  PAID: null,
});

export function nextStatus(status) {
  return NEXT[status] ?? null;
}

export function isNextStatus(from, to) {
  return Boolean(to) && NEXT[from] === to;
}

export function canReadJob(actor, job) {
  if (!actor || !job) return false;
  if (actor.role === "admin") return true;
  if (actor.role === "manager") return actor.lotIds.includes(job.lotId);
  if (actor.role === "contractor") return Boolean(actor.contractorId) && job.contractorId === actor.contractorId;
  return false;
}

export function canReadLead(actor, lead) {
  if (!actor || !lead) return false;
  if (actor.role === "admin") return true;
  if (actor.role === "manager") return Boolean(lead.lotId) && actor.lotIds.includes(lead.lotId);
  return false;
}

export function lotInScope(actor, lotId) {
  if (!actor) return false;
  if (actor.role === "admin") return true;
  if (actor.role === "manager") return Boolean(lotId) && actor.lotIds.includes(lotId);
  return false;
}

/** Contractors only move their own dispatched turn by uploading the pack. */
export function actorMayTransition(actor, job, to) {
  if (!actor || !job || !isNextStatus(job.status, to)) return false;
  if (actor.role === "admin") return true;
  if (actor.role === "manager") {
    if (!actor.lotIds.includes(job.lotId)) return false;
    return to !== "PHOTO_PACK_RECEIVED";
  }
  if (actor.role === "contractor") {
    return to === "PHOTO_PACK_RECEIVED" && job.contractorId === actor.contractorId;
  }
  return false;
}

export function canUploadPhoto(actor, job) {
  if (!job || job.status !== "DISPATCHED") return false;
  if (actor.role === "admin") return true;
  return actor.role === "contractor" && actor.contractorId === job.contractorId;
}

export function evaluateTransition({ actor, job, to }) {
  if (!job) return fail("not_found", "Turn not found.");
  if (!isNextStatus(job.status, to)) {
    return fail("bad_transition", "That status change is not allowed.");
  }
  if (!actorMayTransition(actor, job, to)) {
    return fail("forbidden", "You cannot move this turn.");
  }
  if (to === "PHOTO_PACK_RECEIVED") {
    return fail("photo_pack_required", "Upload the photo pack to record it.");
  }
  return { ok: true };
}

function fail(code, message) {
  return { ok: false, code, message };
}

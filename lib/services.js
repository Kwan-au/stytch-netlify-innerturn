import { canAuthenticate, adminEmailsFromEnv } from "./access.js";
import { isIsoDate, melbourneDate } from "./dates.js";
import { HttpError } from "./errors.js";
import { isOnFile, lockedRateCents } from "./fileStatus.js";
import { createId, normaliseAbn, normaliseEmail } from "./ids.js";
import { leadFromPayload } from "./leads.js";
import { parseDollarsToCents } from "./money.js";
import { parseBeds, quote } from "./pricing.js";
import {
  presentActivity,
  presentContractor,
  presentJob,
  presentLead,
} from "./redact.js";
import { pushActivity } from "./store/state.js";
import {
  canReadJob,
  canReadLead,
  canUploadPhoto,
  evaluateTransition,
  lotInScope,
} from "./transitions.js";

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MAX_PHOTO_BYTES = 700000;
const MAX_PHOTOS = 4;

function nowIso() {
  return new Date().toISOString();
}

function boundedPayload(input) {
  if (!input || typeof input !== "object") return null;
  try {
    const text = JSON.stringify(input);
    if (text.length > 20000) return { truncated: true };
    return input;
  } catch {
    return null;
  }
}

function trialBlock(state, email, trial) {
  if (!trial) return null;
  const key = normaliseEmail(email);
  if (!key) return "needs_email";
  const client = state.clients.find((item) => item.email === key);
  if (client?.trialUsed) return "already_used";
  return null;
}

function activity(actor, fields) {
  return {
    id: createId("act"),
    at: nowIso(),
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    lotId: fields.lotId || null,
    contractorId: fields.contractorId || null,
    before: fields.before ?? null,
    after: fields.after ?? null,
    action: fields.action,
    entityType: fields.entityType,
    entityId: fields.entityId,
    summary: fields.summary,
  };
}

function requireLot(state, actor, lotId) {
  if (!lotId || !state.lots.some((lot) => lot.id === lotId)) {
    throw new HttpError(400, "Choose a lot.", "lot");
  }
  if (!lotInScope(actor, lotId)) {
    throw new HttpError(403, "That lot is not yours.", "forbidden");
  }
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name || "",
    role: user.role,
    lotIds: Array.isArray(user.lotIds) ? [...user.lotIds] : [],
    contractorId: user.contractorId || null,
    invited: user.invited === true,
  };
}

export function toActor(user) {
  return { ...publicUser(user), stytchUserId: user.stytchUserId || null };
}

export async function establishSession(store, { email, name, stytchUserId }, now = new Date()) {
  const normalised = normaliseEmail(email);
  if (!normalised) throw new HttpError(403, "This desk is invite-only.", "invite_only");
  const state = await store.read();
  const decision = canAuthenticate({
    email: normalised,
    users: state.users,
    contractors: state.contractors,
    adminEmails: adminEmailsFromEnv(),
    now,
  });
  if (!decision.allowed) throw new HttpError(403, "This desk is invite-only.", "invite_only");

  let actor;
  await store.update((draft) => {
    let user = draft.users.find((item) => item.email === normalised);
    if (!user) {
      if (decision.role !== "admin") {
        throw new HttpError(403, "This desk is invite-only.", "invite_only");
      }
      user = {
        id: createId("usr"),
        email: normalised,
        name: name || normalised,
        role: "admin",
        lotIds: [],
        contractorId: null,
        invited: true,
        stytchUserId: stytchUserId || null,
        createdAt: nowIso(),
      };
      draft.users.push(user);
    }
    if (adminEmailsFromEnv().includes(normalised) && user.role !== "admin") user.role = "admin";
    if (user.role === "contractor") {
      const contractor = draft.contractors.find((item) => item.id === user.contractorId);
      if (!isOnFile(contractor, now).ok) {
        throw new HttpError(403, "This desk is invite-only.", "invite_only");
      }
    }
    if (stytchUserId) user.stytchUserId = stytchUserId;
    if (name && !user.name) user.name = name;
    actor = toActor(user);
  });
  return actor;
}

export async function listLots(store, actor) {
  const state = await store.read();
  const lots = actor.role === "admin"
    ? state.lots
    : state.lots.filter((lot) => actor.lotIds.includes(lot.id));
  return lots.map((lot) => ({ ...lot }));
}

export async function createLot(store, actor, input) {
  if (actor.role !== "admin") throw new HttpError(403, "Only an admin can add a lot.", "forbidden");
  const name = String(input.name || "").trim();
  if (!name) throw new HttpError(400, "A lot needs a name.", "lot");
  let created;
  await store.update((draft) => {
    created = {
      id: createId("lot"),
      name,
      address: String(input.address || "").trim(),
      createdAt: nowIso(),
    };
    draft.lots.push(created);
    pushActivity(draft, activity(actor, {
      action: "lot_created",
      entityType: "lot",
      entityId: created.id,
      lotId: created.id,
      summary: `Added lot ${created.name}`,
      after: { name: created.name },
    }));
  });
  return created;
}

export async function listUsers(store, actor) {
  if (actor.role !== "admin") throw new HttpError(403, "Only an admin can view access.", "forbidden");
  const state = await store.read();
  return state.users.map(publicUser);
}

export async function inviteUser(store, actor, input) {
  if (actor.role !== "admin") throw new HttpError(403, "Only an admin can invite.", "forbidden");
  const email = normaliseEmail(input.email);
  if (!email) throw new HttpError(400, "Enter a valid email.", "email");
  if (input.role !== "admin" && input.role !== "manager") {
    throw new HttpError(400, "Invite an admin or a manager. Contractors are added on the FILE register.", "role");
  }
  const lotIds = Array.isArray(input.lotIds) ? input.lotIds.map(String) : [];
  let saved;
  await store.update((draft) => {
    const known = new Set(draft.lots.map((lot) => lot.id));
    if (lotIds.some((id) => !known.has(id))) throw new HttpError(400, "Choose lots that exist.", "lot");
    let user = draft.users.find((item) => item.email === email);
    if (user?.role === "contractor") {
      throw new HttpError(409, "That email belongs to a contractor on the FILE register.", "role");
    }
    if (user?.role === "admin" && input.role !== "admin") {
      const admins = draft.users.filter((item) => item.role === "admin");
      if (admins.length <= 1) throw new HttpError(400, "The desk needs at least one admin.", "last_admin");
    }
    if (!user) {
      user = {
        id: createId("usr"),
        email,
        name: String(input.name || "").trim() || email,
        role: input.role,
        lotIds,
        contractorId: null,
        invited: true,
        stytchUserId: null,
        createdAt: nowIso(),
      };
      draft.users.push(user);
    } else {
      user.role = input.role;
      user.lotIds = lotIds;
      user.invited = true;
      if (input.name) user.name = String(input.name).trim();
    }
    saved = publicUser(user);
    pushActivity(draft, activity(actor, {
      action: "invite",
      entityType: "user",
      entityId: user.id,
      summary: `Invited ${email} as ${input.role}`,
      after: { email, role: input.role, lotIds },
    }));
  });
  return saved;
}

function normaliseLead(input, { requireLot: mustHaveLot }) {
  const parsed = leadFromPayload(input);
  if (!parsed.clientName) throw new HttpError(400, "A lead needs a client name.", "lead");
  if (mustHaveLot && !parsed.lotId) throw new HttpError(400, "Choose a lot.", "lot");
  return parsed;
}

export async function listLeads(store, actor) {
  const state = await store.read();
  return state.leads.filter((lead) => canReadLead(actor, lead)).map((lead) => presentLead(lead, actor.role));
}

export async function createLead(store, actor, input) {
  if (actor.role !== "admin" && actor.role !== "manager") {
    throw new HttpError(403, "You cannot add leads.", "forbidden");
  }
  const parsed = normaliseLead(input, { requireLot: true });
  const state = await store.read();
  requireLot(state, actor, parsed.lotId);
  let created;
  await store.update((draft) => {
    requireLot(draft, actor, parsed.lotId);
    created = {
      id: createId("lead"),
      ...parsed,
      source: "manual",
      status: "open",
      rawPayload: null,
      createdAt: nowIso(),
      createdBy: actor.id,
    };
    draft.leads.push(created);
    pushActivity(draft, activity(actor, {
      action: "lead_created",
      entityType: "lead",
      entityId: created.id,
      lotId: created.lotId,
      summary: `Lead from ${created.clientName}`,
      after: { status: "open", beds: created.beds },
    }));
  });
  return presentLead(created, actor.role);
}

export async function ingestLead(store, input) {
  const parsed = leadFromPayload(input);
  if (!parsed.clientName && !parsed.clientEmail) {
    throw new HttpError(400, "The quote payload needs a name or an email.", "lead");
  }
  let created;
  await store.update((draft) => {
    const lotId = parsed.lotId && draft.lots.some((lot) => lot.id === parsed.lotId) ? parsed.lotId : "";
    created = {
      id: createId("lead"),
      ...parsed,
      clientName: parsed.clientName || parsed.clientEmail || "Quote enquiry",
      lotId,
      source: "webhook",
      status: "open",
      rawPayload: boundedPayload(input),
      createdAt: nowIso(),
      createdBy: "webhook",
    };
    draft.leads.push(created);
    pushActivity(draft, activity(
      { id: "system", email: "webhook", role: "system" },
      {
        action: "lead_created",
        entityType: "lead",
        entityId: created.id,
        lotId: lotId || null,
        summary: `Quote form: ${created.clientName}`,
        after: { status: "open", source: "webhook" },
      },
    ));
  });
  return { id: created.id, status: created.status };
}

export async function updateLead(store, actor, leadId, input) {
  if (actor.role !== "admin" && actor.role !== "manager") {
    throw new HttpError(403, "You cannot edit leads.", "forbidden");
  }
  let saved;
  await store.update((draft) => {
    const lead = draft.leads.find((item) => item.id === leadId);
    if (!lead || !canReadLead(actor, lead)) throw new HttpError(404, "Lead not found.", "not_found");
    if (lead.status === "converted") throw new HttpError(400, "That lead is already a turn.", "lead");
    if (input.lotId != null) {
      requireLot(draft, actor, String(input.lotId));
      lead.lotId = String(input.lotId);
    }
    if (input.beds != null) {
      const beds = parseBeds(input.beds);
      if (!beds) throw new HttpError(400, "Beds must be 1, 2, 3, or 4.", "beds");
      lead.beds = beds;
    }
    for (const key of ["clientName", "clientPhone", "address", "notes"]) {
      if (input[key] != null) lead[key] = String(input[key]).trim();
    }
    if (input.clientEmail != null) lead.clientEmail = normaliseEmail(input.clientEmail);
    if (input.requestedDate != null) {
      const date = String(input.requestedDate);
      lead.requestedDate = isIsoDate(date) ? date : "";
    }
    if (input.sameDay != null) lead.sameDay = Boolean(input.sameDay);
    if (input.eventWeek != null) lead.eventWeek = Boolean(input.eventWeek);
    if (input.trialRequested != null) lead.trialRequested = Boolean(input.trialRequested);
    if (input.status === "closed" || input.status === "open") lead.status = input.status;
    saved = presentLead(lead, actor.role);
  });
  return saved;
}

function buildQuote(state, job, payCents) {
  const trial = Boolean(job.trialRequested);
  // A trial already applied to this turn must not be treated as "already used" when the turn is dispatched later.
  const block = trial && !job.trialApplied ? trialBlock(state, job.clientEmail, true) : null;
  return quote({
    beds: job.beds,
    sameDay: job.sameDay,
    eventWeek: job.eventWeek,
    trial,
    trialBlock: block,
    contractorPayCents: payCents,
  });
}

export async function listJobs(store, actor) {
  const state = await store.read();
  return state.jobs.filter((job) => canReadJob(actor, job)).map((job) => presentJob(job, actor.role));
}

export async function getJob(store, actor, jobId) {
  const state = await store.read();
  const job = state.jobs.find((item) => item.id === jobId);
  if (!job || !canReadJob(actor, job)) throw new HttpError(404, "Turn not found.", "not_found");
  return presentJob(job, actor.role);
}

function jobFromFields(actor, fields, leadId) {
  return {
    id: createId("job"),
    leadId: leadId || null,
    lotId: fields.lotId,
    clientName: fields.clientName,
    clientEmail: fields.clientEmail || null,
    clientPhone: fields.clientPhone || "",
    address: fields.address || "",
    beds: fields.beds,
    requestedDate: fields.requestedDate || "",
    sameDay: Boolean(fields.sameDay),
    eventWeek: Boolean(fields.eventWeek),
    trialRequested: Boolean(fields.trialRequested),
    trialApplied: false,
    contractorId: null,
    contractorPayCents: null,
    quote: null,
    status: "LEAD",
    photoPack: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    createdBy: actor.id,
  };
}

export async function createJob(store, actor, input) {
  if (actor.role !== "admin" && actor.role !== "manager") {
    throw new HttpError(403, "You cannot open a turn.", "forbidden");
  }
  const beds = parseBeds(input.beds);
  if (!beds) throw new HttpError(400, "Beds must be 1, 2, 3, or 4.", "beds");
  const clientName = String(input.clientName || "").trim();
  if (!clientName) throw new HttpError(400, "A turn needs a client name.", "job");
  let created;
  await store.update((draft) => {
    requireLot(draft, actor, input.lotId);
    created = jobFromFields(actor, {
      ...input,
      beds,
      clientName,
      clientEmail: normaliseEmail(input.clientEmail),
    });
    created.quote = buildQuote(draft, created, null);
    draft.jobs.push(created);
    pushActivity(draft, activity(actor, {
      action: "job_created",
      entityType: "job",
      entityId: created.id,
      lotId: created.lotId,
      summary: `Opened a ${created.beds}-bed turn for ${created.clientName}`,
      after: { status: "LEAD" },
    }));
  });
  return presentJob(created, actor.role);
}

export async function openJobFromLead(store, actor, leadId) {
  if (actor.role !== "admin" && actor.role !== "manager") {
    throw new HttpError(403, "You cannot open a turn.", "forbidden");
  }
  let created;
  await store.update((draft) => {
    const lead = draft.leads.find((item) => item.id === leadId);
    if (!lead || !canReadLead(actor, lead)) throw new HttpError(404, "Lead not found.", "not_found");
    if (lead.status === "converted") throw new HttpError(400, "That lead is already a turn.", "lead");
    if (!parseBeds(lead.beds)) throw new HttpError(400, "Set the bed size before opening a turn.", "beds");
    requireLot(draft, actor, lead.lotId);
    created = jobFromFields(actor, lead, lead.id);
    created.quote = buildQuote(draft, created, null);
    draft.jobs.push(created);
    lead.status = "converted";
    pushActivity(draft, activity(actor, {
      action: "job_created",
      entityType: "job",
      entityId: created.id,
      lotId: created.lotId,
      summary: `Opened a turn from the lead for ${created.clientName}`,
      before: { leadStatus: "open" },
      after: { status: "LEAD", leadId: lead.id },
    }));
  });
  return presentJob(created, actor.role);
}

function markTrial(draft, job) {
  const email = normaliseEmail(job.clientEmail);
  if (!email) return;
  let client = draft.clients.find((item) => item.email === email);
  if (!client) {
    client = { id: createId("cli"), email, name: job.clientName || "", trialUsed: false };
    draft.clients.push(client);
  }
  if (job.trialApplied) client.trialUsed = true;
  if (job.clientName && !client.name) client.name = job.clientName;
}

export async function transitionJob(store, actor, jobId, input, now = new Date()) {
  const to = input.to;
  let saved;
  await store.update((draft) => {
    const job = draft.jobs.find((item) => item.id === jobId);
    if (!job || !canReadJob(actor, job)) throw new HttpError(404, "Turn not found.", "not_found");
    const decision = evaluateTransition({ actor, job, to });
    if (!decision.ok) throw new HttpError(decision.code === "forbidden" ? 403 : 400, decision.message, decision.code);

    const before = { status: job.status };
    if (to === "CONFIRMED") {
      let previewPay = null;
      if (input.contractorId) {
        const contractor = draft.contractors.find((item) => item.id === input.contractorId);
        if (!isOnFile(contractor, now).ok) {
          throw new HttpError(400, "That contractor is not on FILE.", "not_on_file");
        }
        previewPay = lockedRateCents(contractor, job.beds);
        if (previewPay == null) {
          throw new HttpError(400, "That contractor has no locked rate for this bed size.", "rate");
        }
      }
      const priced = buildQuote(draft, job, previewPay);
      if (!priced.ok) {
        throw new HttpError(400, priced.reasons.map((item) => item.message).join(" "), priced.reasons[0].code);
      }
      if (job.trialRequested && priced.provisional && priced.floor?.maxPayCents == null) {
        throw new HttpError(400, "Pick a FILE contractor before confirming a trial on a 3-bed or 4-bed turn. Their locked rate has to clear the floor.", "trial");
      }
      job.quote = priced;
      job.trialApplied = priced.trialDiscountCents > 0;
      markTrial(draft, job);
    }

    if (to === "DISPATCHED") {
      const contractor = draft.contractors.find((item) => item.id === input.contractorId);
      const file = isOnFile(contractor, now);
      if (!file.ok) {
        throw new HttpError(400, "Dispatch only goes to a contractor on FILE.", "not_on_file");
      }
      const pay = lockedRateCents(contractor, job.beds);
      if (pay == null) {
        throw new HttpError(400, "That contractor has no locked rate for this bed size.", "rate");
      }
      const priced = buildQuote(draft, job, pay);
      if (!priced.ok) {
        throw new HttpError(400, priced.reasons.map((item) => item.message).join(" "), priced.reasons[0].code);
      }
      job.contractorId = contractor.id;
      job.contractorPayCents = pay;
      job.quote = priced;
      job.trialApplied = priced.trialDiscountCents > 0;
      markTrial(draft, job);
    }

    job.status = to;
    job.updatedAt = nowIso();
    if (to === "PAID") job.paidAt = job.updatedAt;
    if (to === "INVOICED") job.invoicedAt = job.updatedAt;
    if (to === "DISPATCHED") job.dispatchedAt = job.updatedAt;
    if (to === "CONFIRMED") job.confirmedAt = job.updatedAt;

    pushActivity(draft, activity(actor, {
      action: to === "PAID" ? "payment" : "status_change",
      entityType: "job",
      entityId: job.id,
      lotId: job.lotId,
      contractorId: job.contractorId,
      summary: to === "PAID" ? `Marked ${job.clientName} paid` : `Moved ${job.clientName} to ${to}`,
      before,
      after: {
        status: job.status,
        contractorId: job.contractorId,
        contractorPayCents: job.contractorPayCents,
        clientTotalCents: job.quote?.clientTotalCents ?? null,
      },
    }));
    saved = presentJob(job, actor.role);
  });
  return saved;
}

export async function uploadPhotoPack(store, actor, jobId, input) {
  const files = Array.isArray(input.files) ? input.files : [];
  if (files.length < 1 || files.length > MAX_PHOTOS) {
    throw new HttpError(400, `Attach 1 to ${MAX_PHOTOS} photos.`, "photo");
  }
  const prepared = files.map((file) => {
    const type = String(file.type || "").toLowerCase();
    if (!PHOTO_TYPES.has(type)) throw new HttpError(400, "Photos must be JPEG, PNG, WebP, or HEIC.", "photo");
    const buffer = Buffer.from(String(file.base64 || ""), "base64");
    if (!buffer.length || buffer.length > MAX_PHOTO_BYTES) {
      throw new HttpError(400, "Each photo must be under 700 KB.", "photo");
    }
    const name = String(file.name || "photo").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 80) || "photo";
    return { name, type, buffer };
  });

  const current = await store.read();
  const existing = current.jobs.find((item) => item.id === jobId);
  if (!existing || !canReadJob(actor, existing)) throw new HttpError(404, "Turn not found.", "not_found");
  if (!canUploadPhoto(actor, existing)) {
    throw new HttpError(403, "You cannot upload a photo pack for this turn.", "forbidden");
  }

  const packFiles = prepared.map((file) => {
    const key = createId("pic");
    return { key, name: file.name, type: file.type, size: file.buffer.length, buffer: file.buffer };
  });
  await Promise.all(packFiles.map((file) => store.putAttachment(file.key, file.buffer, file)));

  let saved;
  await store.update((draft) => {
    const job = draft.jobs.find((item) => item.id === jobId);
    if (!job || !canReadJob(actor, job)) throw new HttpError(404, "Turn not found.", "not_found");
    if (!canUploadPhoto(actor, job)) {
      throw new HttpError(403, "You cannot upload a photo pack for this turn.", "forbidden");
    }
    const before = { status: job.status };
    const listed = packFiles.map(({ key, name, type, size }) => ({ key, name, type, size }));
    job.photoPack = {
      uploadedAt: nowIso(),
      uploadedBy: actor.id,
      notes: String(input.notes || "").trim(),
      files: listed,
    };
    job.status = "PHOTO_PACK_RECEIVED";
    job.updatedAt = job.photoPack.uploadedAt;
    pushActivity(draft, activity(actor, {
      action: "status_change",
      entityType: "job",
      entityId: job.id,
      lotId: job.lotId,
      contractorId: job.contractorId,
      summary: `Photo pack received for ${job.clientName}`,
      before,
      after: { status: job.status, files: listed.map((file) => file.name) },
    }));
    saved = presentJob(job, actor.role);
  });
  return saved;
}

export async function readPhoto(store, actor, jobId, key) {
  const state = await store.read();
  const job = state.jobs.find((item) => item.id === jobId);
  if (!job || !canReadJob(actor, job)) throw new HttpError(404, "Turn not found.", "not_found");
  const listed = job.photoPack?.files?.some((file) => file.key === key);
  if (!listed) throw new HttpError(404, "Photo not found.", "not_found");
  const file = await store.getAttachment(key);
  if (!file) throw new HttpError(404, "Photo not found.", "not_found");
  return file;
}

function bankFromInput(input) {
  const bank = input.bankDetails;
  if (!bank || (!bank.accountName && !bank.bsb && !bank.accountNumber)) return null;
  const accountName = String(bank.accountName || "").trim();
  const bsb = String(bank.bsb || "").replace(/\s/g, "");
  const accountNumber = String(bank.accountNumber || "").replace(/\s/g, "");
  if (!accountName || !/^\d{6}$/.test(bsb) || !/^\d{5,10}$/.test(accountNumber)) {
    throw new HttpError(400, "Bank details need an account name, a 6-digit BSB, and an account number.", "bank");
  }
  return { accountName, bsb, accountNumber };
}

function ratesFromInput(input) {
  const source = input.lockedRates || {};
  const rates = {};
  for (const beds of [1, 2, 3, 4]) {
    const raw = source[beds] ?? source[String(beds)];
    if (raw == null || raw === "") continue;
    const cents = parseDollarsToCents(raw);
    if (cents == null || cents <= 0) throw new HttpError(400, `Locked rate for ${beds}-bed is not a dollar amount.`, "rate");
    rates[beds] = cents;
  }
  return rates;
}

export async function listContractors(store, actor, now = new Date()) {
  if (actor.role === "contractor") {
    const state = await store.read();
    const own = state.contractors.find((item) => item.id === actor.contractorId);
    return own ? [decorateContractor(own, actor.role, now)] : [];
  }
  if (actor.role !== "admin" && actor.role !== "manager") {
    throw new HttpError(403, "You cannot view the FILE register.", "forbidden");
  }
  const state = await store.read();
  return state.contractors.map((item) => decorateContractor(item, actor.role, now));
}

function decorateContractor(contractor, role, now) {
  const file = isOnFile(contractor, now);
  const view = presentContractor(contractor, role);
  return { ...view, onFile: file.ok, fileGaps: file.reasons };
}

export async function saveContractor(store, actor, input, contractorId, now = new Date()) {
  if (actor.role !== "admin") throw new HttpError(403, "Only an admin can edit the FILE register.", "forbidden");
  const name = String(input.name || "").trim();
  const email = normaliseEmail(input.email);
  if (!name || !email) throw new HttpError(400, "A contractor needs a name and an email.", "contractor");
  const abn = input.abn ? normaliseAbn(input.abn) : null;
  if (input.abn && !abn) throw new HttpError(400, "ABN must be 11 digits.", "abn");
  if (input.cocExpiry && !isIsoDate(input.cocExpiry)) throw new HttpError(400, "CoC expiry must be a date.", "coc");
  if (input.agreementDate && !isIsoDate(input.agreementDate)) {
    throw new HttpError(400, "Agreement date must be a date.", "agreement");
  }
  const bankDetails = bankFromInput(input);
  const lockedRates = ratesFromInput(input);
  const abnStatus = input.abnStatus === "active" ? "active" : "inactive";
  let saved;
  await store.update((draft) => {
    let contractor = contractorId ? draft.contractors.find((item) => item.id === contractorId) : null;
    if (contractorId && !contractor) throw new HttpError(404, "Contractor not found.", "not_found");
    const duplicate = draft.contractors.find((item) => item.email === email && item.id !== contractor?.id);
    if (duplicate) throw new HttpError(409, "A contractor with that email is already on the register.", "email");
    const emailOwner = draft.users.find((item) => item.email === email);
    if (emailOwner && emailOwner.role !== "contractor") {
      throw new HttpError(409, "That email is already an admin or manager.", "email");
    }
    if (emailOwner && contractor && emailOwner.contractorId && emailOwner.contractorId !== contractor.id) {
      throw new HttpError(409, "That email is already used on the desk.", "email");
    }
    const before = contractor
      ? { abnMasked: contractor.abn ? `•••${String(contractor.abn).slice(-3)}` : null, abnStatus: contractor.abnStatus, cocExpiry: contractor.cocExpiry, onFile: isOnFile(contractor, now).ok }
      : null;
    if (!contractor) {
      contractor = { id: createId("con"), createdAt: nowIso() };
      draft.contractors.push(contractor);
    }
    Object.assign(contractor, {
      name,
      email,
      abn,
      abnStatus,
      cocExpiry: input.cocExpiry || "",
      agreementDate: input.agreementDate || "",
      lockedRates,
      bankDetailsReceived: Boolean(bankDetails),
      bankDetails,
      updatedAt: nowIso(),
    });
    let user = draft.users.find((item) => item.contractorId === contractor.id) || draft.users.find((item) => item.email === email);
    if (user && user.role !== "contractor") {
      throw new HttpError(409, "That email is already an admin or manager.", "email");
    }
    if (!user) {
      user = {
        id: createId("usr"),
        email,
        name,
        role: "contractor",
        lotIds: [],
        contractorId: contractor.id,
        invited: true,
        stytchUserId: null,
        createdAt: nowIso(),
      };
      draft.users.push(user);
    } else {
      user.email = email;
      user.name = name;
      user.role = "contractor";
      user.contractorId = contractor.id;
      user.invited = true;
    }
    const file = isOnFile(contractor, now);
    pushActivity(draft, activity(actor, {
      action: "contractor_saved",
      entityType: "contractor",
      entityId: contractor.id,
      contractorId: contractor.id,
      summary: file.ok ? `Updated FILE contractor ${name}` : `Updated ${name} (${file.reasons.join(", ")})`,
      before,
      after: { abnStatus, cocExpiry: contractor.cocExpiry, onFile: file.ok, bankDetailsReceived: contractor.bankDetailsReceived },
    }));
    saved = decorateContractor(contractor, "admin", now);
  });
  return saved;
}

export async function dispatchChoices(store, actor, jobId, now = new Date()) {
  if (actor.role === "contractor") return [];
  const state = await store.read();
  const job = state.jobs.find((item) => item.id === jobId);
  if (!job || !canReadJob(actor, job)) return [];
  const choices = [];
  for (const contractor of state.contractors) {
    if (!isOnFile(contractor, now).ok) continue;
    const pay = lockedRateCents(contractor, job.beds);
    if (pay == null) continue;
    const priced = buildQuote(state, job, pay);
    if (!priced.ok) continue;
    choices.push({
      id: contractor.id,
      name: contractor.name,
      payCents: pay,
      clientTotalCents: priced.clientTotalCents,
    });
  }
  return choices;
}

export async function listActivity(store, actor) {
  const state = await store.read();
  const rows = state.activity.filter((entry) => {
    if (actor.role === "admin") return true;
    if (actor.role === "manager") return entry.lotId && actor.lotIds.includes(entry.lotId);
    if (actor.role === "contractor") return entry.contractorId && entry.contractorId === actor.contractorId;
    return false;
  });
  return rows.slice(-100).reverse().map((entry) => presentActivity(entry, actor.role));
}

export async function calculateQuote(store, actor, input) {
  if (actor.role !== "admin" && actor.role !== "manager") {
    throw new HttpError(403, "You cannot price a turn.", "forbidden");
  }
  const state = await store.read();
  let pay = null;
  if (input.contractorId) {
    const contractor = state.contractors.find((item) => item.id === input.contractorId);
    if (!contractor) throw new HttpError(404, "Contractor not found.", "not_found");
    pay = lockedRateCents(contractor, parseBeds(input.beds));
    if (pay == null) throw new HttpError(400, "That contractor has no locked rate for this bed size.", "rate");
  } else if (input.contractorPay != null && input.contractorPay !== "") {
    pay = parseDollarsToCents(input.contractorPay);
    if (pay == null) throw new HttpError(400, "Contractor pay must be a dollar amount.", "rate");
  }
  return quote({
    beds: input.beds,
    sameDay: input.sameDay,
    eventWeek: input.eventWeek,
    trial: input.trial,
    trialBlock: trialBlock(state, input.clientEmail, input.trial),
    contractorPayCents: pay,
  });
}

export function cocWatch(contractors, now = new Date()) {
  const today = melbourneDate(now);
  return contractors
    .filter((item) => item.cocExpiry)
    .map((item) => ({ id: item.id, name: item.name, cocExpiry: item.cocExpiry, expired: item.cocExpiry < today }))
    .filter((item) => item.expired || item.cocExpiry <= shiftDate(today, 30))
    .sort((a, b) => a.cocExpiry.localeCompare(b.cocExpiry));
}

function shiftDate(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return utc.toISOString().slice(0, 10);
}

export async function deskHome(store, actor, now = new Date()) {
  const [jobs, activityRows, contractors, lots] = await Promise.all([
    listJobs(store, actor),
    listActivity(store, actor),
    actor.role === "contractor" ? listContractors(store, actor, now) : listContractors(store, actor, now).catch(() => []),
    listLots(store, actor).catch(() => []),
  ]);
  const counts = {};
  for (const job of jobs) counts[job.status] = (counts[job.status] || 0) + 1;
  return {
    counts,
    jobs: jobs.slice(0, 8),
    activity: activityRows.slice(0, 8),
    coc: actor.role === "contractor" ? [] : cocWatch(contractors, now),
    lots,
  };
}

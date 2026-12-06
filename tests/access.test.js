import assert from "node:assert/strict";
import test from "node:test";
import { canAuthenticate } from "../lib/access.js";
import { isOnFile } from "../lib/fileStatus.js";
import { leadFromPayload } from "../lib/leads.js";
import { maskAbn, presentContractor, redactSecrets } from "../lib/redact.js";
import { createMemoryStore } from "../lib/store/memory.js";
import {
  createJob,
  createLot,
  inviteUser,
  listActivity,
  listContractors,
  openJobFromLead,
  saveContractor,
  transitionJob,
  uploadPhotoPack,
  createLead,
  ingestLead,
} from "../lib/services.js";

const NOW = new Date("2026-06-01T00:00:00Z");

function contractor(overrides = {}) {
  return {
    name: "Ada File",
    email: "ada@file.test",
    abn: "10000000999",
    abnStatus: "active",
    cocExpiry: "2027-01-01",
    agreementDate: "2026-01-15",
    lockedRates: { 1: "120.00", 2: "150.00" },
    bankDetails: { accountName: "Ada File", bsb: "000000", accountNumber: "99988877" },
    ...overrides,
  };
}

const admin = { id: "usr_admin", email: "kwan@innerturn.test", role: "admin", lotIds: [], contractorId: null };

async function desk() {
  const store = createMemoryStore();
  const lot = await createLot(store, admin, { name: "Fitzroy 2", address: "2 Smith St" });
  const other = await createLot(store, admin, { name: "Carlton 9", address: "9 Lygon St" });
  const saved = await saveContractor(store, admin, contractor(), null, NOW);
  const manager = await inviteUser(store, admin, {
    email: "maya@innerturn.test",
    role: "manager",
    name: "Maya",
    lotIds: [lot.id],
  });
  return {
    store,
    lot,
    other,
    contractor: saved,
    manager: { ...manager, role: "manager" },
  };
}

test("ABN is masked to the last three digits and bank fields are removed", () => {
  assert.equal(maskAbn("10000000999"), "••••••••999");
  const view = presentContractor({
    id: "con_1",
    name: "Ada",
    abn: "10000000999",
    bankDetails: { accountName: "Ada File", bsb: "000000", accountNumber: "99988877" },
    bankDetailsReceived: true,
  }, "manager");
  const raw = JSON.stringify(view);
  assert.equal(Object.hasOwn(view, "abn"), false);
  assert.equal(Object.hasOwn(view, "bankDetails"), false);
  assert.equal(view.abnMasked, "••••••••999");
  assert.equal(raw.includes("99988877"), false);
  assert.equal(raw.includes("10000000999"), false);
  assert.equal(raw.includes("000000"), false);

  const nested = JSON.stringify(redactSecrets({
    before: { contractor: { abn: "10000000999", bankDetails: { accountNumber: "99988877", bsb: "000000" } } },
  }, "contractor"));
  assert.equal(nested.includes("99988877"), false);
  assert.equal(nested.includes("10000000999"), false);

  const full = presentContractor({
    id: "con_1",
    abn: "10000000999",
    bankDetails: { accountNumber: "99988877", bsb: "000000", accountName: "Ada File" },
  }, "admin");
  assert.equal(full.abn, "10000000999");
  assert.equal(full.bankDetails.accountNumber, "99988877");
});

test("login is invite-only and contractors need a current FILE record", () => {
  const record = {
    abn: "10000000999",
    abnStatus: "active",
    cocExpiry: "2027-01-01",
    agreementDate: "2026-01-15",
    lockedRates: { 1: 12000 },
    bankDetailsReceived: true,
  };
  assert.equal(isOnFile(record, NOW).ok, true);
  assert.equal(isOnFile({ ...record, cocExpiry: "2026-05-01" }, NOW).ok, false);
  assert.ok(isOnFile({ ...record, agreementDate: "" }, NOW).reasons.includes("agreement"));

  const users = [
    { email: "maya@innerturn.test", role: "manager", invited: true, lotIds: ["lot_a"] },
    { email: "ada@file.test", role: "contractor", invited: true, contractorId: "con_1" },
  ];
  const contractors = [{ id: "con_1", ...record }];
  const allowed = canAuthenticate({
    email: "Maya@Innerturn.test",
    users,
    contractors,
    adminEmails: ["kwan@innerturn.test"],
    now: NOW,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.role, "manager");

  assert.equal(canAuthenticate({
    email: "stranger@example.com",
    users,
    contractors,
    adminEmails: ["kwan@innerturn.test"],
    now: NOW,
  }).allowed, false);

  assert.equal(canAuthenticate({
    email: "kwan@innerturn.test",
    users: [],
    contractors: [],
    adminEmails: ["kwan@innerturn.test"],
    now: NOW,
  }).role, "admin");

  assert.equal(canAuthenticate({
    email: "ada@file.test",
    users,
    contractors,
    adminEmails: [],
    now: NOW,
  }).allowed, true);

  assert.equal(canAuthenticate({
    email: "ada@file.test",
    users,
    contractors: [{ ...contractors[0], cocExpiry: "2020-01-01" }],
    adminEmails: [],
    now: NOW,
  }).reason, "not_on_file");
});

test("the FILE register redacts bank details and the full ABN for managers", async () => {
  const { store, manager } = await desk();
  const rows = await listContractors(store, manager, NOW);
  const raw = JSON.stringify(rows);
  assert.equal(rows[0].onFile, true);
  assert.equal(rows[0].abnMasked.endsWith("999"), true);
  assert.equal(raw.includes("99988877"), false);
  assert.equal(raw.includes("10000000999"), false);
  assert.equal(Object.hasOwn(rows[0], "bankDetails"), false);
  assert.equal(Object.hasOwn(rows[0], "abn"), false);

  const asAdmin = await listContractors(store, admin, NOW);
  assert.equal(asAdmin[0].bankDetails.accountNumber, "99988877");
  assert.equal(asAdmin[0].abn, "10000000999");
});

test("dispatch, payment, and lot scope are enforced with an audit trail", async () => {
  const { store, lot, other, contractor: fileContractor, manager } = await desk();
  const lead = await createLead(store, manager, {
    clientName: "Jo Guest",
    clientEmail: "jo@guest.test",
    beds: 1,
    lotId: lot.id,
    address: "2 Smith St",
  });
  await assert.rejects(
    () => createLead(store, manager, { clientName: "Nope", beds: 1, lotId: other.id }),
    (error) => error.code === "forbidden",
  );

  const job = await openJobFromLead(store, manager, lead.id);
  assert.equal(job.status, "LEAD");

  await assert.rejects(
    () => transitionJob(store, manager, job.id, { to: "DISPATCHED" }, NOW),
    (error) => error.code === "bad_transition",
  );

  const confirmed = await transitionJob(store, manager, job.id, { to: "CONFIRMED" }, NOW);
  assert.equal(confirmed.status, "CONFIRMED");

  await saveContractor(store, admin, contractor({ cocExpiry: "2020-01-01" }), fileContractor.id, NOW);
  await assert.rejects(
    () => transitionJob(store, manager, job.id, { to: "DISPATCHED", contractorId: fileContractor.id }, NOW),
    (error) => error.code === "not_on_file",
  );

  await saveContractor(store, admin, contractor({ lockedRates: { 1: "130.00" } }), fileContractor.id, NOW);
  await assert.rejects(
    () => transitionJob(store, manager, job.id, { to: "DISPATCHED", contractorId: fileContractor.id }, NOW),
    (error) => error.status === 400,
  );

  await saveContractor(store, admin, contractor(), fileContractor.id, NOW);
  const dispatched = await transitionJob(store, manager, job.id, { to: "DISPATCHED", contractorId: fileContractor.id }, NOW);
  assert.equal(dispatched.status, "DISPATCHED");
  assert.equal(dispatched.contractorPayCents, 12000);

  const otherManager = { id: "usr_other", email: "sam@innerturn.test", role: "manager", lotIds: [other.id], contractorId: null };
  await assert.rejects(
    () => transitionJob(store, otherManager, job.id, { to: "PHOTO_PACK_RECEIVED" }, NOW),
    (error) => error.status === 403 || error.status === 404,
  );

  const crew = { id: "usr_ada", email: "ada@file.test", role: "contractor", lotIds: [], contractorId: fileContractor.id };
  await assert.rejects(
    () => uploadPhotoPack(store, manager, job.id, { notes: "no", files: [{ name: "a.jpg", type: "image/jpeg", base64: Buffer.from("abc").toString("base64") }] }),
    (error) => error.status === 403,
  );
  const packed = await uploadPhotoPack(store, crew, job.id, {
    notes: "Kitchen and bath",
    files: [{ name: "kitchen.jpg", type: "image/jpeg", base64: Buffer.from("photo-bytes").toString("base64") }],
  });
  assert.equal(packed.status, "PHOTO_PACK_RECEIVED");
  assert.equal(Object.hasOwn(packed, "quote"), false);

  await transitionJob(store, manager, job.id, { to: "INVOICED" }, NOW);
  const paid = await transitionJob(store, admin, job.id, { to: "PAID" }, NOW);
  assert.equal(paid.status, "PAID");

  const log = await listActivity(store, admin);
  const payment = log.find((entry) => entry.action === "payment");
  assert.ok(payment);
  assert.equal(payment.actorEmail, admin.email);
  assert.equal(payment.before.status, "INVOICED");
  assert.equal(payment.after.status, "PAID");
  assert.ok(payment.at);

  const statusChange = log.find((entry) => entry.action === "status_change" && entry.after.status === "DISPATCHED");
  assert.equal(statusChange.actorEmail, manager.email);
  assert.equal(statusChange.before.status, "CONFIRMED");

  const managerLog = JSON.stringify(await listActivity(store, manager));
  assert.equal(managerLog.includes("99988877"), false);

  const crewLog = JSON.stringify(await listActivity(store, crew));
  assert.equal(crewLog.includes("clientTotalCents"), false);
  assert.equal(crewLog.includes("contractorPayCents"), false);
});

test("a trial can be used once per client and a second confirm is refused", async () => {
  const { store, lot, contractor: fileContractor, manager } = await desk();
  async function turn(name) {
    return createJob(store, manager, {
      clientName: name,
      clientEmail: "jo@guest.test",
      beds: 1,
      lotId: lot.id,
      sameDay: true,
      trialRequested: true,
    });
  }
  const first = await turn("Jo First");
  const confirmed = await transitionJob(store, manager, first.id, { to: "CONFIRMED" }, NOW);
  assert.equal(confirmed.trialApplied, true);
  assert.equal(confirmed.quote.trialDiscountCents, 1500);
  assert.equal(confirmed.quote.gst.label, "GST not charged");

  const second = await turn("Jo Second");
  await assert.rejects(
    () => transitionJob(store, manager, second.id, { to: "CONFIRMED" }, NOW),
    (error) => error.code === "trial_already_used",
  );
});

test("a Netlify form webhook becomes a lead without trusting extra fields", async () => {
  const store = createMemoryStore();
  const parsed = leadFromPayload({
    payload: {
      form_name: "quote",
      data: { name: "Alex", email: "Alex@Guest.test", beds: "2", same_day: "yes", event_week: "true" },
    },
  });
  assert.equal(parsed.clientEmail, "alex@guest.test");
  assert.equal(parsed.beds, 2);
  assert.equal(parsed.sameDay, true);
  assert.equal(parsed.eventWeek, true);

  const lead = await ingestLead(store, {
    payload: { data: { name: "Alex", email: "alex@guest.test", bedrooms: "3" } },
  });
  assert.equal(lead.status, "open");
  assert.equal(Object.hasOwn(lead, "rawPayload"), false);
});

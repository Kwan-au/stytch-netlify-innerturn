import assert from "node:assert/strict";
import test from "node:test";
import {
  actorMayTransition,
  evaluateTransition,
  isNextStatus,
  nextStatus,
} from "../lib/transitions.js";

const manager = { role: "manager", lotIds: ["lot_a"], contractorId: null };
const otherManager = { role: "manager", lotIds: ["lot_b"], contractorId: null };
const admin = { role: "admin", lotIds: [], contractorId: null };
const contractor = { role: "contractor", lotIds: [], contractorId: "con_1" };

function job(status, extra = {}) {
  return { status, lotId: "lot_a", contractorId: "con_1", ...extra };
}

test("statuses only move one step forward", () => {
  assert.equal(nextStatus("LEAD"), "CONFIRMED");
  assert.equal(nextStatus("CONFIRMED"), "DISPATCHED");
  assert.equal(nextStatus("DISPATCHED"), "PHOTO_PACK_RECEIVED");
  assert.equal(nextStatus("PHOTO_PACK_RECEIVED"), "INVOICED");
  assert.equal(nextStatus("INVOICED"), "PAID");
  assert.equal(nextStatus("PAID"), null);

  assert.equal(isNextStatus("LEAD", "CONFIRMED"), true);
  assert.equal(isNextStatus("LEAD", "DISPATCHED"), false);
  assert.equal(isNextStatus("PAID", "INVOICED"), false);
  assert.equal(isNextStatus("INVOICED", "PHOTO_PACK_RECEIVED"), false);

  const skip = evaluateTransition({ actor: admin, job: job("LEAD"), to: "DISPATCHED" });
  assert.equal(skip.ok, false);
  assert.equal(skip.code, "bad_transition");

  const back = evaluateTransition({ actor: admin, job: job("PAID"), to: "INVOICED" });
  assert.equal(back.ok, false);
});

test("managers stay on their own lots and cannot receive the photo pack", () => {
  assert.equal(actorMayTransition(manager, job("LEAD"), "CONFIRMED"), true);
  assert.equal(actorMayTransition(otherManager, job("LEAD"), "CONFIRMED"), false);
  assert.equal(actorMayTransition(manager, job("DISPATCHED"), "PHOTO_PACK_RECEIVED"), false);

  const forbidden = evaluateTransition({
    actor: otherManager,
    job: job("INVOICED"),
    to: "PAID",
  });
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.code, "forbidden");
});

test("contractors can only upload the pack on their own dispatched turn", () => {
  assert.equal(actorMayTransition(contractor, job("DISPATCHED"), "PHOTO_PACK_RECEIVED"), true);
  assert.equal(actorMayTransition(contractor, job("DISPATCHED", { contractorId: "con_2" }), "PHOTO_PACK_RECEIVED"), false);
  assert.equal(actorMayTransition(contractor, job("LEAD"), "CONFIRMED"), false);
  assert.equal(actorMayTransition(contractor, job("INVOICED"), "PAID"), false);

  const viaStatus = evaluateTransition({
    actor: contractor,
    job: job("DISPATCHED"),
    to: "PHOTO_PACK_RECEIVED",
  });
  assert.equal(viaStatus.ok, false);
  assert.equal(viaStatus.code, "photo_pack_required");
});

test("an admin can move a turn except by skipping the photo pack upload", () => {
  const paid = evaluateTransition({ actor: admin, job: job("INVOICED"), to: "PAID" });
  assert.equal(paid.ok, true);
  const pack = evaluateTransition({ actor: admin, job: job("DISPATCHED"), to: "PHOTO_PACK_RECEIVED" });
  assert.equal(pack.code, "photo_pack_required");
});

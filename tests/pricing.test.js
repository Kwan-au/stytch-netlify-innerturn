import assert from "node:assert/strict";
import test from "node:test";
import { floorsFor, GST_LABEL, quote } from "../lib/pricing.js";

const floors = floorsFor({});

function price(overrides) {
  return quote({ floors, contractorPayCents: 12000, ...overrides });
}

test("locked card prices with no extras and no GST", () => {
  const one = price({ beds: 1 });
  assert.equal(one.ok, true);
  assert.equal(one.cardCents, 14900);
  assert.equal(one.clientTotalCents, 14900);
  assert.equal(one.deskKeepCents, 2900);
  assert.equal(one.gst.charged, false);
  assert.equal(one.gst.cents, 0);
  assert.equal(one.gst.label, GST_LABEL);
  assert.equal(one.clientTotalCents, one.beforeTrialCents - one.trialDiscountCents);

  assert.equal(price({ beds: 2, contractorPayCents: 15000 }).cardCents, 18900);
  assert.equal(price({ beds: 3, contractorPayCents: 18000 }).cardCents, 22900);
  assert.equal(price({ beds: 4, contractorPayCents: 22000 }).cardCents, 27900);
});

test("same-day extras stay at the locked dollar amounts", () => {
  assert.equal(price({ beds: 1, sameDay: true }).sameDayExtraCents, 4000);
  assert.equal(price({ beds: 1, sameDay: true }).clientTotalCents, 18900);
  assert.equal(price({ beds: 2, sameDay: true, contractorPayCents: 15000 }).sameDayExtraCents, 5000);
  assert.equal(price({ beds: 3, sameDay: true, contractorPayCents: 18000 }).sameDayExtraCents, 6000);
  assert.equal(price({ beds: 4, sameDay: true, contractorPayCents: 22000 }).sameDayExtraCents, 7000);
});

test("event week adds 25 percent of the card and does not inflate the same-day extra", () => {
  const one = price({ beds: 1, eventWeek: true, sameDay: true });
  assert.equal(one.eventUpliftCents, 3725);
  assert.equal(one.sameDayExtraCents, 4000);
  assert.equal(one.clientTotalCents, 14900 + 3725 + 4000);

  assert.equal(price({ beds: 2, eventWeek: true, contractorPayCents: 15000 }).eventUpliftCents, 4725);
  assert.equal(price({ beds: 3, eventWeek: true, contractorPayCents: 18000 }).eventUpliftCents, 5725);
  const four = price({ beds: 4, eventWeek: true, sameDay: true, contractorPayCents: 22000 });
  assert.equal(four.eventUpliftCents, 6975);
  assert.equal(four.sameDayExtraCents, 7000);
  assert.equal(four.clientTotalCents, 41875);
  assert.notEqual(four.clientTotalCents, Math.round(41875 * 1.1));
});

test("trial is fifteen dollars once, and only while the floor holds", () => {
  const allowed = price({ beds: 1, trial: true, contractorPayCents: 11000 });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.trialDiscountCents, 1500);
  assert.equal(allowed.clientTotalCents, 13400);
  assert.equal(allowed.deskKeepCents, 2400);

  const blocked = price({ beds: 1, trial: true, contractorPayCents: 12900 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.trialDiscountCents, 0);
  assert.equal(blocked.clientTotalCents, 14900);
  assert.ok(blocked.reasons.some((item) => item.code === "trial_breaks_floor"));

  const used = price({ beds: 1, trial: true, contractorPayCents: 11000, trialBlock: "already_used" });
  assert.equal(used.ok, false);
  assert.equal(used.trialDiscountCents, 0);
  assert.ok(used.reasons.some((item) => item.code === "trial_already_used"));
});

test("1-bed pay band and desk keep are locked", () => {
  assert.equal(price({ beds: 1, contractorPayCents: 11000 }).ok, true);
  assert.equal(price({ beds: 1, contractorPayCents: 12900 }).ok, true);
  assert.equal(price({ beds: 1, contractorPayCents: 12900 }).deskKeepCents, 2000);

  const low = price({ beds: 1, contractorPayCents: 10900 });
  assert.equal(low.ok, false);
  assert.ok(low.reasons.some((item) => item.code === "pay_below_band"));

  const high = price({ beds: 1, contractorPayCents: 13000 });
  assert.equal(high.ok, false);
  assert.ok(high.reasons.some((item) => item.code === "pay_above_band"));
  assert.ok(high.reasons.some((item) => item.code === "floor"));
});

test("2-bed pay cap is locked and the inferred keep is $30", () => {
  const atCap = price({ beds: 2, contractorPayCents: 15900 });
  assert.equal(atCap.ok, true);
  assert.equal(atCap.deskKeepCents, 3000);
  assert.equal(atCap.floor.source, "inferred");

  const over = price({ beds: 2, contractorPayCents: 16000 });
  assert.equal(over.ok, false);
  assert.ok(over.reasons.some((item) => item.code === "pay_above_band"));

  const trial = price({ beds: 2, contractorPayCents: 15900, trial: true });
  assert.equal(trial.ok, false);
  assert.equal(trial.trialDiscountCents, 0);
  assert.ok(trial.reasons.some((item) => item.code === "trial_breaks_floor"));
});

test("3-bed and 4-bed floors are configurable placeholders", () => {
  const three = price({ beds: 3, contractorPayCents: 18000 });
  assert.equal(three.ok, true);
  assert.equal(three.minDeskKeepCents, 4000);
  assert.equal(three.floor.todo, true);
  assert.match(three.floor.note, /TODO\(Kwan\)/);

  const four = price({ beds: 4, contractorPayCents: 24000 });
  assert.equal(four.ok, false);
  assert.ok(four.reasons.some((item) => item.code === "floor"));

  const configured = floorsFor({ MARGIN_FLOOR_3_BED_CENTS: "4500", MARGIN_FLOOR_1_BED_CENTS: "0" });
  assert.equal(configured[3].minDeskKeepCents, 4500);
  assert.equal(configured[3].todo, false);
  assert.equal(configured[1].minDeskKeepCents, 2000);
  assert.equal(configured[1].minPayCents, 11000);
  assert.equal(configured[1].maxPayCents, 12900);

  const broken = floorsFor({ MARGIN_FLOOR_4_BED_CENTS: "nope" });
  assert.equal(broken[4].minDeskKeepCents, 5000);
  assert.equal(broken[4].todo, true);
});

test("unknown bed size is refused and still says GST is not charged", () => {
  const result = price({ beds: 5 });
  assert.equal(result.ok, false);
  assert.equal(result.gst.label, GST_LABEL);
  assert.equal(result.clientTotalCents, 0);
});

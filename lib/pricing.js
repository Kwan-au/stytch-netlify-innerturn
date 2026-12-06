/**
 * Locked public card for Inner Turn. Do not change these figures without
 * an explicit instruction from Kwan. GST is not charged (not registered).
 */
export const GST_LABEL = "GST not charged";

export const CARD_PRICES_CENTS = Object.freeze({
  1: 14900,
  2: 18900,
  3: 22900,
  4: 27900,
});

export const SAME_DAY_EXTRAS_CENTS = Object.freeze({
  1: 4000,
  2: 5000,
  3: 6000,
  4: 7000,
});

export const EVENT_WEEK_UPLIFT = 0.25;
export const TRIAL_DISCOUNT_CENTS = 1500;
export const BED_SIZES = Object.freeze([1, 2, 3, 4]);

const REASONS = {
  beds: "Choose a 1, 2, 3, or 4 bed turn.",
  pay_below_band: "Contractor pay is below the locked band.",
  pay_above_band: "Contractor pay is above the locked cap.",
  floor: "Desk keep is under the margin floor.",
  trial_already_used: "The trial discount was already used for this client.",
  trial_needs_email: "A trial needs the client's email, once only.",
  trial_breaks_floor: "The trial would drop desk keep under the margin floor, so it is not applied.",
};

/**
 * 1-bed pay band and $20 keep are locked.
 * 2-bed pay cap of $159 is locked. The $30 keep is inferred from $189 − $159.
 * 3-bed and 4-bed keeps are placeholders until Kwan confirms them.
 * Env may set only the 3-bed and 4-bed keeps. It cannot weaken the locked card.
 */
export function floorsFor(env = process.env) {
  return {
    1: {
      minDeskKeepCents: 2000,
      minPayCents: 11000,
      maxPayCents: 12900,
      source: "locked",
      todo: false,
      note: "Locked: contractor pay $110–$129 and desk keep at least $20.",
    },
    2: {
      minDeskKeepCents: 3000,
      minPayCents: null,
      maxPayCents: 15900,
      source: "inferred",
      todo: false,
      note: "Pay cap $159 is locked. Minimum desk keep $30 is inferred from the $189 card minus that cap. It is not a separately locked figure.",
    },
    3: todoFloor(3, 4000, env),
    4: todoFloor(4, 5000, env),
  };
}

function todoFloor(beds, fallbackCents, env) {
  const raw = env[`MARGIN_FLOOR_${beds}_BED_CENTS`];
  const parsed = raw == null || raw === "" ? null : Number(raw);
  const valid = Number.isInteger(parsed) && parsed >= 0 && parsed <= 100000;
  return {
    minDeskKeepCents: valid ? parsed : fallbackCents,
    minPayCents: null,
    maxPayCents: null,
    source: valid ? "env" : "todo-default",
    todo: !valid,
    note: valid
      ? `Minimum desk keep is set from MARGIN_FLOOR_${beds}_BED_CENTS.`
      : `TODO(Kwan): confirm the ${beds}-bed minimum desk keep. Placeholder $${fallbackCents / 100} until MARGIN_FLOOR_${beds}_BED_CENTS is set.`,
  };
}

export function parseBeds(value) {
  const beds = Number(value);
  return BED_SIZES.includes(beds) ? beds : null;
}

function reason(code) {
  return { code, message: REASONS[code] || code };
}

/**
 * Price order: locked card, then +25% of the card for an event week,
 * then the locked same-day extra (not inflated by the 25%), then trial −$15
 * only when the floor still holds. GST is never added.
 *
 * With no contractor pay, 1-bed and 2-bed are checked at the pay cap
 * (the tightest legal keep). 3-bed and 4-bed are checked again at dispatch.
 */
export function quote(input, env = process.env) {
  const beds = parseBeds(input.beds);
  const floors = input.floors || floorsFor(env);
  const floor = beds ? floors[beds] : null;
  const sameDay = Boolean(input.sameDay);
  const eventWeek = Boolean(input.eventWeek);
  const trial = Boolean(input.trial);
  const reasons = [];

  if (!beds || !floor) {
    reasons.push(reason("beds"));
    return refused(reasons);
  }

  const cardCents = CARD_PRICES_CENTS[beds];
  const eventUpliftCents = eventWeek ? Math.round((cardCents * 25) / 100) : 0;
  const sameDayExtraCents = sameDay ? SAME_DAY_EXTRAS_CENTS[beds] : 0;
  const beforeTrialCents = cardCents + eventUpliftCents + sameDayExtraCents;

  const paySupplied = Number.isInteger(input.contractorPayCents);
  const payCents = paySupplied
    ? input.contractorPayCents
    : floor.maxPayCents;
  const provisional = !paySupplied;

  if (payCents != null && floor.minPayCents != null && payCents < floor.minPayCents) {
    reasons.push(reason("pay_below_band"));
  }
  if (payCents != null && floor.maxPayCents != null && payCents > floor.maxPayCents) {
    reasons.push(reason("pay_above_band"));
  }

  let trialDiscountCents = 0;
  if (trial) {
    if (input.trialBlock === "already_used") {
      reasons.push(reason("trial_already_used"));
    } else if (input.trialBlock === "needs_email") {
      reasons.push(reason("trial_needs_email"));
    } else {
      const keepIfTrial = payCents == null
        ? beforeTrialCents - TRIAL_DISCOUNT_CENTS
        : beforeTrialCents - TRIAL_DISCOUNT_CENTS - payCents;
      if (keepIfTrial < floor.minDeskKeepCents) {
        reasons.push(reason("trial_breaks_floor"));
      } else {
        trialDiscountCents = TRIAL_DISCOUNT_CENTS;
      }
    }
  }

  const clientTotalCents = beforeTrialCents - trialDiscountCents;
  const deskKeepCents = payCents == null ? null : clientTotalCents - payCents;
  if (deskKeepCents != null && deskKeepCents < floor.minDeskKeepCents) {
    reasons.push(reason("floor"));
  }

  const warnings = [];
  if (provisional && floor.maxPayCents == null) {
    warnings.push({
      code: "rate_checked_at_dispatch",
      message: "The margin floor is checked again when a FILE contractor's locked rate is chosen.",
    });
  }
  if (floor.todo) {
    warnings.push({ code: "floor_todo", message: floor.note });
  }

  return {
    ok: reasons.length === 0,
    beds,
    cardCents,
    eventUpliftCents,
    sameDayExtraCents,
    beforeTrialCents,
    trialDiscountCents,
    clientTotalCents,
    contractorPayCents: payCents,
    deskKeepCents,
    minDeskKeepCents: floor.minDeskKeepCents,
    provisional,
    floor: {
      source: floor.source,
      todo: floor.todo,
      note: floor.note,
      minPayCents: floor.minPayCents,
      maxPayCents: floor.maxPayCents,
    },
    gst: { charged: false, cents: 0, label: GST_LABEL },
    reasons,
    warnings,
  };
}

function refused(reasons) {
  return {
    ok: false,
    beds: null,
    cardCents: 0,
    eventUpliftCents: 0,
    sameDayExtraCents: 0,
    beforeTrialCents: 0,
    trialDiscountCents: 0,
    clientTotalCents: 0,
    contractorPayCents: null,
    deskKeepCents: null,
    minDeskKeepCents: null,
    provisional: false,
    floor: null,
    gst: { charged: false, cents: 0, label: GST_LABEL },
    reasons,
    warnings: [],
  };
}

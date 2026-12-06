import { isCurrentOn, isIsoDate } from "./dates.js";
import { normaliseAbn } from "./ids.js";

/**
 * FILE means the contractor can be dispatched and can sign in:
 * ABN (11 digits, status active), current public-liability CoC,
 * signed agreement, at least one locked rate, and bank details received.
 * Dispatch also requires a locked rate for the bed size on the turn.
 */
export function isOnFile(contractor, now = new Date()) {
  const reasons = [];
  if (!contractor) return { ok: false, reasons: ["missing"] };

  if (!normaliseAbn(contractor.abn)) reasons.push("abn");
  if (contractor.abnStatus !== "active") reasons.push("abn_status");
  if (!isIsoDate(contractor.cocExpiry)) reasons.push("coc");
  else if (!isCurrentOn(contractor.cocExpiry, now)) reasons.push("coc_expired");
  if (!isIsoDate(contractor.agreementDate)) reasons.push("agreement");

  const rates = contractor.lockedRates || {};
  const hasRate = [1, 2, 3, 4].some((beds) => Number.isInteger(rates[beds] ?? rates[String(beds)]) && (rates[beds] ?? rates[String(beds)]) > 0);
  if (!hasRate) reasons.push("locked_rates");
  if (contractor.bankDetailsReceived !== true) reasons.push("bank_details");

  return { ok: reasons.length === 0, reasons };
}

export function lockedRateCents(contractor, beds) {
  if (!contractor || !contractor.lockedRates) return null;
  const value = contractor.lockedRates[beds] ?? contractor.lockedRates[String(beds)];
  return Number.isInteger(value) ? value : null;
}

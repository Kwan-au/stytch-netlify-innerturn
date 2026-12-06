import { isIsoDate } from "./dates.js";
import { normaliseEmail } from "./ids.js";
import { parseBeds } from "./pricing.js";

const YES = new Set(["1", "true", "yes", "y", "on"]);

function pick(data, keys) {
  for (const key of keys) {
    if (data[key] != null && String(data[key]).trim() !== "") return data[key];
  }
  return "";
}

function asBool(value) {
  return YES.has(String(value ?? "").trim().toLowerCase());
}

/** Accept a Netlify form webhook body or a flat manual payload. */
export function leadFromPayload(body) {
  const data = body?.payload?.data || body?.data || body || {};
  const requested = String(pick(data, ["requestedDate", "date", "turn_date", "turnDate"])).trim();
  const email = normaliseEmail(pick(data, ["clientEmail", "email"]));
  return {
    clientName: String(pick(data, ["clientName", "name", "full_name", "fullName"])).trim(),
    clientEmail: email,
    clientPhone: String(pick(data, ["clientPhone", "phone", "mobile", "phone_number"])).trim(),
    beds: parseBeds(pick(data, ["beds", "bedrooms", "bed", "bedroom"])),
    address: String(pick(data, ["address", "property", "property_address"])).trim(),
    requestedDate: isIsoDate(requested) ? requested : "",
    sameDay: asBool(pick(data, ["sameDay", "same_day"])),
    eventWeek: asBool(pick(data, ["eventWeek", "event_week"])),
    trialRequested: asBool(pick(data, ["trialRequested", "trial", "trial_requested"])),
    notes: String(pick(data, ["notes", "message", "comments"])).trim(),
    lotId: String(pick(data, ["lotId", "lot", "lot_id"])).trim(),
  };
}

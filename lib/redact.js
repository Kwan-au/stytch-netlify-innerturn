const SECRET_KEYS = new Set(["bankDetails", "accountNumber", "bsb", "accountName", "abn"]);

export function maskAbn(abn) {
  const digits = String(abn ?? "").replace(/\s/g, "");
  if (digits.length < 3) return "•••";
  const hidden = Math.max(digits.length - 3, 8);
  return `${"•".repeat(hidden)}${digits.slice(-3)}`;
}

/** Strip bank fields and the full ABN. Used on the server before a response is sent. */
export function redactSecrets(value, role) {
  if (role === "admin" || value == null) return value;
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, role));
  if (typeof value !== "object") return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEYS.has(key)) {
      if (key === "abn") out.abnMasked = maskAbn(child);
      continue;
    }
    out[key] = redactSecrets(child, role);
  }
  return out;
}

export function presentContractor(contractor, role) {
  if (!contractor) return null;
  const { bankDetails, abn, ...rest } = contractor;
  const base = {
    ...rest,
    bankDetailsReceived: contractor.bankDetailsReceived === true,
  };
  if (role === "admin") {
    return { ...base, abn: abn || null, bankDetails: bankDetails || null };
  }
  return { ...base, abnMasked: maskAbn(abn) };
}

export function presentJob(job, role) {
  if (!job) return null;
  const copy = { ...job };
  if (role === "contractor") {
    delete copy.quote;
    delete copy.contractorPayCents;
    delete copy.trialApplied;
    delete copy.trialRequested;
  }
  return role === "admin" ? copy : redactSecrets(copy, role);
}

export function presentLead(lead, role) {
  if (!lead) return null;
  if (role === "admin") return { ...lead };
  const { rawPayload, ...rest } = lead;
  return redactSecrets(rest, role);
}

function hideCommercial(value) {
  if (!value || typeof value !== "object") return value;
  const copy = { ...value };
  delete copy.contractorPayCents;
  delete copy.clientTotalCents;
  delete copy.deskKeepCents;
  return copy;
}

export function presentActivity(entry, role) {
  if (!entry) return null;
  const copy = { ...entry };
  if (role === "contractor") {
    copy.before = hideCommercial(copy.before);
    copy.after = hideCommercial(copy.after);
  }
  if (role === "admin") return copy;
  return redactSecrets(copy, role);
}

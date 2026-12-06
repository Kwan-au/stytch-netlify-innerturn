/** Integer cents. The desk never stores money as a float. */

export function parseDollarsToCents(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null;
    const cents = Math.round(value * 100);
    if (Math.abs(value * 100 - cents) > 0.000001) return null;
    return cents;
  }
  const text = String(value).trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [dollars, fraction = ""] = text.split(".");
  return Number(dollars) * 100 + Number((fraction + "00").slice(0, 2));
}

export function formatAud(cents) {
  const amount = Number(cents);
  if (!Number.isInteger(amount)) return "—";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars.toLocaleString("en-AU")}.${rem}`;
}

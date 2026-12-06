import { randomBytes } from "crypto";

export function createId(prefix) {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

export function normaliseEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normaliseAbn(value) {
  const digits = String(value ?? "").replace(/\s/g, "");
  if (!/^\d{11}$/.test(digits)) return null;
  return digits;
}

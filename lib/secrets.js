import { timingSafeEqual } from "crypto";

export function secretsMatch(expected, got) {
  if (!expected || got == null) return false;
  const left = Buffer.from(String(expected));
  const right = Buffer.from(String(got));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

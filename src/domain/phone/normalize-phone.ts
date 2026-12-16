import { OPERATOR_PREFIXES } from "@/config/operator-prefixes";
import { AuthError } from "@/domain/errors/auth-error";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

// why: one canonical mobile key so password and OTP login share a single account.
export function normalizeIranMobile(input: string): string {
  const folded = toAsciiDigits(input).replace(/[\s()\-‐−]+/g, "");
  const national = toNational(folded);
  if (!/^09\d{9}$/.test(national) || !OPERATOR_PREFIXES.has(national.slice(0, 4))) {
    throw new AuthError("INVALID_PHONE");
  }
  return national;
}

// why: users paste Persian or Arabic digits; the stored key must be ASCII.
function toAsciiDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (char) => {
    const persian = PERSIAN_DIGITS.indexOf(char);
    if (persian >= 0) return String(persian);
    return String(ARABIC_DIGITS.indexOf(char));
  });
}

// why: gateways and users send 98, +98, 0098, and numbers without the leading zero.
function toNational(value: string): string {
  if (value.startsWith("+98")) return `0${value.slice(3)}`;
  if (value.startsWith("0098")) return `0${value.slice(4)}`;
  if (value.startsWith("98") && value.length === 12) return `0${value.slice(2)}`;
  if (/^9\d{9}$/.test(value)) return `0${value}`;
  return value;
}

import { maskPhone } from "@/domain/phone/mask-phone";

const SENSITIVE_KEY = /password|token|secret|otp|code|hash|cookie|authorization/i;

// why: audit rows outlive the request and must not keep secrets or raw phone numbers.
export function sanitizeMetadata(
  metadata: Record<string, unknown> | null = null,
): Record<string, string | number | boolean | null> | null {
  if (!metadata) return null;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (typeof value === "string" && key.toLowerCase().includes("phone")) {
      clean[key] = maskPhone(value);
      continue;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null) {
      clean[key] = value;
    }
  }
  return clean;
}

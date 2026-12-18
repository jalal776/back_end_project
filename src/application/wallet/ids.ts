import { AuthError } from "@/domain/errors/auth-error";

// why: path ids are decimal integers; anything else is the same invalid-input code as a bad body.
export function parsePositiveInt(value: string): number {
  if (!/^\d+$/.test(value)) throw new AuthError("INVALID_INPUT");
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new AuthError("INVALID_INPUT");
  return parsed;
}

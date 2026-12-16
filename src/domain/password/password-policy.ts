import { AuthError } from "@/domain/errors/auth-error";

// why: length limits stop trivial and oversized secrets without composition rules.
export function assertPasswordAllowed(
  password: string,
  commonPasswords: ReadonlySet<string> = new Set(),
): void {
  if (password.length < 8 || password.length > 128) {
    throw new AuthError("PASSWORD_REJECTED");
  }
  if (commonPasswords.has(password.toLowerCase())) {
    throw new AuthError("PASSWORD_REJECTED");
  }
}

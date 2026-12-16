// why: step-up windows are a pure comparison so routes cannot invent their own clock math.
export function isVerificationFresh(
  lastVerifiedAtMs: number,
  nowMs: number,
  windowSeconds: number,
): boolean {
  return nowMs - lastVerifiedAtMs <= windowSeconds * 1000;
}

// why: lockout delay grows with repeated failures but stays inside the 15-minute window.
export function lockoutSeconds(level: number): number {
  const safeLevel = Math.max(1, level);
  return Math.min(15 * 60, 60 * 2 ** (safeLevel - 1));
}

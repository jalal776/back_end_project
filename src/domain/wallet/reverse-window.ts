export const REVERSE_WINDOW_MS = 30 * 60 * 1000;

// why: Zarinpal only reverses a payment for 30 minutes after it was credited.
export function isReverseWindowOpen(creditedAt: Date, now: Date): boolean {
  return now.getTime() - creditedAt.getTime() < REVERSE_WINDOW_MS;
}

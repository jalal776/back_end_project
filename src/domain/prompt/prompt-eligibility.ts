export type PromptDecisionInput = {
  hasPassword: boolean;
  loginMethod: "otp" | "password";
  snoozeUntil: Date | null;
  now: Date;
};

// why: the server, not the browser, decides whether the optional password prompt is eligible.
export function shouldOfferPasswordPrompt(input: PromptDecisionInput): boolean {
  if (input.loginMethod !== "otp") return false;
  if (input.hasPassword) return false;
  if (input.snoozeUntil && input.snoozeUntil.getTime() > input.now.getTime()) return false;
  return true;
}

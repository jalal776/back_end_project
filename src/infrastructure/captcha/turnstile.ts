// why: suspicious OTP volume needs a provider check that fails closed when the secret is missing.
export async function verifyTurnstile(input: { secret: string; token: string; ip: string }): Promise<boolean> {
  try {
    const body = new URLSearchParams({
      secret: input.secret,
      response: input.token,
      remoteip: input.ip,
    });
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return false;
    const payload = (await response.json()) as { success?: boolean };
    return payload.success === true;
  } catch {
    return false;
  }
}

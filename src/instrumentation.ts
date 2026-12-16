export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { getEnv } = await import("@/config/env");
  const { warmDummyHash } = await import("@/infrastructure/crypto/password-hasher");
  const { argonParams } = await import("@/application/auth/deps");
  const env = getEnv();
  await warmDummyHash(argonParams(env));
}

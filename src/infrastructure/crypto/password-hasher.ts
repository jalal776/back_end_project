import { hash, verify } from "@node-rs/argon2";

export type ArgonParams = {
  memoryCost: number;
  timeCost: number;
  parallelism: number;
};

let dummyHash: Promise<string> | null = null;

// why: password storage stays on Argon2id with the configured OWASP-style cost.
export function hashPassword(password: string, params: ArgonParams): Promise<string> {
  return hash(password, {
    algorithm: 2,
    memoryCost: params.memoryCost,
    timeCost: params.timeCost,
    parallelism: params.parallelism,
  });
}

// why: a malformed hash must look like a mismatch, not a server exception.
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// why: unknown phone numbers still pay the Argon2 cost so responses are not trivially faster.
export function warmDummyHash(params: ArgonParams): Promise<string> {
  dummyHash ??= hashPassword("timing-equalizer-not-a-user-password", params);
  return dummyHash;
}

// why: login of an unknown number must run a real verification before it answers.
export async function verifyDummyPassword(password: string, params: ArgonParams): Promise<void> {
  const hashed = await warmDummyHash(params);
  await verifyPassword(hashed, password);
}

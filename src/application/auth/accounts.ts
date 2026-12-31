import { Prisma } from "@/generated/prisma/client";
import type { User } from "@/generated/prisma/client";
import { AuthError } from "@/domain/errors/auth-error";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { randomReferralCode } from "@/infrastructure/crypto/random";
import type { AuthDeps } from "@/application/auth/deps";
import { resolveReferrerId } from "@/application/referral/codes";

const CODE_ASSIGN_ATTEMPTS = 8;

// why: suspended and disabled accounts stay hidden until the caller has proved identity.
export function assertAccountActive(status: User["status"]): void {
  if (status === "ACTIVE") return;
  throw new AuthError(status === "SUSPENDED" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_DISABLED");
}

// why: two OTP verifications can insert the same phone; the unique key decides the winner.
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

// why: OTP login creates the account only after the code is consumed, and retries read the winner.
export async function registerOrLoadUser(
  deps: AuthDeps,
  input: { phone: string; referralCode?: string | null },
): Promise<User> {
  const now = deps.now();
  const existing = await deps.prisma.user.findUnique({ where: { phone: input.phone } });
  if (existing) return markPhoneVerified(deps, existing, now);
  const referredById = await resolveReferrerId(deps, { referralCode: input.referralCode });
  return createUserWithReferral(deps, { phone: input.phone, referredById, now });
}

// why: a returning phone must keep the original referrer even if a later login sends a code.
async function markPhoneVerified(deps: AuthDeps, user: User, now: Date): Promise<User> {
  if (user.phoneVerifiedAt) return user;
  return deps.prisma.user.update({
    where: { id: user.id },
    data: { phoneVerifiedAt: now },
  });
}

// why: phone uniqueness and invite-code uniqueness can both collide, and only phone means the row already exists.
async function createUserWithReferral(
  deps: AuthDeps,
  input: { phone: string; referredById: number | null; now: Date },
): Promise<User> {
  for (let attempt = 0; attempt < CODE_ASSIGN_ATTEMPTS; attempt += 1) {
    try {
      const created = await deps.prisma.user.create({
        data: {
          phone: input.phone,
          phoneVerifiedAt: input.now,
          status: "ACTIVE",
          referralCode: randomReferralCode(),
          referredById: input.referredById,
        },
      });
      await writeAudit(deps.prisma, {
        userId: created.id,
        eventType: "USER_AUTO_REGISTERED",
        metadata: { phone: input.phone },
      });
      return created;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await deps.prisma.user.findUnique({ where: { phone: input.phone } });
      if (raced) return markPhoneVerified(deps, raced, input.now);
    }
  }
  throw new AuthError("INTERNAL");
}

import { Prisma, type User } from "@/generated/prisma/client";
import { AuthError } from "@/domain/errors/auth-error";
import { normalizeReferralCode } from "@/domain/referral/invite-code";
import { randomReferralCode } from "@/infrastructure/crypto/random";
import type { AuthDeps } from "@/application/auth/deps";

const CODE_ASSIGN_ATTEMPTS = 8;

// why: every account needs a stable invite token before the client can share it.
export async function ensureReferralCode(deps: AuthDeps, user: User): Promise<User> {
  if (user.referralCode) return user;
  for (let attempt = 0; attempt < CODE_ASSIGN_ATTEMPTS; attempt += 1) {
    try {
      return await deps.prisma.user.update({
        where: { id: user.id },
        data: { referralCode: randomReferralCode() },
      });
    } catch (error) {
      if (!isReferralCodeCollision(error)) throw error;
    }
  }
  throw new AuthError("INTERNAL");
}

// why: a new account may name its inviter once, and only with a live invite code.
export async function resolveReferrerId(
  deps: AuthDeps,
  input: { referralCode?: string | null; newUserId?: number },
): Promise<number | null> {
  const raw = input.referralCode?.trim() ?? "";
  if (raw.length === 0) return null;
  const code = normalizeReferralCode(raw);
  if (!code) throw new AuthError("REFERRAL_CODE_INVALID");
  const referrer = await deps.prisma.user.findUnique({ where: { referralCode: code } });
  if (!referrer) throw new AuthError("REFERRAL_CODE_INVALID");
  if (input.newUserId !== undefined && referrer.id === input.newUserId) {
    throw new AuthError("REFERRAL_CODE_INVALID");
  }
  return referrer.id;
}

// why: the invite page needs the owner's code and how many accounts named them.
export async function readReferralSummary(
  deps: AuthDeps,
  user: User,
): Promise<{ referralCode: string; referredById: number | null; inviteCount: number }> {
  const ready = await ensureReferralCode(deps, user);
  const inviteCount = await deps.prisma.user.count({ where: { referredById: ready.id } });
  return {
    referralCode: ready.referralCode ?? "",
    referredById: ready.referredById,
    inviteCount,
  };
}

// why: a colliding invite token should be retried, while other unique failures must surface.
function isReferralCodeCollision(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

import { Prisma } from "@/generated/prisma/client";
import type { User } from "@/generated/prisma/client";
import { AuthError } from "@/domain/errors/auth-error";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import type { AuthDeps } from "@/application/auth/deps";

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
export async function registerOrLoadUser(deps: AuthDeps, phone: string): Promise<User> {
  const now = deps.now();
  try {
    const created = await deps.prisma.user.create({
      data: { phone, phoneVerifiedAt: now, status: "ACTIVE" },
    });
    await writeAudit(deps.prisma, {
      userId: created.id,
      eventType: "USER_AUTO_REGISTERED",
      metadata: { phone },
    });
    return created;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await deps.prisma.user.findUnique({ where: { phone } });
    if (!existing) throw error;
    if (existing.phoneVerifiedAt) return existing;
    return deps.prisma.user.update({
      where: { id: existing.id },
      data: { phoneVerifiedAt: now },
    });
  }
}

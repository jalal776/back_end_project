import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { recordPasswordFailure } from "@/infrastructure/redis/rate-limit";
import type { AuthDeps } from "@/application/auth/deps";

// why: login, password change, and password step-up must share one lockout counter.
export async function notePasswordFailure(
  deps: AuthDeps,
  input: {
    phone: string;
    ip: string;
    userId: number | null;
    userAgent: string | null;
    eventType: "LOGIN_PASSWORD_FAILED" | "STEP_UP_FAILED";
  },
): Promise<void> {
  await recordPasswordFailure(deps.redis, {
    phone: input.phone,
    ip: input.ip,
    phoneMax: deps.env.PASSWORD_FAIL_MAX_PER_PHONE,
    ipMax: deps.env.PASSWORD_FAIL_MAX_PER_IP,
    windowSeconds: deps.env.PASSWORD_FAIL_WINDOW_SECONDS,
  });
  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: input.eventType,
    ipAddress: input.ip,
    userAgent: input.userAgent,
    metadata: { phone: input.phone },
  });
}

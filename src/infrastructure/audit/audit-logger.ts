import type { AuthEventType, Prisma, PrismaClient } from "@/generated/prisma/client";
import { sanitizeMetadata } from "@/domain/audit/sanitize-metadata";
import { alert } from "@/infrastructure/alert";

export type AuditInput = {
  userId?: number | null;
  eventType: AuthEventType;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
};

// why: a failed audit insert must not turn a finished login into a 500, but it must be visible.
export async function writeAudit(prisma: PrismaClient, input: AuditInput): Promise<void> {
  try {
    await prisma.authAuditLog.create({
      data: {
        userId: input.userId ?? null,
        eventType: input.eventType,
        ipAddress: input.ipAddress?.slice(0, 45) ?? null,
        userAgent: input.userAgent?.slice(0, 255) ?? null,
        metadata: sanitizeMetadata(input.metadata) as Prisma.InputJsonValue,
      },
    });
  } catch {
    alert("auth.audit_failed", { eventType: input.eventType });
  }
}

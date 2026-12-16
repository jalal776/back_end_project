import "dotenv/config";
import { getPrisma } from "../src/infrastructure/db/prisma";
import { getEnv } from "../src/config/env";

// why: expired sessions and old audit rows should not accumulate forever.
async function main(): Promise<void> {
  const env = getEnv();
  const prisma = getPrisma();
  const now = Date.now();
  const sessionCutoff = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const auditCutoff = new Date(now - env.AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const sessions = await prisma.userSession.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: sessionCutoff } }, { revokedAt: { lt: sessionCutoff } }],
    },
  });
  const audits = await prisma.authAuditLog.deleteMany({
    where: { createdAt: { lt: auditCutoff } },
  });
  console.log(JSON.stringify({ deletedSessions: sessions.count, deletedAuditLogs: audits.count }));
  await prisma.$disconnect();
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : "Error";
  console.error(JSON.stringify({ alert: "auth.cleanup_failed", name }));
  process.exit(1);
});

import "dotenv/config";
import { getPrisma } from "../src/infrastructure/db/prisma";
import { randomReferralCode } from "../src/infrastructure/crypto/random";

// why: existing accounts need an invite token before the lazy login path assigns one.
async function main(): Promise<void> {
  const prisma = getPrisma();
  const users = await prisma.user.findMany({ where: { referralCode: null }, select: { id: true } });
  let updated = 0;
  for (const user of users) {
    await assignCode(user.id);
    updated += 1;
  }
  console.log(`backfilled ${updated}`);
  await prisma.$disconnect();
}

// why: a random Crockford token can collide, so each user retries a few times.
async function assignCode(userId: number): Promise<void> {
  const prisma = getPrisma();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { referralCode: randomReferralCode() },
      });
      return;
    } catch (error) {
      if (attempt === 7) throw error;
    }
  }
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : "Error";
  console.error(JSON.stringify({ alert: "referral.backfill_failed", name }));
  process.exit(1);
});

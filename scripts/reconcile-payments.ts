import "dotenv/config";
import { getWalletDeps } from "../src/application/wallet/deps";
import { reconcileUnverifiedPayments } from "../src/application/wallet/reconcile";

// why: paid attempts that never received a callback still need the same verify-and-credit path.
async function main(): Promise<void> {
  const deps = getWalletDeps();
  const result = await reconcileUnverifiedPayments(deps);
  console.log(JSON.stringify(result));
  await deps.prisma.$disconnect();
  deps.redis.disconnect();
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : "Error";
  console.error(JSON.stringify({ alert: "wallet.reconcile_failed", name }));
  process.exit(1);
});

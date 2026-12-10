import "dotenv/config";
import { prisma } from "@/lib/db";
import { checkoutServerService } from "@/services/checkout.server";

async function main() {
  const result = await checkoutServerService.expireStaleCheckouts(new Date());
  console.log(
    JSON.stringify({
      event: "checkout_reservation_sweep_completed",
      expiredCount: result.expiredCount,
      releasedBatchUnits: result.releasedBatchUnits,
      timestamp: new Date().toISOString(),
    })
  );
}

main()
  .catch((err) => {
    console.error("Failed to expire stale checkout reservations:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

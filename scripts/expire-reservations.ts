import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { checkoutServerService } from "@/services/checkout.server";

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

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

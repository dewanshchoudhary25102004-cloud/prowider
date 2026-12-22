import { PrismaClient } from "@prisma/client";
import { runIdempotentSeed } from "../src/lib/seed-data";

const prisma = new PrismaClient();

async function main() {
  await runIdempotentSeed(prisma);
  console.log("Seeded 3 services and 8 providers successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

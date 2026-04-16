const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const rows = await prisma.causalChain.findMany({
    select: { eventTitle: true, headline: true }
  });
  console.log(JSON.stringify(rows, null, 2));
}
run().finally(() => prisma.$disconnect());

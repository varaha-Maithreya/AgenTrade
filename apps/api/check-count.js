const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const count = await prisma.causalChain.count();
  console.log('Opportunities count:', count);
}
run().finally(() => prisma.$disconnect());

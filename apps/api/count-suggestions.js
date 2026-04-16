const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const count = await prisma.alert.count({
    where: {
      sentAt: { gte: since },
      type: { in: ['STRONG_BUY', 'STRONG_SELL', 'DIVERGENCE'] }
    }
  });
  console.log('New suggestions (opportunities) count:', count);
}
run().finally(() => prisma.$disconnect());

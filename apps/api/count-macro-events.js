const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const count = await prisma.article.count({
    where: {
      fetchedAt: { gte: since },
      eventSeverity: { in: ['high', 'critical', 'medium'] }
    }
  });
  console.log('Macro events today count:', count);
}
run().finally(() => prisma.$disconnect());

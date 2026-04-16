const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const rows = await prisma.causalChain.findMany({
    select: { eventTitle: true, sectorImpacts: true }
  });
  rows.forEach(r => {
    console.log('Event:', r.eventTitle);
    const impacts = JSON.parse(r.sectorImpacts || '[]');
    impacts.forEach(i => {
      if (i.topPick) console.log('  - Pick:', i.topPick, 'in', i.sector);
    });
  });
}
run().finally(() => prisma.$disconnect());

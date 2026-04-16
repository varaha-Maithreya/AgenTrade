const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const rows = await prisma.causalChain.findMany({
    select: { sectorImpacts: true }
  });
  let totalPicks = 0;
  rows.forEach(r => {
    const impacts = JSON.parse(r.sectorImpacts || '[]');
    impacts.forEach(i => {
      if (i.topPick) totalPicks++;
    });
  });
  console.log('Total Top Picks (Opportunities):', totalPicks);
}
run().finally(() => prisma.$disconnect());

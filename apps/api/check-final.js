const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const companies = await prisma.company.findMany({ select: { ticker: true, name: true } });
  console.log(`Companies: ${companies.length}`);
  companies.forEach(c => console.log(`  ${c.ticker} - ${c.name}`));
  const signals = await prisma.signal.findMany({ take: 5, orderBy: { createdAt: 'desc' }, select: { ticker: true, score: true, label: true } });
  console.log(`\nLatest signals:`);
  signals.forEach(s => console.log(`  ${s.ticker}: ${s.label} (score: ${s.score})`));
  await prisma.$disconnect();
}
run();

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const c = await prisma.company.findMany();
  console.log(c.map(x=>x.ticker));
  await prisma.$disconnect();
}
run();

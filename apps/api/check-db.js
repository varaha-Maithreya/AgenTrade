const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  console.log("Sectors:", await prisma.sector.count());
  console.log("Companies:", await prisma.company.count());
  console.log("Articles:", await prisma.article.count());
  await prisma.$disconnect();
}
run();

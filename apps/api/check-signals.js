const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  console.log("Articles:", await prisma.article.count());
  console.log("Signals:", await prisma.signal.count());
  console.log("Alerts:", await prisma.alert.count());
  await prisma.$disconnect();
}
run();

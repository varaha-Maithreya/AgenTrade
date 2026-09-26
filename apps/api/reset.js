const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  await prisma.article.updateMany({ data: { isProcessed: false } });
  console.log("Reset all articles to unprocessed.");
  await prisma.$disconnect();
}
run();

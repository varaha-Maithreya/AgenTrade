const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const articles = await prisma.article.findMany({ select: { isProcessed: true, processingError: true } });
  let processed = 0, unprocessed = 0, errors = 0;
  for(let a of articles) {
    if (a.isProcessed) processed++; else unprocessed++;
    if (a.processingError) errors++;
  }
  console.log(`Processed: ${processed}, Unprocessed: ${unprocessed}, Errors: ${errors}`);
  await prisma.$disconnect();
}
run();

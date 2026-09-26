const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const ac = await prisma.articleCompany.count();
  console.log("ArticleCompany count:", ac);
  const articles = await prisma.article.findMany({ where: { isProcessed: true }, take: 1 });
  console.log("Sample article:", articles[0]);
  await prisma.$disconnect();
}
run();

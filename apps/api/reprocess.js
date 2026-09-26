const { PrismaClient } = require('@prisma/client');
const { Queue } = require('bullmq');
const Redis = require('ioredis');

const prisma = new PrismaClient();
const connection = new Redis('redis://localhost:6379');
const articleQueue = new Queue('articles', { connection });

async function run() {
  await prisma.article.updateMany({ data: { isProcessed: false } });
  const articles = await prisma.article.findMany();
  for(let a of articles) {
    await articleQueue.add('process-article', { articleId: a.id });
  }
  console.log(`Enqueued ${articles.length} articles for processing!`);
  await prisma.$disconnect();
  process.exit(0);
}
run();

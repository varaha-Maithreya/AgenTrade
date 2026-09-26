const { Queue } = require('bullmq');
const Redis = require('ioredis');
const connection = new Redis('redis://localhost:6379');
const queue = new Queue('articles', { connection });
async function run() {
  console.log("Waiting jobs:", await queue.getWaitingCount());
  console.log("Active jobs:", await queue.getActiveCount());
  console.log("Delayed jobs:", await queue.getDelayedCount());
  console.log("Failed jobs:", await queue.getFailedCount());
  await connection.quit();
}
run();

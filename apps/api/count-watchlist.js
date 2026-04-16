const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function run() {
  const rows = await prisma.causalChain.findMany({
    select: { watchlistTickers: true }
  });
  let totalWatchlist = 0;
  rows.forEach(r => {
    const watchlist = JSON.parse(r.watchlistTickers || '[]');
    totalWatchlist += watchlist.length;
  });
  console.log('Total Watchlist Tickers (Opportunities):', totalWatchlist);
}
run().finally(() => prisma.$disconnect());

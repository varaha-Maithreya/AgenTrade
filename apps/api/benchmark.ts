import { PriceService } from './src/prices/price.service';

const mockPrisma = {
  company: {
    findUnique: async ({ where }) => {
      // Simulate DB delay
      await new Promise(resolve => setTimeout(resolve, 5));
      if (where.ticker === 'AAPL') return { id: 'uuid-1' };
      if (where.ticker === 'MSFT') return { id: 'uuid-2' };
      return null;
    }
  },
  sector: {
    upsert: async () => ({ id: 'sector-1' })
  }
} as any;

const mockConfig = {
  get: () => 'fake-key'
} as any;

async function run() {
  const service = new PriceService(mockPrisma, mockConfig);

  console.log('Warming up...');
  await service.ensureTickerExists('AAPL');

  console.log('Running benchmark...');
  const start = performance.now();
  for (let i = 0; i < 1000; i++) {
    await service.ensureTickerExists('AAPL');
  }
  const end = performance.now();
  console.log(`Time taken for 1000 calls: ${end - start} ms`);
}

run().catch(console.error);

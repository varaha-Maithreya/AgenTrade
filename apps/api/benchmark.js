class MockPrisma {
  constructor() {
    this.company = {
      findUnique: async ({ where }) => {
        // simulate a small db latency
        await new Promise(r => setTimeout(r, 1));
        return { id: 'uuid-for-' + where.ticker };
      }
    };
  }
}

class PriceServiceBaseline {
  constructor() {
    this.prisma = new MockPrisma();
  }

  async getCompanyId(ticker) {
    const c = await this.prisma.company.findUnique({
      where:  { ticker },
      select: { id: true },
    })
    return c?.id || ''
  }
}

class PriceServiceOptimized {
  constructor() {
    this.prisma = new MockPrisma();
    this.companyIdCache = new Map();
  }

  async getCompanyId(ticker) {
    if (this.companyIdCache.has(ticker)) {
      return this.companyIdCache.get(ticker);
    }
    const c = await this.prisma.company.findUnique({
      where:  { ticker },
      select: { id: true },
    })
    const id = c?.id || '';
    if (id) {
      this.companyIdCache.set(ticker, id);
    }
    return id;
  }
}

async function run() {
  const baseline = new PriceServiceBaseline();
  const start1 = performance.now();
  for (let i = 0; i < 1000; i++) {
    await baseline.getCompanyId('AAPL');
  }
  const end1 = performance.now();
  console.log(`Baseline time: ${end1 - start1} ms`);

  const optimized = new PriceServiceOptimized();
  const start2 = performance.now();
  for (let i = 0; i < 1000; i++) {
    await optimized.getCompanyId('AAPL');
  }
  const end2 = performance.now();
  console.log(`Optimized time: ${end2 - start2} ms`);
}

run();

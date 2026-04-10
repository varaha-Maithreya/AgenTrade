import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

beforeAll(async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://geothread:geothread_secret@localhost:5432/geothread_test'
  
  try {
    await prisma.$connect()
  } catch (error) {
    console.warn('Warning: Could not connect to test database. Some tests may fail.')
  }
})

afterAll(async () => {
  try {
    await prisma.$disconnect()
  } catch (error) {
    // Ignore disconnect errors
  }
})

jest.mock('../src/ingestion/sources/ollama/ollama.service', () => ({
  OllamaService: jest.fn().mockImplementation(() => ({
    generate: jest.fn().mockResolvedValue({ response: 'mocked response' }),
    isAvailable: jest.fn().mockResolvedValue(true),
  })),
}))

jest.mock('../src/ingestion/sources/fred/fred.service', () => ({
  FredService: jest.fn().mockImplementation(() => ({
    getSeries: jest.fn().mockResolvedValue({ data: [] }),
    isAvailable: jest.fn().mockResolvedValue(true),
  })),
}))

jest.mock('../src/ingestion/sources/finnhub/finnhub.service', () => ({
  FinnhubService: jest.fn().mockImplementation(() => ({
    getQuote: jest.fn().mockResolvedValue({}),
    getCandles: jest.fn().mockResolvedValue({ c: [], t: [] }),
    isAvailable: jest.fn().mockResolvedValue(true),
  })),
}))

global.beforeEach(async () => {
  // Clear test database before each test
  try {
    const tables = await prisma.$queryRaw<
      { tablename: string }[]
    >`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
    
    for (const { tablename } of tables) {
      if (tablename !== '_prisma_migrations') {
        await prisma.$executeRawUnsafe(`TRUNCATE TABLE "${tablename}" CASCADE`)
      }
    }
  } catch (error) {
    // Ignore truncation errors
  }
})

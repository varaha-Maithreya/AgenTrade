import { Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

const logger = new Logger('SectorsSeed')

// Sector definitions only — companies are populated dynamically by SectorSyncService via FMP.
// To add a new sector: add an entry here, redeploy, and SectorSyncService will populate its companies.
const SECTORS_SEED = [
  { name: 'Technology',              slug: 'technology',       description: 'Software, semiconductors, internet platforms, and hardware' },
  { name: 'Energy',                  slug: 'energy',           description: 'Oil, natural gas, and renewable energy producers' },
  { name: 'Healthcare',              slug: 'healthcare',       description: 'Pharmaceuticals, medical devices, and health insurance' },
  { name: 'Defense & Aerospace',     slug: 'defense',          description: 'Defense contractors, military technology, and aerospace' },
  { name: 'Food & Agriculture',      slug: 'food_agriculture', description: 'Food producers, agricultural companies, and fertilizer' },
  { name: 'Finance & Banking',       slug: 'finance',          description: 'Banks, insurance providers, and financial services' },
  { name: 'Shipping & Logistics',    slug: 'shipping',         description: 'Freight shipping, delivery services, and logistics' },
  { name: 'Manufacturing & Industrials', slug: 'manufacturing',description: 'Industrial machinery, manufacturing equipment, and materials' },
  { name: 'Water & Environment',     slug: 'water_environment',description: 'Water utilities, environmental services, and clean technology' },
  { name: 'Resources & Mining',      slug: 'resources',        description: 'Mining companies, metals producers, and raw materials' },
  { name: 'Consumer & Retail',       slug: 'consumer',         description: 'Retailers, consumer brands, restaurants, and e-commerce' },
]

export async function seedSectors(prisma: PrismaService): Promise<void> {
  const count = await prisma.sector.count()
  if (count > 0) {
    logger.log(`Sectors already seeded (${count} sectors) — skipping`)
    return
  }

  logger.log('Seeding sector records...')

  for (const sectorData of SECTORS_SEED) {
    await prisma.sector.create({ data: sectorData })
    logger.log(`  Seeded sector: ${sectorData.name}`)
  }

  logger.log('Done — 11 sectors seeded. Company lists will be populated by SectorSyncService via FMP.')
}

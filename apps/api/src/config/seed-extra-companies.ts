import { PrismaClient } from '@prisma/client'
import { Logger } from '@nestjs/common'

const prisma = new PrismaClient()
const logger = new Logger('SeedExtraCompanies')

const EXTRA_COMPANIES: Record<string, any[]> = {
  'technology': [
    { ticker: 'MU',   name: 'Micron Technology',  country: 'US', exchange: 'NASDAQ' },
    { ticker: 'SNAP', name: 'Snap Inc',            country: 'US', exchange: 'NYSE'   },
    { ticker: 'OUST', name: 'Ouster Inc',          country: 'US', exchange: 'NYSE'   },
    { ticker: 'AVGO', name: 'Broadcom Inc',           country: 'US', exchange: 'NASDAQ' },
    { ticker: 'CRM',  name: 'Salesforce Inc',          country: 'US', exchange: 'NYSE'   },
    { ticker: 'NOW',  name: 'ServiceNow Inc',           country: 'US', exchange: 'NYSE'   },
    { ticker: 'ADBE', name: 'Adobe Inc',               country: 'US', exchange: 'NASDAQ' },
    { ticker: 'QCOM', name: 'Qualcomm Inc',            country: 'US', exchange: 'NASDAQ' },
  ],
  'energy': [
    { ticker: 'PSX',  name: 'Phillips 66',             country: 'US', exchange: 'NYSE' },
    { ticker: 'VLO',  name: 'Valero Energy',           country: 'US', exchange: 'NYSE' },
    { ticker: 'MPC',  name: 'Marathon Petroleum',      country: 'US', exchange: 'NYSE' },
    { ticker: 'OXY',  name: 'Occidental Petroleum',    country: 'US', exchange: 'NYSE' },
    { ticker: 'HAL',  name: 'Halliburton Company',     country: 'US', exchange: 'NYSE' },
  ],
  'healthcare': [
    { ticker: 'AMGN', name: 'Amgen Inc',               country: 'US', exchange: 'NASDAQ' },
    { ticker: 'GILD', name: 'Gilead Sciences',         country: 'US', exchange: 'NASDAQ' },
    { ticker: 'CVS',  name: 'CVS Health Corporation',  country: 'US', exchange: 'NYSE'   },
    { ticker: 'CI',   name: 'Cigna Group',             country: 'US', exchange: 'NYSE'   },
    { ticker: 'HCA',  name: 'HCA Healthcare',          country: 'US', exchange: 'NYSE'   },
  ],
  'defense': [
    { ticker: 'JOBY', name: 'Joby Aviation Inc', country: 'US', exchange: 'NYSE' },
    { ticker: 'LHX',  name: 'L3Harris Technologies',   country: 'US', exchange: 'NYSE' },
    { ticker: 'LDOS', name: 'Leidos Holdings',         country: 'US', exchange: 'NYSE' },
    { ticker: 'CACI', name: 'CACI International',      country: 'US', exchange: 'NYSE' },
    { ticker: 'SAIC', name: 'Science Applications',    country: 'US', exchange: 'NYSE' },
    { ticker: 'PLTR', name: 'Palantir Technologies',   country: 'US', exchange: 'NYSE' },
  ],
  'food_agriculture': [
    { ticker: 'TSN',  name: 'Tyson Foods',             country: 'US', exchange: 'NYSE' },
    { ticker: 'HRL',  name: 'Hormel Foods',            country: 'US', exchange: 'NYSE' },
    { ticker: 'MKC',  name: 'McCormick & Company',     country: 'US', exchange: 'NYSE' },
    { ticker: 'INGR', name: 'Ingredion Inc',           country: 'US', exchange: 'NYSE' },
    { ticker: 'FMC',  name: 'FMC Corporation',         country: 'US', exchange: 'NYSE' },
  ],
  'finance': [
    { ticker: 'BLK',  name: 'BlackRock Inc',           country: 'US', exchange: 'NYSE'   },
    { ticker: 'SCHW', name: 'Charles Schwab',          country: 'US', exchange: 'NYSE'   },
    { ticker: 'PGR',  name: 'Progressive Corporation', country: 'US', exchange: 'NYSE'   },
    { ticker: 'MET',  name: 'MetLife Inc',             country: 'US', exchange: 'NYSE'   },
    { ticker: 'COF',  name: 'Capital One Financial',   country: 'US', exchange: 'NYSE'   },
  ],
  'shipping': [
    { ticker: 'MATX', name: 'Matson Inc',              country: 'US', exchange: 'NYSE'   },
    { ticker: 'KEX',  name: 'Kirby Corporation',       country: 'US', exchange: 'NYSE'   },
    { ticker: 'HUBG', name: 'Hub Group Inc',           country: 'US', exchange: 'NASDAQ' },
    { ticker: 'LSTR', name: 'Landstar System',         country: 'US', exchange: 'NASDAQ' },
    { ticker: 'ODFL', name: 'Old Dominion Freight',    country: 'US', exchange: 'NASDAQ' },
  ],
  'manufacturing': [
    { ticker: 'AME',  name: 'AMETEK Inc',              country: 'US', exchange: 'NYSE' },
    { ticker: 'FTV',  name: 'Fortive Corporation',     country: 'US', exchange: 'NYSE' },
    { ticker: 'IR',   name: 'Ingersoll Rand',          country: 'US', exchange: 'NYSE' },
    { ticker: 'ROP',  name: 'Roper Technologies',      country: 'US', exchange: 'NYSE' },
    { ticker: 'IEX',  name: 'IDEX Corporation',        country: 'US', exchange: 'NYSE' },
  ],
  'water_environment': [
    { ticker: 'ARIS', name: 'Aris Water Solutions',    country: 'US', exchange: 'NYSE'   },
    { ticker: 'CWCO', name: 'Consolidated Water',      country: 'US', exchange: 'NASDAQ' },
    { ticker: 'GFL',  name: 'GFL Environmental',       country: 'CA', exchange: 'NYSE'   },
    { ticker: 'HCCI', name: 'Heritage Crystal Clean',  country: 'US', exchange: 'NASDAQ' },
    { ticker: 'AQUA', name: 'Evoqua Water Technologies',country:'US', exchange: 'NYSE'   },
  ],
  'resources': [
    { ticker: 'MP', name: 'MP Materials Corp', country: 'US', exchange: 'NYSE' },
    { ticker: 'SCCO', name: 'Southern Copper',         country: 'US', exchange: 'NYSE' },
    { ticker: 'WPM',  name: 'Wheaton Precious Metals', country: 'CA', exchange: 'NYSE' },
    { ticker: 'AGI',  name: 'Alamos Gold',             country: 'CA', exchange: 'NYSE' },
    { ticker: 'HL',   name: 'Hecla Mining',            country: 'US', exchange: 'NYSE' },
    { ticker: 'CDE',  name: 'Coeur Mining',            country: 'US', exchange: 'NYSE' },
  ],
  'consumer': [
    { ticker: 'BBY', name: 'Best Buy Co Inc', country: 'US', exchange: 'NYSE' },
    { ticker: 'TJX',  name: 'TJX Companies',          country: 'US', exchange: 'NYSE'   },
    { ticker: 'LULU', name: 'Lululemon Athletica',     country: 'CA', exchange: 'NASDAQ' },
    { ticker: 'DG',   name: 'Dollar General',          country: 'US', exchange: 'NYSE'   },
    { ticker: 'YUM',  name: 'Yum! Brands',             country: 'US', exchange: 'NYSE'   },
    { ticker: 'EL',   name: 'Estee Lauder',            country: 'US', exchange: 'NYSE'   },
  ],
}

async function main() {
  logger.log('Adding extra companies to each sector...')
  let added = 0

  for (const [sectorSlug, companies] of Object.entries(EXTRA_COMPANIES)) {
    const sector = await prisma.sector.findUnique({
      where: { slug: sectorSlug },
    })

    if (!sector) {
      logger.warn(`Sector not found: ${sectorSlug}`)
      continue
    }

    for (const company of companies) {
      // Skip if ticker already exists
      const existing = await prisma.company.findUnique({
        where: { ticker: company.ticker },
      })
      if (existing) {
        logger.log(`  Skipping ${company.ticker} — already exists`)
        continue
      }

      await prisma.company.create({
        data: { ...company, sectorId: sector.id },
      })
      logger.log(`  Added ${company.ticker} to ${sector.name}`)
      added++
    }
  }

  const total = await prisma.company.count()
  logger.log(`Done — added ${added} companies. Total: ${total} companies`)
  await prisma.$disconnect()
}

main().catch(err => {
  logger.error(err)
  process.exit(1)
})

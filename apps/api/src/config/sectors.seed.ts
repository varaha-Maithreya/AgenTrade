import { Logger } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

const logger = new Logger('SectorsSeed')

const SECTORS_SEED = [
  {
    name: 'Technology', slug: 'technology',
    description: 'Software, semiconductors, internet platforms, and hardware',
    companies: [
      { ticker: 'AAPL', name: 'Apple Inc',              country: 'US', exchange: 'NASDAQ' },
      { ticker: 'MSFT', name: 'Microsoft Corporation',  country: 'US', exchange: 'NASDAQ' },
      { ticker: 'NVDA', name: 'Nvidia Corporation',     country: 'US', exchange: 'NASDAQ' },
      { ticker: 'GOOGL',name: 'Alphabet Inc',           country: 'US', exchange: 'NASDAQ' },
      { ticker: 'META', name: 'Meta Platforms Inc',     country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AMZN', name: 'Amazon.com Inc',         country: 'US', exchange: 'NASDAQ' },
      { ticker: 'TSLA', name: 'Tesla Inc',              country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AMD',  name: 'Advanced Micro Devices', country: 'US', exchange: 'NASDAQ' },
      { ticker: 'INTC', name: 'Intel Corporation',      country: 'US', exchange: 'NASDAQ' },
      { ticker: 'ORCL', name: 'Oracle Corporation',     country: 'US', exchange: 'NYSE'   },
    ],
  },
  {
    name: 'Energy', slug: 'energy',
    description: 'Oil, natural gas, and renewable energy producers',
    companies: [
      { ticker: 'XOM',  name: 'ExxonMobil Corporation', country: 'US', exchange: 'NYSE'   },
      { ticker: 'CVX',  name: 'Chevron Corporation',    country: 'US', exchange: 'NYSE'   },
      { ticker: 'BP',   name: 'BP plc',                 country: 'UK', exchange: 'NYSE'   },
      { ticker: 'SHEL', name: 'Shell plc',              country: 'UK', exchange: 'NYSE'   },
      { ticker: 'TTE',  name: 'TotalEnergies SE',       country: 'FR', exchange: 'NYSE'   },
      { ticker: 'SLB',  name: 'SLB',                    country: 'US', exchange: 'NYSE'   },
      { ticker: 'COP',  name: 'ConocoPhillips',         country: 'US', exchange: 'NYSE'   },
      { ticker: 'EOG',  name: 'EOG Resources',          country: 'US', exchange: 'NYSE'   },
      { ticker: 'NEE',  name: 'NextEra Energy',         country: 'US', exchange: 'NYSE'   },
      { ticker: 'ENPH', name: 'Enphase Energy',         country: 'US', exchange: 'NASDAQ' },
    ],
  },
  {
    name: 'Healthcare', slug: 'healthcare',
    description: 'Pharmaceuticals, medical devices, and health insurance',
    companies: [
      { ticker: 'JNJ',  name: 'Johnson & Johnson',       country: 'US', exchange: 'NYSE' },
      { ticker: 'PFE',  name: 'Pfizer Inc',              country: 'US', exchange: 'NYSE' },
      { ticker: 'UNH',  name: 'UnitedHealth Group',      country: 'US', exchange: 'NYSE' },
      { ticker: 'ABBV', name: 'AbbVie Inc',              country: 'US', exchange: 'NYSE' },
      { ticker: 'MRK',  name: 'Merck & Co',              country: 'US', exchange: 'NYSE' },
      { ticker: 'LLY',  name: 'Eli Lilly and Company',   country: 'US', exchange: 'NYSE' },
      { ticker: 'TMO',  name: 'Thermo Fisher Scientific', country: 'US', exchange: 'NYSE' },
      { ticker: 'ABT',  name: 'Abbott Laboratories',     country: 'US', exchange: 'NYSE' },
      { ticker: 'MDT',  name: 'Medtronic plc',           country: 'IE', exchange: 'NYSE' },
      { ticker: 'BMY',  name: 'Bristol-Myers Squibb',    country: 'US', exchange: 'NYSE' },
    ],
  },
  {
    name: 'Defense & Aerospace', slug: 'defense',
    description: 'Defense contractors, military technology, and aerospace',
    companies: [
      { ticker: 'LMT',  name: 'Lockheed Martin',         country: 'US', exchange: 'NYSE'   },
      { ticker: 'RTX',  name: 'RTX Corporation',         country: 'US', exchange: 'NYSE'   },
      { ticker: 'NOC',  name: 'Northrop Grumman',        country: 'US', exchange: 'NYSE'   },
      { ticker: 'BA',   name: 'Boeing Company',          country: 'US', exchange: 'NYSE'   },
      { ticker: 'GD',   name: 'General Dynamics',        country: 'US', exchange: 'NYSE'   },
      { ticker: 'HII',  name: 'Huntington Ingalls',      country: 'US', exchange: 'NYSE'   },
      { ticker: 'KTOS', name: 'Kratos Defense',          country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AXON', name: 'Axon Enterprise',         country: 'US', exchange: 'NASDAQ' },
      { ticker: 'HEI',  name: 'HEICO Corporation',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'TDG',  name: 'TransDigm Group',         country: 'US', exchange: 'NYSE'   },
    ],
  },
  {
    name: 'Food & Agriculture', slug: 'food_agriculture',
    description: 'Food producers, agricultural companies, and fertilizer',
    companies: [
      { ticker: 'ADM', name: 'Archer-Daniels-Midland',  country: 'US', exchange: 'NYSE' },
      { ticker: 'BG',  name: 'Bunge Global SA',         country: 'US', exchange: 'NYSE' },
      { ticker: 'DE',  name: 'Deere & Company',         country: 'US', exchange: 'NYSE' },
      { ticker: 'NTR', name: 'Nutrien Ltd',             country: 'CA', exchange: 'NYSE' },
      { ticker: 'MOS', name: 'The Mosaic Company',      country: 'US', exchange: 'NYSE' },
      { ticker: 'CAG', name: 'Conagra Brands',          country: 'US', exchange: 'NYSE' },
      { ticker: 'GIS', name: 'General Mills',           country: 'US', exchange: 'NYSE' },
      { ticker: 'K',   name: 'Kellanova',               country: 'US', exchange: 'NYSE' },
      { ticker: 'CPB', name: 'Campbell Soup Company',   country: 'US', exchange: 'NYSE' },
      { ticker: 'SJM', name: 'J.M. Smucker Company',   country: 'US', exchange: 'NYSE' },
    ],
  },
  {
    name: 'Finance & Banking', slug: 'finance',
    description: 'Banks, insurance providers, and financial services',
    companies: [
      { ticker: 'JPM',   name: 'JPMorgan Chase',        country: 'US', exchange: 'NYSE' },
      { ticker: 'BAC',   name: 'Bank of America',       country: 'US', exchange: 'NYSE' },
      { ticker: 'GS',    name: 'Goldman Sachs',         country: 'US', exchange: 'NYSE' },
      { ticker: 'MS',    name: 'Morgan Stanley',        country: 'US', exchange: 'NYSE' },
      { ticker: 'V',     name: 'Visa Inc',              country: 'US', exchange: 'NYSE' },
      { ticker: 'MA',    name: 'Mastercard Inc',        country: 'US', exchange: 'NYSE' },
      { ticker: 'C',     name: 'Citigroup Inc',         country: 'US', exchange: 'NYSE' },
      { ticker: 'WFC',   name: 'Wells Fargo',           country: 'US', exchange: 'NYSE' },
      { ticker: 'AXP',   name: 'American Express',      country: 'US', exchange: 'NYSE' },
      { ticker: 'BRK-B', name: 'Berkshire Hathaway B',  country: 'US', exchange: 'NYSE' },
    ],
  },
  {
    name: 'Shipping & Logistics', slug: 'shipping',
    description: 'Freight shipping, delivery services, and logistics',
    companies: [
      { ticker: 'ZIM',  name: 'ZIM Integrated Shipping', country: 'IL', exchange: 'NYSE'   },
      { ticker: 'UPS',  name: 'United Parcel Service',   country: 'US', exchange: 'NYSE'   },
      { ticker: 'FDX',  name: 'FedEx Corporation',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'SBLK', name: 'Star Bulk Carriers',      country: 'GR', exchange: 'NASDAQ' },
      { ticker: 'DAC',  name: 'Danaos Corporation',      country: 'GR', exchange: 'NYSE'   },
      { ticker: 'CHRW', name: 'C.H. Robinson',           country: 'US', exchange: 'NASDAQ' },
      { ticker: 'EXPD', name: 'Expeditors International',country: 'US', exchange: 'NASDAQ' },
      { ticker: 'XPO',  name: 'XPO Inc',                 country: 'US', exchange: 'NYSE'   },
      { ticker: 'JBHT', name: 'J.B. Hunt Transport',     country: 'US', exchange: 'NASDAQ' },
      { ticker: 'GXO',  name: 'GXO Logistics',           country: 'US', exchange: 'NYSE'   },
    ],
  },
  {
    name: 'Manufacturing & Industrials', slug: 'manufacturing',
    description: 'Industrial machinery, manufacturing equipment, and materials',
    companies: [
      { ticker: 'GE',  name: 'GE Aerospace',            country: 'US', exchange: 'NYSE'   },
      { ticker: 'HON', name: 'Honeywell International', country: 'US', exchange: 'NASDAQ' },
      { ticker: 'CAT', name: 'Caterpillar Inc',         country: 'US', exchange: 'NYSE'   },
      { ticker: 'MMM', name: '3M Company',              country: 'US', exchange: 'NYSE'   },
      { ticker: 'EMR', name: 'Emerson Electric',        country: 'US', exchange: 'NYSE'   },
      { ticker: 'ROK', name: 'Rockwell Automation',     country: 'US', exchange: 'NYSE'   },
      { ticker: 'PH',  name: 'Parker Hannifin',         country: 'US', exchange: 'NYSE'   },
      { ticker: 'ITW', name: 'Illinois Tool Works',     country: 'US', exchange: 'NYSE'   },
      { ticker: 'ETN', name: 'Eaton Corporation',       country: 'IE', exchange: 'NYSE'   },
      { ticker: 'DOV', name: 'Dover Corporation',       country: 'US', exchange: 'NYSE'   },
    ],
  },
  {
    name: 'Water & Environment', slug: 'water_environment',
    description: 'Water utilities, environmental services, and clean technology',
    companies: [
      { ticker: 'AWK',   name: 'American Water Works',  country: 'US', exchange: 'NYSE'   },
      { ticker: 'ECL',   name: 'Ecolab Inc',            country: 'US', exchange: 'NYSE'   },
      { ticker: 'XYL',   name: 'Xylem Inc',             country: 'US', exchange: 'NYSE'   },
      { ticker: 'PNR',   name: 'Pentair plc',           country: 'IE', exchange: 'NYSE'   },
      { ticker: 'WTRG',  name: 'Essential Utilities',   country: 'US', exchange: 'NYSE'   },
      { ticker: 'MSEX',  name: 'Middlesex Water',       country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AWR',   name: 'American States Water', country: 'US', exchange: 'NYSE'   },
      { ticker: 'SJW',   name: 'SJW Group',             country: 'US', exchange: 'NYSE'   },
      { ticker: 'YORW',  name: 'York Water Company',    country: 'US', exchange: 'NASDAQ' },
      { ticker: 'ARTNA', name: 'Artesian Resources',    country: 'US', exchange: 'NASDAQ' },
    ],
  },
  {
    name: 'Resources & Mining', slug: 'resources',
    description: 'Mining companies, metals producers, and raw materials',
    companies: [
      { ticker: 'BHP',  name: 'BHP Group',              country: 'AU', exchange: 'NYSE'   },
      { ticker: 'RIO',  name: 'Rio Tinto',              country: 'AU', exchange: 'NYSE'   },
      { ticker: 'VALE', name: 'Vale SA',                country: 'BR', exchange: 'NYSE'   },
      { ticker: 'FCX',  name: 'Freeport-McMoRan',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'NEM',  name: 'Newmont Corporation',    country: 'US', exchange: 'NYSE'   },
      { ticker: 'GOLD', name: 'Barrick Gold',           country: 'CA', exchange: 'NYSE'   },
      { ticker: 'AA',   name: 'Alcoa Corporation',      country: 'US', exchange: 'NYSE'   },
      { ticker: 'CLF',  name: 'Cleveland-Cliffs',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'MP',   name: 'MP Materials',           country: 'US', exchange: 'NYSE'   },
      { ticker: 'ALB',  name: 'Albemarle Corporation',  country: 'US', exchange: 'NYSE'   },
    ],
  },
  {
    name: 'Consumer & Retail', slug: 'consumer',
    description: 'Retailers, consumer brands, restaurants, and e-commerce',
    companies: [
      { ticker: 'WMT',  name: 'Walmart Inc',            country: 'US', exchange: 'NYSE'   },
      { ticker: 'COST', name: 'Costco Wholesale',       country: 'US', exchange: 'NASDAQ' },
      { ticker: 'TGT',  name: 'Target Corporation',     country: 'US', exchange: 'NYSE'   },
      { ticker: 'HD',   name: 'Home Depot',             country: 'US', exchange: 'NYSE'   },
      { ticker: 'NKE',  name: 'Nike Inc',               country: 'US', exchange: 'NYSE'   },
      { ticker: 'SBUX', name: 'Starbucks Corporation',  country: 'US', exchange: 'NASDAQ' },
      { ticker: 'MCD',  name: "McDonald's Corporation", country: 'US', exchange: 'NYSE'   },
      { ticker: 'PG',   name: 'Procter & Gamble',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'KO',   name: 'Coca-Cola Company',      country: 'US', exchange: 'NYSE'   },
      { ticker: 'PEP',  name: 'PepsiCo Inc',            country: 'US', exchange: 'NYSE'   },
    ],
  },
]

export async function seedSectors(prisma: PrismaService): Promise<void> {
  const count = await prisma.sector.count()
  if (count > 0) {
    logger.log(`Sectors already seeded (${count} sectors) — skipping`)
    return
  }

  logger.log('Seeding sectors and companies...')

  for (const sectorData of SECTORS_SEED) {
    const { companies, ...sectorInfo } = sectorData
    const sector = await prisma.sector.create({ data: sectorInfo })
    for (const company of companies) {
      await prisma.company.create({
        data: { ...company, sectorId: sector.id },
      })
    }
    logger.log(`  Seeded: ${sector.name} (${companies.length} companies)`)
  }

  const total = await prisma.company.count()
  logger.log(`Done — ${total} companies seeded across 11 sectors`)
}

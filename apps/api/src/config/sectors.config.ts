// sectors.config.ts
//
// This file is the master list of every company AgenTrade monitors.
// It is the single source of truth — every other part of the system
// imports from here to know which sectors and companies exist.
//
// SECTOR = a group of companies that do similar things
// TICKER = the short stock symbol used on exchanges (e.g. NVDA = Nvidia)

export interface SectorCompany {
  ticker: string      // stock symbol e.g. "NVDA"
  name: string        // full company name e.g. "Nvidia Corporation"
  country: string     // where the company is headquartered
  exchange: string    // which stock exchange it trades on
}

export interface SectorConfig {
  id: string          // unique identifier used in code e.g. "technology"
  name: string        // display name e.g. "Technology"
  description: string // plain English explanation of what this sector covers
  companies: SectorCompany[]
}

// ─────────────────────────────────────────────────────────────
// THE COMPLETE LIST — 11 sectors, 110 companies
// ─────────────────────────────────────────────────────────────

export const SECTORS: SectorConfig[] = [

  // ── 1. TECHNOLOGY ─────────────────────────────────────────
  // Companies that make software, hardware, chips, and internet services.
  // Affected by: interest rate changes (high rates hurt growth stocks),
  // AI trends, antitrust regulation, semiconductor supply.
  {
    id: 'technology',
    name: 'Technology',
    description: 'Software, semiconductors, internet platforms, and hardware companies',
    companies: [
      { ticker: 'AAPL',  name: 'Apple Inc',              country: 'US', exchange: 'NASDAQ' },
      { ticker: 'MSFT',  name: 'Microsoft Corporation',  country: 'US', exchange: 'NASDAQ' },
      { ticker: 'NVDA',  name: 'Nvidia Corporation',     country: 'US', exchange: 'NASDAQ' },
      { ticker: 'GOOGL', name: 'Alphabet Inc',           country: 'US', exchange: 'NASDAQ' },
      { ticker: 'META',  name: 'Meta Platforms Inc',     country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AMZN',  name: 'Amazon.com Inc',         country: 'US', exchange: 'NASDAQ' },
      { ticker: 'TSLA',  name: 'Tesla Inc',              country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AMD',   name: 'Advanced Micro Devices', country: 'US', exchange: 'NASDAQ' },
      { ticker: 'INTC',  name: 'Intel Corporation',      country: 'US', exchange: 'NASDAQ' },
      { ticker: 'ORCL',  name: 'Oracle Corporation',     country: 'US', exchange: 'NYSE'   },
    ],
  },

  // ── 2. ENERGY ─────────────────────────────────────────────
  // Oil, gas, and renewable energy companies.
  // Affected by: geopolitical conflict, OPEC decisions,
  // oil price, climate policy, Middle East tensions.
  {
    id: 'energy',
    name: 'Energy',
    description: 'Oil, natural gas, and renewable energy producers and services',
    companies: [
      { ticker: 'XOM',  name: 'ExxonMobil Corporation',  country: 'US',  exchange: 'NYSE'   },
      { ticker: 'CVX',  name: 'Chevron Corporation',     country: 'US',  exchange: 'NYSE'   },
      { ticker: 'BP',   name: 'BP plc',                  country: 'UK',  exchange: 'NYSE'   },
      { ticker: 'SHEL', name: 'Shell plc',               country: 'UK',  exchange: 'NYSE'   },
      { ticker: 'TTE',  name: 'TotalEnergies SE',        country: 'FR',  exchange: 'NYSE'   },
      { ticker: 'SLB',  name: 'SLB (Schlumberger)',      country: 'US',  exchange: 'NYSE'   },
      { ticker: 'COP',  name: 'ConocoPhillips',          country: 'US',  exchange: 'NYSE'   },
      { ticker: 'EOG',  name: 'EOG Resources',           country: 'US',  exchange: 'NYSE'   },
      { ticker: 'NEE',  name: 'NextEra Energy',          country: 'US',  exchange: 'NYSE'   },
      { ticker: 'ENPH', name: 'Enphase Energy',          country: 'US',  exchange: 'NASDAQ' },
    ],
  },

  // ── 3. HEALTHCARE ─────────────────────────────────────────
  // Pharmaceutical companies, hospitals, medical device makers.
  // Affected by: FDA approvals/rejections, drug pricing policy,
  // pandemics, clinical trial results.
  {
    id: 'healthcare',
    name: 'Healthcare',
    description: 'Pharmaceuticals, medical devices, health insurance, and biotech',
    companies: [
      { ticker: 'JNJ',  name: 'Johnson & Johnson',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'PFE',  name: 'Pfizer Inc',              country: 'US', exchange: 'NYSE'   },
      { ticker: 'UNH',  name: 'UnitedHealth Group',      country: 'US', exchange: 'NYSE'   },
      { ticker: 'ABBV', name: 'AbbVie Inc',              country: 'US', exchange: 'NYSE'   },
      { ticker: 'MRK',  name: 'Merck & Co',              country: 'US', exchange: 'NYSE'   },
      { ticker: 'LLY',  name: 'Eli Lilly and Company',  country: 'US', exchange: 'NYSE'   },
      { ticker: 'TMO',  name: 'Thermo Fisher Scientific',country: 'US', exchange: 'NYSE'   },
      { ticker: 'ABT',  name: 'Abbott Laboratories',    country: 'US', exchange: 'NYSE'   },
      { ticker: 'MDT',  name: 'Medtronic plc',          country: 'IE', exchange: 'NYSE'   },
      { ticker: 'BMY',  name: 'Bristol-Myers Squibb',   country: 'US', exchange: 'NYSE'   },
    ],
  },

  // ── 4. DEFENSE ────────────────────────────────────────────
  // Companies that make weapons, military aircraft, satellites,
  // and defense technology.
  // Affected by: wars, NATO budget decisions, government contracts,
  // geopolitical tensions.
  {
    id: 'defense',
    name: 'Defense & Aerospace',
    description: 'Defense contractors, military technology, and aerospace manufacturers',
    companies: [
      { ticker: 'LMT',  name: 'Lockheed Martin',        country: 'US', exchange: 'NYSE' },
      { ticker: 'RTX',  name: 'RTX Corporation',        country: 'US', exchange: 'NYSE' },
      { ticker: 'NOC',  name: 'Northrop Grumman',       country: 'US', exchange: 'NYSE' },
      { ticker: 'BA',   name: 'Boeing Company',         country: 'US', exchange: 'NYSE' },
      { ticker: 'GD',   name: 'General Dynamics',       country: 'US', exchange: 'NYSE' },
      { ticker: 'HII',  name: 'Huntington Ingalls',     country: 'US', exchange: 'NYSE' },
      { ticker: 'KTOS', name: 'Kratos Defense',         country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AXON', name: 'Axon Enterprise',        country: 'US', exchange: 'NASDAQ' },
      { ticker: 'HEI',  name: 'HEICO Corporation',      country: 'US', exchange: 'NYSE' },
      { ticker: 'TDG',  name: 'TransDigm Group',        country: 'US', exchange: 'NYSE' },
    ],
  },

  // ── 5. FOOD & AGRICULTURE ─────────────────────────────────
  // Companies that grow, process, and distribute food.
  // Affected by: weather events, shipping disruptions,
  // fertilizer prices, food inflation, supply chain shocks.
  {
    id: 'food_agriculture',
    name: 'Food & Agriculture',
    description: 'Food producers, agricultural companies, and fertilizer manufacturers',
    companies: [
      { ticker: 'ADM', name: 'Archer-Daniels-Midland', country: 'US', exchange: 'NYSE' },
      { ticker: 'BG',  name: 'Bunge Global SA',        country: 'US', exchange: 'NYSE' },
      { ticker: 'DE',  name: 'Deere & Company',        country: 'US', exchange: 'NYSE' },
      { ticker: 'NTR', name: 'Nutrien Ltd',            country: 'CA', exchange: 'NYSE' },
      { ticker: 'MOS', name: 'The Mosaic Company',     country: 'US', exchange: 'NYSE' },
      { ticker: 'CAG', name: 'Conagra Brands',         country: 'US', exchange: 'NYSE' },
      { ticker: 'GIS', name: 'General Mills',          country: 'US', exchange: 'NYSE' },
      { ticker: 'K',   name: 'Kellanova',              country: 'US', exchange: 'NYSE' },
      { ticker: 'CPB', name: 'Campbell Soup Company',  country: 'US', exchange: 'NYSE' },
      { ticker: 'SJM', name: 'J.M. Smucker Company',  country: 'US', exchange: 'NYSE' },
    ],
  },

  // ── 6. FINANCE ────────────────────────────────────────────
  // Banks, insurance companies, and payment networks.
  // Affected by: interest rate decisions, recessions,
  // banking regulation, credit crises.
  {
    id: 'finance',
    name: 'Finance & Banking',
    description: 'Banks, insurance providers, and financial services companies',
    companies: [
      { ticker: 'JPM',   name: 'JPMorgan Chase',         country: 'US', exchange: 'NYSE' },
      { ticker: 'BAC',   name: 'Bank of America',        country: 'US', exchange: 'NYSE' },
      { ticker: 'GS',    name: 'Goldman Sachs',          country: 'US', exchange: 'NYSE' },
      { ticker: 'MS',    name: 'Morgan Stanley',         country: 'US', exchange: 'NYSE' },
      { ticker: 'V',     name: 'Visa Inc',               country: 'US', exchange: 'NYSE' },
      { ticker: 'MA',    name: 'Mastercard Inc',         country: 'US', exchange: 'NYSE' },
      { ticker: 'C',     name: 'Citigroup Inc',          country: 'US', exchange: 'NYSE' },
      { ticker: 'WFC',   name: 'Wells Fargo',            country: 'US', exchange: 'NYSE' },
      { ticker: 'AXP',   name: 'American Express',       country: 'US', exchange: 'NYSE' },
      { ticker: 'BRK-B', name: 'Berkshire Hathaway B',  country: 'US', exchange: 'NYSE' },
    ],
  },

  // ── 7. SHIPPING & LOGISTICS ───────────────────────────────
  // Companies that move goods around the world by sea, air, and road.
  // Affected by: geopolitical conflicts, fuel prices,
  // trade wars, port strikes, Red Sea / Suez disruptions.
  {
    id: 'shipping',
    name: 'Shipping & Logistics',
    description: 'Freight shipping, delivery services, and supply chain logistics',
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

  // ── 8. MANUFACTURING & INDUSTRIALS ────────────────────────
  // Companies that make physical products — engines, machinery,
  // electrical equipment, industrial components.
  // Affected by: supply chain disruptions, trade tariffs,
  // manufacturing demand, energy costs.
  {
    id: 'manufacturing',
    name: 'Manufacturing & Industrials',
    description: 'Industrial machinery, manufacturing equipment, and engineered products',
    companies: [
      { ticker: 'GE',  name: 'GE Aerospace',            country: 'US', exchange: 'NYSE' },
      { ticker: 'HON', name: 'Honeywell International', country: 'US', exchange: 'NASDAQ' },
      { ticker: 'CAT', name: 'Caterpillar Inc',         country: 'US', exchange: 'NYSE' },
      { ticker: 'MMM', name: '3M Company',              country: 'US', exchange: 'NYSE' },
      { ticker: 'EMR', name: 'Emerson Electric',        country: 'US', exchange: 'NYSE' },
      { ticker: 'ROK', name: 'Rockwell Automation',     country: 'US', exchange: 'NYSE' },
      { ticker: 'PH',  name: 'Parker Hannifin',         country: 'US', exchange: 'NYSE' },
      { ticker: 'ITW', name: 'Illinois Tool Works',     country: 'US', exchange: 'NYSE' },
      { ticker: 'ETN', name: 'Eaton Corporation',       country: 'IE', exchange: 'NYSE' },
      { ticker: 'DOV', name: 'Dover Corporation',       country: 'US', exchange: 'NYSE' },
    ],
  },

  // ── 9. WATER & ENVIRONMENT ────────────────────────────────
  // Water utilities, waste management, and clean technology.
  // Affected by: drought, climate change, environmental regulation,
  // infrastructure spending.
  {
    id: 'water_environment',
    name: 'Water & Environment',
    description: 'Water utilities, environmental services, and clean technology',
    companies: [
      { ticker: 'AWK',   name: 'American Water Works',   country: 'US', exchange: 'NYSE'   },
      { ticker: 'ECL',   name: 'Ecolab Inc',             country: 'US', exchange: 'NYSE'   },
      { ticker: 'XYL',   name: 'Xylem Inc',              country: 'US', exchange: 'NYSE'   },
      { ticker: 'PNR',   name: 'Pentair plc',            country: 'IE', exchange: 'NYSE'   },
      { ticker: 'WTRG',  name: 'Essential Utilities',    country: 'US', exchange: 'NYSE'   },
      { ticker: 'MSEX',  name: 'Middlesex Water',        country: 'US', exchange: 'NASDAQ' },
      { ticker: 'AWR',   name: 'American States Water',  country: 'US', exchange: 'NYSE'   },
      { ticker: 'SJW',   name: 'SJW Group',              country: 'US', exchange: 'NYSE'   },
      { ticker: 'YORW',  name: 'York Water Company',     country: 'US', exchange: 'NASDAQ' },
      { ticker: 'ARTNA', name: 'Artesian Resources',     country: 'US', exchange: 'NASDAQ' },
    ],
  },

  // ── 10. RESOURCES & MINING ────────────────────────────────
  // Companies that extract metals, minerals, and raw materials.
  // Affected by: China demand, electric vehicle growth,
  // commodity prices, supply shocks.
  {
    id: 'resources',
    name: 'Resources & Mining',
    description: 'Mining companies, metals producers, and raw materials extraction',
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

  // ── 11. CONSUMER & RETAIL ─────────────────────────────────
  // Shops, supermarkets, restaurants, and consumer brands.
  // Affected by: consumer spending, inflation, import costs,
  // shipping disruptions affecting product availability.
  {
    id: 'consumer',
    name: 'Consumer & Retail',
    description: 'Retailers, consumer brands, restaurants, and e-commerce',
    companies: [
      { ticker: 'WMT',  name: 'Walmart Inc',            country: 'US', exchange: 'NYSE'   },
      { ticker: 'COST', name: 'Costco Wholesale',       country: 'US', exchange: 'NASDAQ' },
      { ticker: 'TGT',  name: 'Target Corporation',     country: 'US', exchange: 'NYSE'   },
      { ticker: 'HD',   name: 'Home Depot',             country: 'US', exchange: 'NYSE'   },
      { ticker: 'NKE',  name: 'Nike Inc',               country: 'US', exchange: 'NYSE'   },
      { ticker: 'SBUX', name: 'Starbucks Corporation',  country: 'US', exchange: 'NYSE'   },
      { ticker: 'MCD',  name: "McDonald's Corporation", country: 'US', exchange: 'NYSE'   },
      { ticker: 'PG',   name: 'Procter & Gamble',       country: 'US', exchange: 'NYSE'   },
      { ticker: 'KO',   name: 'Coca-Cola Company',      country: 'US', exchange: 'NYSE'   },
      { ticker: 'PEP',  name: 'PepsiCo Inc',            country: 'US', exchange: 'NYSE'   },
    ],
  },

]

// ─────────────────────────────────────────────────────────────
// HELPER FUNCTIONS
// These let other parts of the code easily look up companies
// without looping through the full list every time.
// ─────────────────────────────────────────────────────────────

// Get every ticker symbol as a flat array
// Used by the ingestion service to build news search queries
// Example result: ['AAPL', 'MSFT', 'NVDA', 'GOOGL', ...]
export const ALL_TICKERS: string[] = SECTORS.flatMap(
  sector => sector.companies.map(c => c.ticker)
)

// Get every company as a flat array with their sector attached
// Used when we need to look up a company's sector from its ticker
export const ALL_COMPANIES = SECTORS.flatMap(sector =>
  sector.companies.map(company => ({
    ...company,
    sectorId: sector.id,
    sectorName: sector.name,
  }))
)

// Build a lookup map: ticker → company details
// Example: TICKER_MAP['NVDA'] = { ticker: 'NVDA', name: 'Nvidia', ... }
// Used by the NLP service to validate tickers quickly
export const TICKER_MAP = new Map(
  ALL_COMPANIES.map(company => [company.ticker, company])
)

// Build a lookup map: sector id → sector config
// Example: SECTOR_MAP['technology'] = { id: 'technology', name: 'Technology', ... }
export const SECTOR_MAP = new Map(
  SECTORS.map(sector => [sector.id, sector])
)

// Total count — useful for logging and validation
export const TOTAL_COMPANIES = ALL_TICKERS.length
// Should be exactly 110
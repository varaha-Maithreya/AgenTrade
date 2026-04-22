// sectors.config.ts
//
// Sector metadata for AgenTrade. Company lists are populated dynamically
// by SectorSyncService via the FMP company screener API (not hardcoded here).
//
// To add a new sector: add an entry to SECTORS below, add a matching entry
// to SECTOR_FMP_QUERIES in sector-sync.service.ts, then redeploy.

export interface SectorConfig {
  id: string          // unique slug used in code e.g. "technology"
  name: string        // display name e.g. "Technology"
  description: string // plain English explanation of what this sector covers
}

// ─────────────────────────────────────────────────────────────
// 11 sector definitions — company membership is managed by FMP sync
// ─────────────────────────────────────────────────────────────

export const SECTORS: SectorConfig[] = [
  { id: 'technology',       name: 'Technology',               description: 'Software, semiconductors, internet platforms, and hardware companies' },
  { id: 'energy',           name: 'Energy',                   description: 'Oil, natural gas, and renewable energy producers and services' },
  { id: 'healthcare',       name: 'Healthcare',               description: 'Pharmaceuticals, medical devices, health insurance, and biotech' },
  { id: 'defense',          name: 'Defense & Aerospace',      description: 'Defense contractors, military technology, and aerospace manufacturers' },
  { id: 'food_agriculture', name: 'Food & Agriculture',       description: 'Food producers, agricultural companies, and fertilizer manufacturers' },
  { id: 'finance',          name: 'Finance & Banking',        description: 'Banks, insurance providers, and financial services companies' },
  { id: 'shipping',         name: 'Shipping & Logistics',     description: 'Freight shipping, delivery services, and supply chain logistics' },
  { id: 'manufacturing',    name: 'Manufacturing & Industrials', description: 'Industrial machinery, manufacturing equipment, and engineered products' },
  { id: 'water_environment',name: 'Water & Environment',      description: 'Water utilities, environmental services, and clean technology' },
  { id: 'resources',        name: 'Resources & Mining',       description: 'Mining companies, metals producers, and raw materials extraction' },
  { id: 'consumer',         name: 'Consumer & Retail',        description: 'Retailers, consumer brands, restaurants, and e-commerce' },
]

// Build a lookup map: sector id → sector config
export const SECTOR_MAP = new Map(
  SECTORS.map(sector => [sector.id, sector])
)


/**
 * Data Source Manager — type definitions
 *
 * AgenTrade supports multiple market data providers.
 * This module routes requests to the best available source.
 */

export enum DataSourceId {
  FMP = 'fmp',              // Financial Modeling Prep (primary)
  WEBULL = 'webull',        // Webull OpenAPI (real-time + account)
  POLYGON = 'polygon',      // Polygon.io
  FINNHUB = 'finnhub',      // Finnhub
  ALPHAVANTAGE = 'av',      // Alpha Vantage
  FRED = 'fred',            // Federal Reserve (macro)
  INTERNAL = 'internal',    // AgenTrade database cache
}

export interface DataSourceConfig {
  id: DataSourceId
  name: string
  available: boolean
  priority: number          // Lower = higher priority
  capabilities: DataSourceCapability[]
}

export type DataSourceCapability =
  | 'quotes'
  | 'bars'
  | 'fundamentals'
  | 'news'
  | 'options'
  | 'portfolio'
  | 'orders'
  | 'account'
  | 'crypto'
  | 'futures'
  | 'macro'

export interface DataSourceStatus {
  sources: {
    id: string
    name: string
    available: boolean
    priority: number
    capabilities: string[]
  }[]
  primaryQuoteSource: string
  primaryBarSource: string
  hasAccountAccess: boolean
}

import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { DataSourceId, DataSourceCapability, DataSourceConfig, DataSourceStatus } from './data-source.types'

/**
 * DataSourceManager
 *
 * Central registry that knows which external data sources are configured
 * and healthy. Other services consult this to pick the best source.
 *
 * Priority order per capability:
 *  quotes: WEBULL > FMP > FINNHUB > POLYGON > INTERNAL
 *  bars:   WEBULL > FMP > POLYGON > ALPHAVANTAGE > INTERNAL
 *  account/portfolio/orders: WEBULL only
 *  news:   INTERNAL (NLP processed) > FMP
 *  macro:  FRED > INTERNAL
 *  fundamentals: FMP > INTERNAL
 */
@Injectable()
export class DataSourceManager {
  private readonly logger = new Logger(DataSourceManager.name)
  private readonly sources: Map<DataSourceId, DataSourceConfig>

  constructor(private readonly config: ConfigService) {
    this.sources = this.buildSourceRegistry()
    this.logStatus()
  }

  private buildSourceRegistry(): Map<DataSourceId, DataSourceConfig> {
    const map = new Map<DataSourceId, DataSourceConfig>()

    const has = (key: string) => !!this.config.get<string>(key)

    map.set(DataSourceId.WEBULL, {
      id: DataSourceId.WEBULL,
      name: 'Webull OpenAPI',
      available: has('WEBULL_APP_KEY') && has('WEBULL_APP_SECRET'),
      priority: 1,
      capabilities: ['quotes', 'bars', 'portfolio', 'orders', 'account', 'crypto', 'futures'],
    })

    map.set(DataSourceId.FMP, {
      id: DataSourceId.FMP,
      name: 'Financial Modeling Prep',
      available: has('FMP_KEY'),
      priority: 2,
      capabilities: ['quotes', 'bars', 'fundamentals', 'news'],
    })

    map.set(DataSourceId.POLYGON, {
      id: DataSourceId.POLYGON,
      name: 'Polygon.io',
      available: has('POLYGON_KEY'),
      priority: 3,
      capabilities: ['quotes', 'bars', 'options'],
    })

    map.set(DataSourceId.FINNHUB, {
      id: DataSourceId.FINNHUB,
      name: 'Finnhub',
      available: has('FINNHUB_KEY'),
      priority: 4,
      capabilities: ['quotes', 'fundamentals', 'news'],
    })

    map.set(DataSourceId.ALPHAVANTAGE, {
      id: DataSourceId.ALPHAVANTAGE,
      name: 'Alpha Vantage',
      available: has('ALPHAVANTAGE_KEY'),
      priority: 5,
      capabilities: ['quotes', 'bars', 'fundamentals'],
    })

    map.set(DataSourceId.FRED, {
      id: DataSourceId.FRED,
      name: 'Federal Reserve (FRED)',
      available: has('FRED_API_KEY') || true, // FRED has a free tier without key
      priority: 1,
      capabilities: ['macro'],
    })

    map.set(DataSourceId.INTERNAL, {
      id: DataSourceId.INTERNAL,
      name: 'AgenTrade Database Cache',
      available: true,
      priority: 99,
      capabilities: ['quotes', 'bars', 'fundamentals', 'news', 'macro'],
    })

    return map
  }

  /** Get the best available source for a capability */
  getBestSource(capability: DataSourceCapability): DataSourceId {
    const candidates = Array.from(this.sources.values())
      .filter(s => s.available && s.capabilities.includes(capability))
      .sort((a, b) => a.priority - b.priority)

    return candidates[0]?.id ?? DataSourceId.INTERNAL
  }

  /** Get all available sources for a capability, sorted by priority */
  getSourcesForCapability(capability: DataSourceCapability): DataSourceId[] {
    return Array.from(this.sources.values())
      .filter(s => s.available && s.capabilities.includes(capability))
      .sort((a, b) => a.priority - b.priority)
      .map(s => s.id)
  }

  isAvailable(sourceId: DataSourceId): boolean {
    return this.sources.get(sourceId)?.available ?? false
  }

  getStatus(): DataSourceStatus {
    const allSources = Array.from(this.sources.values())
    return {
      sources: allSources.map(s => ({
        id: s.id,
        name: s.name,
        available: s.available,
        priority: s.priority,
        capabilities: s.capabilities,
      })),
      primaryQuoteSource: this.getBestSource('quotes'),
      primaryBarSource: this.getBestSource('bars'),
      hasAccountAccess: this.isAvailable(DataSourceId.WEBULL),
    }
  }

  private logStatus() {
    const available = Array.from(this.sources.values()).filter(s => s.available).map(s => s.name)
    const unavailable = Array.from(this.sources.values()).filter(s => !s.available).map(s => s.name)
    this.logger.log(`Data sources available: ${available.join(', ')}`)
    if (unavailable.length > 0) {
      this.logger.warn(`Data sources NOT configured: ${unavailable.join(', ')}`)
    }
  }
}

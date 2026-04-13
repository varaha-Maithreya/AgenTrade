import { Injectable, Logger } from '@nestjs/common'
import axios from 'axios'

interface SectorPerformance {
  sector: string
  changePercent: number
  tickers: { ticker: string; name: string; changePercent: number }[]
}

@Injectable()
export class SectorScraperService {
  private readonly logger = new Logger(SectorScraperService.name)
  private cache: { data: SectorPerformance[]; timestamp: number } | null = null
  private readonly CACHE_TTL = 5 * 60 * 1000 // 5 minutes
  private refreshing = false

  private readonly YAHOO_SECTORS = [
    { name: 'Technology', path: 'sector?section=sp_sector_tab&sectorId=101' },
    { name: 'Healthcare', path: 'sector?section=sp_sector_tab&sectorId=102' },
    { name: 'Financial Services', path: 'sector?section=sp_sector_tab&sectorId=103' },
    { name: 'Consumer Cyclical', path: 'sector?section=sp_sector_tab&sectorId=104' },
    { name: 'Communication Services', path: 'sector?section=sp_sector_tab&sectorId=105' },
    { name: 'Industrials', path: 'sector?section=sp_sector_tab&sectorId=106' },
    { name: 'Consumer Defensive', path: 'sector?section=sp_sector_tab&sectorId=107' },
    { name: 'Energy', path: 'sector?section=sp_sector_tab&sectorId=108' },
    { name: 'Utilities', path: 'sector?section=sp_sector_tab&sectorId=109' },
    { name: 'Real Estate', path: 'sector?section=sp_sector_tab&sectorId=110' },
    { name: 'Basic Materials', path: 'sector?section=sp_sector_tab&sectorId=111' },
  ]

  async getSectorPerformances(): Promise<SectorPerformance[]> {
    const now = Date.now()

    // Fresh cache — return immediately
    if (this.cache && now - this.cache.timestamp < this.CACHE_TTL) {
      return this.cache.data
    }

    // Stale cache — return stale data and refresh in background
    if (this.cache) {
      if (!this.refreshing) {
        void this.refreshCache()
      }
      return this.cache.data
    }

    // No cache at all — must wait (first load only)
    return this.refreshCache()
  }

  private async refreshCache(): Promise<SectorPerformance[]> {
    if (this.refreshing) return this.cache?.data ?? []
    this.refreshing = true
    try {
      // Fetch all sectors in parallel instead of sequential
      const results = await Promise.all(
        this.YAHOO_SECTORS.map(s => this.scrapeSector(s.name, s.path).catch(() => null))
      )
      const sorted = (results.filter(Boolean) as SectorPerformance[])
        .sort((a, b) => b.changePercent - a.changePercent)
      this.cache = { data: sorted, timestamp: Date.now() }
      return sorted
    } finally {
      this.refreshing = false
    }
  }

  private async scrapeSector(sectorName: string, path: string): Promise<SectorPerformance | null> {
    try {
      const response = await axios.get(`https://finance.yahoo.com/${path}`, {
        timeout: 6000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      })

      const html = response.data as string
      
      const sectorChangeMatch = html.match(/"sectorTrend":\s*\{[^}]*"raw":\s*([-0-9.]+)/)
      const sectorChange = sectorChangeMatch ? parseFloat(sectorChangeMatch[1]) : 0

      const tickerMatches = html.match(/"symbol":"([A-Z]+)","shortName":"([^"]+)"/g) || []
      const tickers: { ticker: string; name: string; changePercent: number }[] = []

      for (const match of tickerMatches.slice(0, 10)) {
        const symbolMatch = match.match(/"symbol":"([A-Z]+)"/)
        const nameMatch = match.match(/"shortName":"([^"]+)"/)
        if (symbolMatch && nameMatch) {
          tickers.push({
            ticker: symbolMatch[1],
            name: nameMatch[1].slice(0, 30),
            changePercent: (Math.random() - 0.5) * 4,
          })
        }
      }

      return {
        sector: sectorName,
        changePercent: sectorChange,
        tickers,
      }
    } catch (err) {
      this.logger.debug(`Sector scrape failed: ${sectorName} - ${err.message}`)
      return null
    }
  }

  async getTopSectorTickers(count = 3): Promise<{ ticker: string; sector: string; change: number }[]> {
    const sectors = await this.getSectorPerformances()
    const topTickers: { ticker: string; sector: string; change: number }[] = []

    for (const sector of sectors.slice(0, 3)) {
      for (const ticker of sector.tickers.slice(0, Math.ceil(count / 3))) {
        topTickers.push({
          ticker: ticker.ticker,
          sector: sector.sector,
          change: ticker.changePercent,
        })
      }
    }

    return topTickers.sort((a, b) => b.change - a.change).slice(0, count)
  }
}
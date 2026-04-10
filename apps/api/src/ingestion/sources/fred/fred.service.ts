import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosError } from 'axios'
import { PrismaService } from '../../../prisma/prisma.service'

interface FredSeriesObservation {
  realtime_start: string
  realtime_end: string
  date: string
  value: string
}

interface FredSeriesResponse {
  realtime_start: string
  realtime_end: string
  observation_start: string
  observation_end: string
  units: string
  output_type: number
  file_type: string
  order_by: string
  sort_order: string
  count: number
  offset: number
  limit: number
  observations: FredSeriesObservation[]
}

interface FredSeriesMetadata {
  id: string
  realtime_start: string
  realtime_end: string
  title: string
  observation_start: string
  observation_end: string
  units: string
  frequency: string
  frequency_short: string
  notes: string
}

interface FredSeriesConfig {
  series: string
  name: string
  units: string
  frequency: string
}

@Injectable()
export class FredService {
  private readonly logger = new Logger(FredService.name)
  private readonly baseUrl = 'https://api.stlouisfed.org/fred'
  private readonly maxRetries = 3
  private readonly baseDelay = 200

  private readonly seriesConfigs: FredSeriesConfig[] = [
    { series: 'GDP', name: 'Gross Domestic Product', units: 'billions of dollars', frequency: 'quarterly' },
    { series: 'CPIAUCSL', name: 'Consumer Price Index for All Urban Consumers', units: 'index', frequency: 'monthly' },
    { series: 'UNRATE', name: 'Unemployment Rate', units: 'percent', frequency: 'monthly' },
    { series: 'FEDFUNDS', name: 'Federal Funds Effective Rate', units: 'percent', frequency: 'monthly' },
    { series: 'DGS10', name: '10-Year Treasury Constant Maturity Rate', units: 'percent', frequency: 'daily' },
    { series: 'VIXCLS', name: 'CBOE VIX', units: 'index', frequency: 'daily' },
    { series: 'UMCSENT', name: 'University of Michigan Consumer Sentiment', units: 'index', frequency: 'monthly' },
    { series: 'PCE', name: 'Personal Consumption Expenditures', units: 'billions of dollars', frequency: 'monthly' },
    { series: 'INDPRO', name: 'Industrial Production Index', units: 'index', frequency: 'monthly' },
    { series: 'RETAILSA', name: 'Advance Retail Sales', units: 'millions of dollars', frequency: 'monthly' },
  ]

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  private getApiKey(): string {
    const key = this.config.get<string>('FRED_API_KEY')
    if (!key) {
      this.logger.warn('FRED_API_KEY not configured — FRED ingestion will be skipped')
    }
    return key || ''
  }

  private async fetchWithRetry<T>(url: string, params: Record<string, any>): Promise<T> {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const { data } = await axios.get<T>(url, {
          params: { ...params, file_type: 'json' },
          timeout: 15000,
        })
        return data
      } catch (err) {
        const axiosErr = err as AxiosError
        if (attempt === this.maxRetries) {
          this.logger.error(`FRED request failed after ${attempt} attempts: ${axiosErr.message} (${url})`)
          throw err
        }
        const delay = this.baseDelay * Math.pow(2, attempt - 1)
        this.logger.warn(`FRED request failed (attempt ${attempt}), retrying in ${delay}ms: ${axiosErr.message}`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    throw new Error('Unexpected retry loop exit')
  }

  async fetchSeriesObservations(
    seriesId: string,
    limit = 10,
  ): Promise<FredSeriesObservation[]> {
    const apiKey = this.getApiKey()
    if (!apiKey) return []

    try {
      const params = {
        series_id: seriesId,
        api_key: apiKey,
        sort_order: 'desc',
        limit,
      }

      const data = await this.fetchWithRetry<FredSeriesResponse>(
        `${this.baseUrl}/series/observations`,
        params,
      )

      return data.observations || []
    } catch (err) {
      this.logger.error(`Failed to fetch observations for ${seriesId}`, err)
      return []
    }
  }

  async fetchSeriesMetadata(seriesId: string): Promise<FredSeriesMetadata | null> {
    const apiKey = this.getApiKey()
    if (!apiKey) return null

    try {
      const params = {
        series_id: seriesId,
        api_key: apiKey,
      }

      const data = await this.fetchWithRetry<{ seriat: FredSeriesMetadata[] }>(
        `${this.baseUrl}/series`,
        params,
      )

      return data.seriat?.[0] || null
    } catch (err) {
      this.logger.error(`Failed to fetch metadata for ${seriesId}`, err)
      return null
    }
  }

  async fetchAllSeries(): Promise<Array<{ series: string; name: string; value: number; date: Date; units: string; frequency: string }>> {
    const results: Array<{ series: string; name: string; value: number; date: Date; units: string; frequency: string }> = []

    for (const config of this.seriesConfigs) {
      try {
        const observations = await this.fetchSeriesObservations(config.series, 2)
        if (observations.length === 0) {
          this.logger.warn(`No observations found for ${config.series}`)
          continue
        }

        const latest = observations[0]
        const value = parseFloat(latest.value)
        if (isNaN(value)) {
          this.logger.warn(`Invalid value for ${config.series}: ${latest.value}`)
          continue
        }

        results.push({
          series: config.series,
          name: config.name,
          value,
          date: new Date(latest.date),
          units: config.units,
          frequency: config.frequency,
        })

        if (observations.length > 1) {
          const previous = observations[1]
          const prevValue = parseFloat(previous.value)
          if (!isNaN(prevValue) && prevValue !== 0) {
            const change = value - prevValue
            const changePct = (change / Math.abs(prevValue)) * 100
            this.logger.log(`${config.series}: ${value} (${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%)`)
          }
        } else {
          this.logger.log(`${config.series}: ${value}`)
        }
      } catch (err) {
        this.logger.error(`Failed to process series ${config.series}: ${err}`)
      }

      await new Promise(resolve => setTimeout(resolve, 500))
    }

    return results
  }

  async saveEconomicIndicators(
    indicators: Array<{ series: string; name: string; value: number; date: Date; units: string; frequency: string }>,
  ): Promise<number> {
    let saved = 0

    for (const ind of indicators) {
      try {
        const previous = await this.prisma.economicIndicator.findFirst({
          where: { series: ind.series },
          orderBy: { date: 'desc' },
        })

        const change = previous ? ind.value - previous.value : null
        const changePct = previous && previous.value !== 0
          ? (change! / Math.abs(previous.value)) * 100
          : null

        await this.prisma.economicIndicator.upsert({
          where: {
            series_date: {
              series: ind.series,
              date: ind.date,
            },
          },
          update: {
            value: ind.value,
            change,
            changePct,
            fetchedAt: new Date(),
          },
          create: {
            series: ind.series,
            name: ind.name,
            value: ind.value,
            date: ind.date,
            units: ind.units,
            frequency: ind.frequency,
            change,
            changePct,
          },
        })

        saved++
      } catch (err) {
        this.logger.error(`Failed to save indicator ${ind.series}: ${err}`)
      }
    }

    return saved
  }

  async fetchAndSaveAll(): Promise<{ fetched: number; saved: number }> {
    const indicators = await this.fetchAllSeries()
    const saved = await this.saveEconomicIndicators(indicators)
    return { fetched: indicators.length, saved }
  }

  async getLatestIndicators(): Promise<Array<any>> {
    const seriesList = this.seriesConfigs.map(c => c.series)

    const indicators = await this.prisma.economicIndicator.findMany({
      where: {
        series: { in: seriesList },
      },
      orderBy: [
        { series: 'asc' },
        { date: 'desc' },
      ],
    })

    const latestBySeries = new Map<string, any>()
    for (const ind of indicators) {
      if (!latestBySeries.has(ind.series)) {
        latestBySeries.set(ind.series, ind)
      }
    }

    return Array.from(latestBySeries.values())
  }

  async getSeriesHistory(seriesId: string, limit = 50): Promise<any[]> {
    return this.prisma.economicIndicator.findMany({
      where: { series: seriesId },
      orderBy: { date: 'desc' },
      take: limit,
    })
  }
}

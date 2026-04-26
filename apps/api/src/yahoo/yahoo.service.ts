import { Injectable, Logger } from '@nestjs/common'
import axios from 'axios'

export interface IntradayBar {
  time: number   // Unix UTC seconds
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface IntradayWithExtendedHours {
  preMarket: IntradayBar[]
  postMarket: IntradayBar[]
  marketState: string | null
}

export interface ExtendedHoursQuote {
  ticker: string
  regularMarketPrice: number
  preMarketPrice: number | null
  preMarketChange: number | null
  preMarketChangePct: number | null
  preMarketVolume: number | null
  postMarketPrice: number | null
  postMarketChange: number | null
  postMarketChangePct: number | null
  postMarketVolume: number | null
  marketState: string | null
}

@Injectable()
export class YahooService {
  private readonly logger = new Logger(YahooService.name)
  private readonly headers = { 'User-Agent': 'Mozilla/5.0' }

  /**
   * Fetch pre/post-market prices for a list of tickers in parallel.
   * Uses Yahoo Finance v8/chart with includePrePost=true — no API key required.
   * Returns null for pre/postMarketPrice during regular trading hours (correct behaviour).
   */
  async getExtendedHoursQuotes(tickers: string[]): Promise<Map<string, ExtendedHoursQuote>> {
    if (tickers.length === 0) return new Map()

    const results = await Promise.allSettled(
      tickers.map(ticker =>
        axios.get(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`,
          {
            params: { interval: '1m', range: '1d', includePrePost: 'true' },
            headers: this.headers,
            timeout: 8000,
          }
        )
      )
    )

    const map = new Map<string, ExtendedHoursQuote>()

    for (let i = 0; i < tickers.length; i++) {
      const ticker = tickers[i].toUpperCase()
      const result = results[i]
      if (result.status !== 'fulfilled') continue

      try {
        const chartResult = result.value.data?.chart?.result?.[0]
        const meta = chartResult?.meta
        if (!meta) continue

        const regularPrice: number = Number(meta.regularMarketPrice ?? 0)
        const prevClose: number = Number(meta.chartPreviousClose ?? regularPrice)

        const prePrice = meta.preMarketPrice != null ? Number(meta.preMarketPrice) : null
        const postPrice = meta.postMarketPrice != null ? Number(meta.postMarketPrice) : null

        const preChange = prePrice != null ? prePrice - prevClose : null
        const prePct = preChange != null && prevClose > 0 ? (preChange / prevClose) * 100 : null

        const postChange = postPrice != null ? postPrice - regularPrice : null
        const postPct = postChange != null && regularPrice > 0 ? (postChange / regularPrice) * 100 : null

        // Sum per-minute bar volumes to get session volumes
        const timestamps: number[] = chartResult?.timestamp ?? []
        const barVolumes: number[] = chartResult?.indicators?.quote?.[0]?.volume ?? []
        const regularStart: number = meta.tradingPeriods?.regular?.[0]?.[0]?.start ?? 0
        const regularEnd: number   = meta.tradingPeriods?.regular?.[0]?.[0]?.end   ?? 0

        let preMarketVolume = 0
        let postMarketVolume = 0
        for (let j = 0; j < timestamps.length; j++) {
          const ts  = timestamps[j]
          const vol = Number(barVolumes[j] ?? 0)
          if (!Number.isFinite(vol) || vol < 0) continue
          if (regularStart > 0 && ts < regularStart) preMarketVolume += vol
          else if (regularEnd > 0 && ts >= regularEnd) postMarketVolume += vol
        }

        map.set(ticker, {
          ticker,
          regularMarketPrice: regularPrice,
          preMarketPrice: prePrice,
          preMarketChange: preChange,
          preMarketChangePct: prePct,
          preMarketVolume: prePrice != null ? preMarketVolume : null,
          postMarketPrice: postPrice,
          postMarketChange: postChange,
          postMarketChangePct: postPct,
          postMarketVolume: postPrice != null ? postMarketVolume : null,
          marketState: meta.marketState ?? null,
        })
      } catch {
        // skip malformed response
      }
    }

    return map
  }

  /**
   * Fetch minute-by-minute intraday bars with pre-market and after-hours sessions.
   * Returns bars split by session — callers get preMarket[] and postMarket[].
   * Returns empty arrays during regular hours or when Yahoo is unavailable.
   */
  async getIntradayBars(ticker: string): Promise<IntradayWithExtendedHours> {
    try {
      const res = await axios.get(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker.toUpperCase())}`,
        {
          params: { interval: '1m', range: '1d', includePrePost: 'true' },
          headers: this.headers,
          timeout: 12000,
        },
      )

      const result = res.data?.chart?.result?.[0]
      if (!result) return { preMarket: [], postMarket: [], marketState: null }

      const meta = result.meta
      const timestamps: number[] = result.timestamp ?? []
      const quotes = result.indicators?.quote?.[0]

      if (!quotes || timestamps.length === 0) {
        return { preMarket: [], postMarket: [], marketState: meta?.marketState ?? null }
      }

      const regularStart: number = meta.tradingPeriods?.regular?.[0]?.[0]?.start ?? 0
      const regularEnd: number   = meta.tradingPeriods?.regular?.[0]?.[0]?.end   ?? 0

      const preMarket: IntradayBar[]  = []
      const postMarket: IntradayBar[] = []

      for (let i = 0; i < timestamps.length; i++) {
        const ts    = timestamps[i]
        const close = quotes.close?.[i]
        if (close == null || !Number.isFinite(close) || close <= 0) continue

        const bar: IntradayBar = {
          time:   ts,
          open:   quotes.open?.[i]   ?? close,
          high:   quotes.high?.[i]   ?? close,
          low:    quotes.low?.[i]    ?? close,
          close,
          volume: quotes.volume?.[i] ?? 0,
        }

        if (regularStart > 0 && ts < regularStart) {
          preMarket.push(bar)
        } else if (regularEnd > 0 && ts >= regularEnd) {
          postMarket.push(bar)
        }
      }

      return { preMarket, postMarket, marketState: meta?.marketState ?? null }
    } catch (err: any) {
      this.logger.warn(`Yahoo intraday bars failed for ${ticker}: ${err.message}`)
      return { preMarket: [], postMarket: [], marketState: null }
    }
  }
}

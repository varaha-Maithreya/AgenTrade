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

export interface YahooQuoteSnapshot {
  ticker: string
  name: string
  price: number
  change: number
  changePct: number
  volume: number | null
  marketCap: number | null
}

@Injectable()
export class YahooService {
  private readonly logger = new Logger(YahooService.name)
  private readonly headers = { 'User-Agent': 'Mozilla/5.0' }

  /**
   * Fetch pre/post-market prices for a list of tickers in parallel.
   * Uses Yahoo Finance v8/chart with range=5d so that weekend queries still
   * include Friday's after-hours bars (meta.postMarketPrice is null on weekends
   * but the bar data is present — we derive the price from the last post-market bar).
   */
  async getExtendedHoursQuotes(tickers: string[]): Promise<Map<string, ExtendedHoursQuote>> {
    if (tickers.length === 0) return new Map()

    const results = await Promise.allSettled(
      tickers.map(ticker =>
        axios.get(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`,
          {
            // range=5d ensures post-market bars from the last trading day are
            // included even when queried on a weekend.  5m granularity keeps
            // payload manageable (~200 bars/day × 5 days = ~1000 bars).
            params: { interval: '5m', range: '5d', includePrePost: 'true' },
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

        // tradingPeriods.regular is an array-of-arrays (one per trading day in
        // the range).  Use the LAST day so that volumes and bar-derived prices
        // are scoped to the most recent session.
        const regularPeriods: any[] = meta.tradingPeriods?.regular ?? []
        const lastPeriod = Array.isArray(regularPeriods) && regularPeriods.length > 0
          ? regularPeriods[regularPeriods.length - 1][0]
          : null
        const regularStart: number = lastPeriod?.start ?? 0
        const regularEnd: number   = lastPeriod?.end   ?? 0

        const timestamps: number[] = chartResult?.timestamp ?? []
        const quote = chartResult?.indicators?.quote?.[0] ?? {}
        const barVolumes: number[] = quote.volume ?? []
        const barCloses: number[]  = quote.close  ?? []

        // Derive post-market price: prefer meta field, fall back to last bar
        // after regularEnd (covers weekends when meta.postMarketPrice is null).
        let postPrice: number | null = meta.postMarketPrice != null ? Number(meta.postMarketPrice) : null
        if (postPrice === null && regularEnd > 0) {
          for (let j = timestamps.length - 1; j >= 0; j--) {
            if (timestamps[j] >= regularEnd) {
              const c = barCloses[j]
              if (c != null && Number.isFinite(Number(c))) { postPrice = Number(c); break }
            }
          }
        }

        // Pre-market price: prefer meta, fall back to first bar of the last
        // pre-market window (4:00 AM – market open on the last trading day).
        const preMarketWindowStart = regularStart > 0 ? regularStart - 5.5 * 3600 : 0
        let prePrice: number | null = meta.preMarketPrice != null ? Number(meta.preMarketPrice) : null
        if (prePrice === null && regularStart > 0) {
          for (let j = 0; j < timestamps.length; j++) {
            if (timestamps[j] >= preMarketWindowStart && timestamps[j] < regularStart) {
              const c = barCloses[j]
              if (c != null && Number.isFinite(Number(c))) { prePrice = Number(c); break }
            }
          }
        }

        const preChange  = prePrice  != null ? prePrice  - prevClose    : null
        const prePct     = preChange  != null && prevClose    > 0 ? (preChange  / prevClose)    * 100 : null
        const postChange = postPrice  != null ? postPrice  - regularPrice : null
        const postPct    = postChange != null && regularPrice > 0 ? (postChange / regularPrice) * 100 : null

        // Sum volumes only within the last session's pre/post windows so that
        // earlier days' bars don't inflate the counts.
        let preMarketVolume  = 0
        let postMarketVolume = 0
        for (let j = 0; j < timestamps.length; j++) {
          const ts  = timestamps[j]
          const vol = Number(barVolumes[j] ?? 0)
          if (!Number.isFinite(vol) || vol < 0) continue
          if (regularStart > 0 && ts >= preMarketWindowStart && ts < regularStart) preMarketVolume  += vol
          else if (regularEnd > 0 && ts >= regularEnd) postMarketVolume += vol
        }

        map.set(ticker, {
          ticker,
          regularMarketPrice: regularPrice,
          preMarketPrice:      prePrice,
          preMarketChange:     preChange,
          preMarketChangePct:  prePct,
          preMarketVolume:     prePrice  != null ? preMarketVolume  : null,
          postMarketPrice:     postPrice,
          postMarketChange:    postChange,
          postMarketChangePct: postPct,
          postMarketVolume:    postPrice != null ? postMarketVolume : null,
          marketState:         meta.marketState ?? null,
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

  /**
   * Fetch regular-session quote snapshots for many symbols.
   * Used as a no-key fallback for screener movers when FMP is unavailable.
   */
  async getQuoteSnapshots(tickers: string[]): Promise<YahooQuoteSnapshot[]> {
    if (tickers.length === 0) return []

    const unique = [...new Set(tickers.map(t => String(t).toUpperCase()).filter(Boolean))]
    const chunkSize = 100
    const chunks: string[][] = []
    for (let i = 0; i < unique.length; i += chunkSize) {
      chunks.push(unique.slice(i, i + chunkSize))
    }

    const settled = await Promise.allSettled(
      chunks.map(chunk =>
        axios.get('https://query1.finance.yahoo.com/v7/finance/quote', {
          params: { symbols: chunk.join(',') },
          headers: this.headers,
          timeout: 8000,
        }),
      ),
    )

    const rows: YahooQuoteSnapshot[] = []
    for (const result of settled) {
      if (result.status !== 'fulfilled') continue
      const quoteRows = result.value.data?.quoteResponse?.result
      if (!Array.isArray(quoteRows)) continue

      for (const q of quoteRows) {
        const ticker = String(q?.symbol ?? '').toUpperCase()
        if (!ticker) continue
        const price = Number(q?.regularMarketPrice ?? 0)
        if (!Number.isFinite(price) || price <= 0) continue

        rows.push({
          ticker,
          name: String(q?.shortName ?? q?.longName ?? ticker),
          price,
          change: Number(q?.regularMarketChange ?? 0),
          changePct: Number(q?.regularMarketChangePercent ?? 0),
          volume: q?.regularMarketVolume != null ? Number(q.regularMarketVolume) : null,
          marketCap: q?.marketCap != null ? Number(q.marketCap) : null,
        })
      }
    }

    return rows
  }
}
